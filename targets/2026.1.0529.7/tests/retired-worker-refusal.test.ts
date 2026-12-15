// An MP call that Server 0.14.0 refuses on a retired worker generation
// (briosa execution-outcomes-and-recovery.md, "Calls refused on a retired
// generation"). The refusal travels as a real typed trailer through a public
// call: Unavailable, WorkerUnavailable, sdk-recovery-required, NotStarted,
// WorkerReplacement and MayReplay. Those details describe the refused call
// only. The earlier call that lost its reply keeps its own unknown outcome,
// and the client neither sends a call again nor recovers the SDK by itself.

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Metadata, status, type ServiceError } from '@grpc/grpc-js';

import {
  BriosaLifecycleError,
  BriosaOperationError,
  deleteFolder,
  deleteVariable,
  type BriosaClient,
} from '../src/index.js';
import type { SpatialAnalyzerSdkLifecycleState } from '../src/generated/protocol/briosa/lifecycle.js';
import {
  ExecutionDisposition,
  OperationError,
  OperationFailureKind,
  RecoveryGuidance,
  ReplayGuidance,
  ReplaySafety,
} from '../src/generated/protocol/briosa/operation_outcomes.js';
import {
  ScriptedTransport,
  startedClient,
  type RecordedOperation,
} from './support/fakes.js';

const retiredGeneration = 1;

/** Records every SDK lifecycle request the client sends by itself or when asked. */
class LifecycleRecordingTransport extends ScriptedTransport {
  readonly sdkRequests: (readonly [string, ...unknown[]])[] = [];

  override async startSdk(): Promise<SpatialAnalyzerSdkLifecycleState> {
    this.sdkRequests.push(['startSdk']);
    return super.startSdk();
  }

  override async connectSdk(
    ...args: unknown[]
  ): Promise<SpatialAnalyzerSdkLifecycleState> {
    this.sdkRequests.push(['connectSdk', args[0], args[1]]);
    return super.connectSdk();
  }

  override async stopSdk(
    ...args: unknown[]
  ): Promise<SpatialAnalyzerSdkLifecycleState> {
    this.sdkRequests.push(['stopSdk', args[0]]);
    return super.stopSdk();
  }

  override async recoverSdk(
    ...args: unknown[]
  ): Promise<SpatialAnalyzerSdkLifecycleState> {
    this.sdkRequests.push(['recoverSdk', args[0]]);
    // The replacement generation starts disconnected, as on the server.
    return ScriptedTransport.prototype.startSdk.call(this);
  }
}

/** A grpc-js failure that carries only the typed operation trailer. */
function typedFailure(detail: OperationError): ServiceError {
  const metadata = new Metadata();
  metadata.set(
    'briosa-operation-error-bin',
    Buffer.from(OperationError.encode(detail).finish()),
  );
  return Object.assign(new Error('status text must not be parsed'), {
    code: status.UNAVAILABLE,
    details: 'status text must not be parsed',
    metadata,
  });
}

/** The call whose reply was lost when the watchdog retired the generation. */
function lostReply(operationId: string): ServiceError {
  return typedFailure({
    operationId,
    kind: OperationFailureKind.OPERATION_FAILURE_KIND_WORKER_WATCHDOG_TIMEOUT,
    diagnosticCode: 'worker-execution-watchdog-timeout',
    workerGeneration: retiredGeneration,
    executionDisposition:
      ExecutionDisposition.EXECUTION_DISPOSITION_STARTED_OUTCOME_UNKNOWN,
    recoveryGuidance: RecoveryGuidance.RECOVERY_GUIDANCE_WORKER_REPLACEMENT,
    replayGuidance: ReplayGuidance.REPLAY_GUIDANCE_RECONCILE_BEFORE_REPLAY,
    replaySafety: ReplaySafety.REPLAY_SAFETY_UNSAFE,
  });
}

/** A later call refused before dispatch on the retired generation. */
function refusedOnRetiredGeneration(operationId: string): ServiceError {
  return typedFailure({
    operationId,
    kind: OperationFailureKind.OPERATION_FAILURE_KIND_WORKER_UNAVAILABLE,
    diagnosticCode: 'sdk-recovery-required',
    workerGeneration: retiredGeneration,
    executionDisposition:
      ExecutionDisposition.EXECUTION_DISPOSITION_NOT_STARTED,
    recoveryGuidance: RecoveryGuidance.RECOVERY_GUIDANCE_WORKER_REPLACEMENT,
    replayGuidance: ReplayGuidance.REPLAY_GUIDANCE_MAY_REPLAY,
    replaySafety: ReplaySafety.REPLAY_SAFETY_UNSAFE,
  });
}

/** The first DeleteVariable loses its reply; every later call is refused. */
function retireOnFirstCall(transport: ScriptedTransport): void {
  let retired = false;
  transport.respond = (operation: RecordedOperation) => {
    if (!retired) {
      retired = true;
      throw lostReply('variables.delete_variable');
    }
    throw refusedOnRetiredGeneration(
      operation.rpc === 'DeleteFolder'
        ? 'utility_operations.delete_folder'
        : 'variables.delete_variable',
    );
  };
}

async function failure(call: Promise<unknown>): Promise<BriosaOperationError> {
  try {
    await call;
  } catch (error) {
    assert.ok(error instanceof BriosaOperationError, String(error));
    return error;
  }
  assert.fail('The call must fail.');
}

function assertUnknownOutcome(error: BriosaOperationError): void {
  assert.equal(error.operationId, 'variables.delete_variable');
  assert.equal(error.kind, 'workerWatchdogTimeout');
  assert.equal(error.diagnosticCode, 'worker-execution-watchdog-timeout');
  assert.equal(error.executionDisposition, 'startedOutcomeUnknown');
  assert.equal(error.recoveryGuidance, 'workerReplacement');
  assert.equal(error.replayGuidance, 'reconcileBeforeReplay');
  assert.equal(error.replaySafety, 'unsafe');
  assert.equal(error.completionUnknown, true);
  assert.equal(error.reconciliationRequired, true);
}

function assertRefusal(error: BriosaOperationError, operationId: string): void {
  assert.equal(error.operationId, operationId);
  assert.equal(error.kind, 'workerUnavailable');
  assert.equal(error.diagnosticCode, 'sdk-recovery-required');
  assert.equal(error.executionDisposition, 'notStarted');
  assert.equal(error.recoveryGuidance, 'workerReplacement');
  assert.equal(error.replayGuidance, 'mayReplay');
  assert.equal(error.replaySafety, 'unsafe');
  assert.equal(error.completionUnknown, false);
  assert.equal(error.reconciliationRequired, false);
  assert.equal(error.mpExecution, null);
  assert.equal(error.policyDenial, null);
  // The status text is never the source of the public message.
  assert.equal(
    error.message,
    'Briosa operation failed (sdk-recovery-required).',
  );
}

function sentRpcs(transport: ScriptedTransport): readonly string[] {
  return transport.operations.map((operation) => operation.rpc);
}

function sentNames(transport: ScriptedTransport): readonly unknown[] {
  return transport.operations.map(
    (operation) => (operation.request as { name?: unknown }).name,
  );
}

async function retiredClient(): Promise<{
  client: BriosaClient;
  transport: LifecycleRecordingTransport;
  sdkRequestsAfterStart: number;
}> {
  const transport = new LifecycleRecordingTransport();
  const { client } = await startedClient(transport);
  retireOnFirstCall(transport);
  return {
    client,
    transport,
    sdkRequestsAfterStart: transport.sdkRequests.length,
  };
}

void test('an operator hold never triggers automatic recovery', async () => {
  const { client, transport, sdkRequestsAfterStart } = await retiredClient();
  try {
    transport.respond = () => {
      throw typedFailure({
        operationId: 'variables.delete_variable',
        kind: OperationFailureKind.OPERATION_FAILURE_KIND_WORKER_UNAVAILABLE,
        diagnosticCode: 'sdk-operator-action-required',
        workerGeneration: retiredGeneration,
        executionDisposition:
          ExecutionDisposition.EXECUTION_DISPOSITION_NOT_STARTED,
        recoveryGuidance:
          RecoveryGuidance.RECOVERY_GUIDANCE_OPERATOR_INTERVENTION_REQUIRED,
        replayGuidance: ReplayGuidance.REPLAY_GUIDANCE_MAY_REPLAY,
        replaySafety: ReplaySafety.REPLAY_SAFETY_UNSAFE,
      });
    };
    const held = await failure(deleteVariable(client, { name: 'Held' }));
    assert.equal(held.kind, 'workerUnavailable');
    assert.equal(held.executionDisposition, 'notStarted');
    assert.equal(held.diagnosticCode, 'sdk-operator-action-required');
    assert.equal(held.recoveryGuidance, 'operatorInterventionRequired');
    assert.equal(held.replayGuidance, 'mayReplay');
    assert.deepEqual(sentRpcs(transport), ['DeleteVariable']);
    assert.equal(transport.sdkRequests.length, sdkRequestsAfterStart);
  } finally {
    await client.stop();
  }
});

void test('a call refused on a retired worker keeps its own typed details', async () => {
  const { client, transport, sdkRequestsAfterStart } = await retiredClient();
  try {
    const lost = await failure(deleteVariable(client, { name: 'Lost' }));
    assertUnknownOutcome(lost);

    const refused = await failure(deleteVariable(client, { name: 'Later' }));
    assertRefusal(refused, 'variables.delete_variable');
    const other = await failure(deleteFolder(client, { folderPath: 'Old' }));
    assertRefusal(other, 'utility_operations.delete_folder');

    // The refusals describe their own calls. The lost call is still unknown.
    assert.notEqual(refused, lost);
    assertUnknownOutcome(lost);

    // One request per public call, in call order: nothing was sent again.
    assert.deepEqual(sentRpcs(transport), [
      'DeleteVariable',
      'DeleteVariable',
      'DeleteFolder',
    ]);
    assert.deepEqual(sentNames(transport).slice(0, 2), ['Lost', 'Later']);
    // The client reads no working directory and starts no recovery by itself.
    assert.equal(transport.workingDirectoryCalls, 0);
    assert.equal(transport.sdkRequests.length, sdkRequestsAfterStart);
    assert.equal(
      transport.sdkRequests.some(([name]) => name === 'recoverSdk'),
      false,
    );
  } finally {
    await client.stop();
  }
});

void test('a call queued behind the lost one is refused without a second attempt', async () => {
  const { client, transport, sdkRequestsAfterStart } = await retiredClient();
  try {
    const [first, second] = await Promise.all([
      failure(deleteVariable(client, { name: 'Lost' })),
      failure(deleteVariable(client, { name: 'Queued' })),
    ]);
    assertUnknownOutcome(first);
    assertRefusal(second, 'variables.delete_variable');
    assert.deepEqual(sentNames(transport), ['Lost', 'Queued']);
    assert.equal(transport.sdkRequests.length, sdkRequestsAfterStart);
  } finally {
    await client.stop();
  }
});

void test('recovery is a separate generation-checked request that replays nothing', async () => {
  const { client, transport, sdkRequestsAfterStart } = await retiredClient();
  try {
    const lost = await failure(deleteVariable(client, { name: 'Lost' }));
    const refused = await failure(deleteVariable(client, { name: 'Later' }));
    assert.equal(transport.sdkRequests.length, sdkRequestsAfterStart);

    const recovered = await client.recoverSpatialAnalyzerSdk(
      'replaceWithoutReplay',
    );
    // Exactly one recovery request, for the generation the caller observed.
    assert.deepEqual(transport.sdkRequests.slice(sdkRequestsAfterStart), [
      ['recoverSdk', retiredGeneration],
    ]);
    assert.equal(recovered.sdkGeneration, retiredGeneration + 1);
    assert.equal(recovered.readyForMp, false);

    // Recovery sent neither call again, and it changed neither failure.
    assert.deepEqual(sentNames(transport), ['Lost', 'Later']);
    assertUnknownOutcome(lost);
    assertRefusal(refused, 'variables.delete_variable');

    // The replacement starts disconnected, so the caller's own repeat is
    // refused locally until the caller connects: still nothing is sent.
    await assert.rejects(
      deleteVariable(client, { name: 'Later' }),
      (error: unknown) =>
        error instanceof BriosaLifecycleError &&
        error.diagnosticCode === 'mp-command-admission-closed',
    );
    assert.deepEqual(sentNames(transport), ['Lost', 'Later']);
    assert.deepEqual(transport.sdkRequests.slice(sdkRequestsAfterStart), [
      ['recoverSdk', retiredGeneration],
    ]);
  } finally {
    await client.stop();
  }
});

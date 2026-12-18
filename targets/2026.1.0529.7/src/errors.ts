import { status, type ServiceError } from '@grpc/grpc-js';

import { BriosaCompatibilityError } from './compatibility.js';
import {
  SpatialAnalyzerLifecycleError,
  SpatialAnalyzerSdkLifecycleError,
  type SpatialAnalyzerSdkLifecycleFailureKind as WireSdkFailureKind,
} from './generated/protocol/briosa/lifecycle.js';
import { decodeTrailerMessage } from './mergeMessageFields.js';
import {
  OperationError,
  type MpExecutionDetails as WireMpExecutionDetails,
} from './generated/protocol/briosa/operation_outcomes.js';
import type {
  ExecutionDisposition,
  LifecycleRecoveryGuidance,
  MpExecutionDetails,
  MpExecutionState,
  OperationFailureKind,
  OutputRetrievalState,
  PolicyDenialDetails,
  RecoveryGuidance,
  ReplayGuidance,
  ReplaySafety,
  SpatialAnalyzerLifecycleFailureKind,
  SpatialAnalyzerLifecycleState,
  SpatialAnalyzerSdkLifecycleFailureKind,
  SpatialAnalyzerSdkLifecycleState,
} from './models.js';
import {
  mapApplicationState,
  mapPolicyDenial,
  mapSdkState,
} from './protocolMapping.js';

const applicationErrorTrailer = 'briosa-spatial-analyzer-lifecycle-error-bin';
const sdkErrorTrailer = 'briosa-spatial-analyzer-sdk-lifecycle-error-bin';
const operationErrorTrailer = 'briosa-operation-error-bin';

/** Base class for handwritten Briosa client failures. */
export class BriosaError extends Error {}

export class BriosaStartupError extends BriosaError {
  constructor(
    readonly diagnosticCode: string,
    options?: ErrorOptions,
  ) {
    super(`Briosa startup failed (${diagnosticCode}).`, options);
    this.name = 'BriosaStartupError';
  }
}

/** @internal Explain the scope decision without disclosing the selected path. */
export function portablePathRefusal(): BriosaStartupError {
  const error = new BriosaStartupError('server-installation-incompatible');
  error.message +=
    ' An executablePath pin has portable scope. Include portable in allowedScopes or pin a store installation by installationId.';
  return error;
}

export class BriosaLifecycleError extends BriosaError {
  constructor(readonly diagnosticCode: string) {
    super(`Briosa lifecycle operation is unavailable (${diagnosticCode}).`);
    this.name = 'BriosaLifecycleError';
  }
}

export class BriosaProtocolError extends BriosaError {
  constructor(
    readonly diagnosticCode: string,
    options?: ErrorOptions,
  ) {
    super(
      `Briosa returned invalid protocol data (${diagnosticCode}).`,
      options,
    );
    this.name = 'BriosaProtocolError';
  }
}

export class BriosaCallAbortedError extends BriosaError {
  constructor(readonly reason?: unknown) {
    super('The caller aborted its wait for a Briosa operation.');
    this.name = 'AbortError';
  }
}

export class BriosaSpatialAnalyzerError extends BriosaError {
  constructor(
    readonly kind: SpatialAnalyzerLifecycleFailureKind,
    readonly diagnosticCode: string,
    readonly recoveryGuidance: LifecycleRecoveryGuidance,
    readonly state: SpatialAnalyzerLifecycleState,
    options?: ErrorOptions,
  ) {
    super(
      `SpatialAnalyzer lifecycle operation failed (${diagnosticCode}).`,
      options,
    );
    this.name = 'BriosaSpatialAnalyzerError';
  }
}

export class BriosaSpatialAnalyzerSdkError extends BriosaError {
  constructor(
    readonly kind: SpatialAnalyzerSdkLifecycleFailureKind,
    readonly diagnosticCode: string,
    readonly recoveryGuidance: LifecycleRecoveryGuidance,
    readonly state: SpatialAnalyzerSdkLifecycleState,
    options?: ErrorOptions,
  ) {
    super(
      `SpatialAnalyzer SDK lifecycle operation failed (${diagnosticCode}).`,
      options,
    );
    this.name = 'BriosaSpatialAnalyzerSdkError';
  }
}

/**
 * A valid typed MP failure with detached, value-free operation policy.
 * `mpExecution` carries the MP execution details when the server reported
 * them, and is null otherwise.
 */
export class BriosaOperationError extends BriosaError {
  /**
   * The typed denial detail that Server 0.10.1 and later send with a
   * `policyDenied` failure: the policy step that denied the call, the denied
   * risk flag, the admission profile, and the request option field the server
   * attributed the denial to. It is present only on policy denials: it is null
   * for every other kind, and when the server sent none, as Server 0.10.0 never
   * does. It is descriptive: the kind, disposition, and guidance are the same
   * with or without it.
   *
   * Added in Client 0.5.1. Errors the client raises always set it; the type
   * marks it optional only so that values written for Client 0.5.0 still
   * type-check.
   */
  readonly policyDenial?: PolicyDenialDetails | null;

  constructor(
    readonly operationId: string,
    readonly kind: OperationFailureKind,
    readonly diagnosticCode: string,
    readonly executionDisposition: ExecutionDisposition,
    readonly recoveryGuidance: RecoveryGuidance,
    readonly replayGuidance: ReplayGuidance,
    readonly replaySafety: ReplaySafety,
    readonly mpExecution: MpExecutionDetails | null = null,
    policyDenial: PolicyDenialDetails | null = null,
  ) {
    super(`Briosa operation failed (${diagnosticCode}).`);
    this.name = 'BriosaOperationError';
    // Only a policy denial names a policy step; another kind never appears to.
    this.policyDenial = kind === 'policyDenied' ? policyDenial : null;
  }

  get completionUnknown(): boolean {
    return this.executionDisposition === 'startedOutcomeUnknown';
  }

  get reconciliationRequired(): boolean {
    return (
      this.completionUnknown && this.replayGuidance === 'reconcileBeforeReplay'
    );
  }
}

/** A transport failure for which no valid typed Briosa detail was available. */
export class BriosaTransportError extends BriosaError {
  constructor(readonly diagnosticCode: string) {
    super(`Briosa transport failed (${diagnosticCode}).`);
    this.name = 'BriosaTransportError';
  }
}

/** Maps grpc-js metadata without parsing status text. */
export function mapServiceError(
  error: ServiceError,
  applicationState: SpatialAnalyzerLifecycleState | null = null,
): BriosaError {
  // Callers may supply the last observation. Only this failure's trailer
  // describes the application at the time of the error.
  void applicationState;
  const applicationDetail = decodeTrailer(
    error,
    applicationErrorTrailer,
    (value) => decodeTrailerMessage(SpatialAnalyzerLifecycleError, value),
  );
  if (applicationDetail !== undefined) {
    const kinds: readonly SpatialAnalyzerLifecycleFailureKind[] = [
      'unspecified',
      'validation',
      'stateConflict',
      'applicationNotFound',
      'applicationAmbiguous',
      'launchFailed',
      'notOwned',
      'sdkNotStopped',
      'timeout',
      'internal',
      'callerCancelled',
      'callerDeadlineExceeded',
    ];
    return new BriosaSpatialAnalyzerError(
      requireEnum(kinds, applicationDetail.kind),
      applicationDetail.diagnosticCode ?? '',
      mapRecoveryGuidance(applicationDetail.recoveryGuidance),
      mapApplicationState(
        applicationDetail.state ??
          invalidProtocol('application-error-state-missing'),
      ),
    );
  }

  const sdkDetail = decodeTrailer(error, sdkErrorTrailer, (value) =>
    decodeTrailerMessage(SpatialAnalyzerSdkLifecycleError, value),
  );
  if (sdkDetail !== undefined) {
    const kind = mapSdkFailureKind(sdkDetail.kind);
    if (kind === 'identityMismatch') {
      return new BriosaCompatibilityError(sdkDetail.diagnosticCode ?? '');
    }
    if (kind === 'applicationNotFound' || kind === 'applicationAmbiguous') {
      return new BriosaSpatialAnalyzerError(
        kind,
        sdkDetail.diagnosticCode ?? '',
        mapRecoveryGuidance(sdkDetail.recoveryGuidance),
        syntheticApplicationState(kind),
      );
    }
    return new BriosaSpatialAnalyzerSdkError(
      kind,
      sdkDetail.diagnosticCode ?? '',
      mapRecoveryGuidance(sdkDetail.recoveryGuidance),
      mapSdkState(
        sdkDetail.state ?? invalidProtocol('sdk-error-state-missing'),
      ),
    );
  }

  const values = error.metadata.get(operationErrorTrailer);
  if (values.length === 0) {
    return new BriosaTransportError(transportDiagnosticCode(error.code));
  }
  const value = values[0];
  if (!Buffer.isBuffer(value)) {
    return new BriosaTransportError('typed-error-malformed');
  }
  try {
    // Protobuf merges a split singular message, such as mp_execution (6) or
    // policy_denial (11); the generated decoder would keep only its last part.
    const detail = decodeTrailerMessage(OperationError, value);
    const operationId = detail.operationId;
    const diagnosticCode = detail.diagnosticCode;
    if (
      operationId === undefined ||
      operationId.trim().length === 0 ||
      diagnosticCode === undefined ||
      diagnosticCode.trim().length === 0
    ) {
      return new BriosaTransportError('typed-error-malformed');
    }
    return new BriosaOperationError(
      operationId,
      requireEnum(operationFailureKinds, detail.kind),
      diagnosticCode,
      requireEnum(executionDispositions, detail.executionDisposition),
      requireEnum(recoveryGuidanceValues, detail.recoveryGuidance),
      requireEnum(replayGuidanceValues, detail.replayGuidance),
      requireEnum(replaySafetyValues, detail.replaySafety),
      detail.mpExecution === undefined
        ? null
        : mapMpExecution(detail.mpExecution),
      // Never fails: an unknown rule or flag is unknown metadata.
      detail.policyDenial === undefined
        ? null
        : mapPolicyDenial(detail.policyDenial),
    );
  } catch {
    return new BriosaTransportError('typed-error-malformed');
  }
}

export function isServiceError(error: unknown): error is ServiceError {
  if (!(error instanceof Error)) return false;
  const candidate = error as Partial<ServiceError>;
  return (
    typeof candidate.code === 'number' &&
    candidate.code >= status.OK &&
    candidate.code <= status.UNAUTHENTICATED &&
    candidate.metadata !== undefined &&
    typeof candidate.metadata.get === 'function'
  );
}

function decodeTrailer<T>(
  error: ServiceError,
  key: string,
  decode: (value: Uint8Array) => T,
): T | undefined {
  const value = error.metadata.get(key)[0];
  if (value === undefined) return undefined;
  if (!Buffer.isBuffer(value)) {
    throw new BriosaProtocolError('typed-error-malformed');
  }
  try {
    return decode(value);
  } catch {
    throw new BriosaProtocolError('typed-error-malformed');
  }
}

function mapSdkFailureKind(
  value: WireSdkFailureKind | undefined,
): SpatialAnalyzerSdkLifecycleFailureKind {
  const values: readonly SpatialAnalyzerSdkLifecycleFailureKind[] = [
    'unspecified',
    'validation',
    'stateConflict',
    'applicationNotFound',
    'applicationAmbiguous',
    'sdkAlreadyActive',
    'sdkNotRunning',
    'sdkStartFailed',
    'sdkStopFailed',
    'recoveryNotRequired',
    'sdkRecoveryFailed',
    'identityMismatch',
    'operatorActionRequired',
    'timeout',
    'internal',
    'sdkAlreadyConnected',
    'sdkConnectionFailed',
    'reconnectNotRequired',
    'sdkRecoveryRequired',
    'callerCancelled',
    'callerDeadlineExceeded',
  ];
  return requireEnum(values, value);
}

/** Maps value-free MP execution details; an unknown state fails closed. */
export function mapMpExecution(
  execution: WireMpExecutionDetails,
): MpExecutionDetails {
  return {
    state: requireEnum(mpExecutionStates, execution.state),
    mpResultCode: execution.mpResultCode ?? null,
    outputRetrievals: (execution.outputRetrievals ?? []).map((retrieval) => ({
      fieldName: retrieval.fieldName ?? '',
      state: requireEnum(outputRetrievalStates, retrieval.state),
      diagnosticCode: retrieval.diagnosticCode ?? null,
    })),
  };
}

function mapRecoveryGuidance(
  value: number | undefined,
): LifecycleRecoveryGuidance {
  const values: readonly LifecycleRecoveryGuidance[] = [
    'unspecified',
    'none',
    'refreshState',
    'retryAfterStateChange',
    'correctEnvironment',
    'stopSdkFirst',
    'recoverSdkWithoutReplay',
    'operatorActionRequired',
  ];
  return requireEnum(values, value);
}

function syntheticApplicationState(
  kind: 'applicationNotFound' | 'applicationAmbiguous',
): SpatialAnalyzerLifecycleState {
  return {
    stateRevision: 0n,
    applicationState:
      kind === 'applicationNotFound' ? 'notRunning' : 'ambiguous',
    ownership: 'none',
    applicationGeneration: null,
    diagnosticCode: null,
  };
}

function requireEnum<T>(values: readonly T[], value: number | undefined): T {
  const mapped = value === undefined ? undefined : values[value];
  if (mapped === undefined) throw new BriosaProtocolError('unknown-enum-value');
  return mapped;
}

function invalidProtocol(diagnosticCode: string): never {
  throw new BriosaProtocolError(diagnosticCode);
}

function transportDiagnosticCode(value: status): string {
  const name = status[value];
  return typeof name === 'string'
    ? `transport-${name.toLowerCase().replaceAll('_', '-')}`
    : 'transport-failure';
}

const executionDispositions: readonly ExecutionDisposition[] = [
  'unspecified',
  'notStarted',
  'startedOutcomeUnknown',
  'completed',
];

const operationFailureKinds: readonly OperationFailureKind[] = [
  'unspecified',
  'validation',
  'unsupported',
  'spatialAnalyzerUnavailable',
  'workerUnavailable',
  'callerCancelled',
  'callerDeadlineExceeded',
  'workerWatchdogTimeout',
  'workerFailure',
  'executeStepRejected',
  'mpFailure',
  'outputRetrievalFailure',
  'internal',
  'policyDenied',
  'mpResultRetrievalFailure',
  'sdkArgumentRejected',
  'overloaded',
  'sdkCallFaulted',
];

const mpExecutionStates: readonly MpExecutionState[] = [
  'unspecified',
  'succeeded',
  'executeStepRejected',
  'failed',
  'resultUnavailable',
  'argumentRejected',
  'partialSuccess',
];

const outputRetrievalStates: readonly OutputRetrievalState[] = [
  'unspecified',
  'retrieved',
  'notAttempted',
  'failed',
];

const recoveryGuidanceValues: readonly RecoveryGuidance[] = [
  'unspecified',
  'none',
  'waitForReadiness',
  'workerReplacement',
  'operatorInterventionRequired',
];

const replayGuidanceValues: readonly ReplayGuidance[] = [
  'unspecified',
  'doNotReplay',
  'mayReplay',
  'reconcileBeforeReplay',
];

const replaySafetyValues: readonly ReplaySafety[] = [
  'unspecified',
  'safe',
  'unsafe',
  'unknown',
];

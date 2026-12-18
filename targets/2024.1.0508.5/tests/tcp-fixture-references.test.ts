// TCP fixture references through the client and its real gRPC transport.

import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';

import { Metadata, status } from '@grpc/grpc-js';

import {
  AddNominalPointToTcpFixtureResult,
  CalculateTcpFixtureUncertaintiesResult,
  ConstructTcpFixtureResult,
  GetLastSolvedTcpFixtureUncertaintyCovarianceMatrixResult,
} from '../src/generated/protocol/briosa/instrument_operations.js';
import {
  ExecutionDisposition,
  OperationError,
  OperationFailureKind,
  OutputRetrievalState,
  RecoveryGuidance,
  ReplayGuidance,
  ReplaySafety,
  type MpExecutionDetails,
} from '../src/generated/protocol/briosa/operation_outcomes.js';
import {
  BriosaCallAbortedError,
  BriosaCompatibilityError,
  BriosaOperationError,
  BriosaProtocolError,
  BriosaTransportError,
  ItemType,
  type BriosaCallOptions,
  type BriosaClient,
  type CollectionItemName,
  type MpCompletion,
} from '../src/index.js';
import { partialSuccess, succeeded } from './support/fakes.js';
import {
  Loopback,
  topLevelFields,
  type Responder,
} from './support/loopback.js';

const fixture = {
  collectionName: 'C',
  itemName: 'F',
  itemType: ItemType.tcpFixture,
} as const;
// CollectionItemName: collection_name = 1, item_name = 2, item_type = 3.
const namesOnly = [0x0a, 1, 0x43, 0x12, 1, 0x46];
const itemBytes = (type: number): number[] => [...namesOnly, 0x18, type];

const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const six = [1, 2, 3, 4, 5, 6];
const vector6 = { values: six };

interface FixtureMethod {
  readonly rpc: string;
  /** The public input property that carries the reference. */
  readonly property: string;
  readonly itemField: number;
  readonly invoke: (
    client: BriosaClient,
    reference: CollectionItemName,
    options?: BriosaCallOptions,
  ) => Promise<unknown>;
  readonly reply: (execution: MpExecutionDetails) => Uint8Array;
  readonly result: unknown;
}

const fixtureRow = {
  fieldName: 'resulting_tcp_fixture_item',
  state: OutputRetrievalState.OUTPUT_RETRIEVAL_STATE_RETRIEVED,
};

const construct: FixtureMethod = {
  rpc: 'ConstructTcpFixture',
  property: 'requestedTcpFixture',
  itemField: 4,
  invoke: (client, requestedTcpFixture, options) =>
    client.instrumentOperations.constructTcpFixture(
      { requestedTcpFixture, pointMatchThreshold: 0.25 },
      options,
    ),
  reply: (execution) =>
    ConstructTcpFixtureResult.encode({
      resultingTcpFixtureItem: {
        collectionName: 'Out',
        itemName: 'New',
        itemType: 40,
      },
      execution: { ...execution, outputRetrievals: [fixtureRow] },
    }).finish(),
  result: { collectionName: 'Out', itemName: 'New', itemType: 'tcpFixture' },
};

const consumers: readonly FixtureMethod[] = [
  {
    rpc: 'AddNominalPointToTcpFixture',
    property: 'tcpFixture',
    itemField: 10,
    invoke: (client, tcpFixture, options) =>
      client.instrumentOperations.addNominalPointToTcpFixture(
        {
          tcpFixture,
          nominalPointName: 'P',
          nominalPointLocation: { x: 1, y: 2, z: 3 },
        },
        options,
      ),
    reply: (execution) =>
      AddNominalPointToTcpFixtureResult.encode({ execution }).finish(),
    result: undefined,
  },
  {
    rpc: 'CalculateTcpFixtureUncertainties',
    property: 'tcpFixture',
    itemField: 4,
    invoke: (client, tcpFixture, options) =>
      client.instrumentOperations.calculateTcpFixtureUncertainties(
        {
          tcpFixture,
          tcpInWorking: { values: identity },
          tcpMeasurements: [
            { collectionName: 'C', groupName: 'G', targetName: 'P' },
          ],
        },
        options,
      ),
    reply: (execution) =>
      CalculateTcpFixtureUncertaintiesResult.encode({
        uncertainties: {
          solutionValid: true,
          refinedTcpInWorking: { values: identity },
          uncertaintiesInTcpFixtureFrame: vector6,
          uncertaintiesInWorkingFrame: vector6,
          rmsError: 7,
          maximumAbsoluteError: 8,
          goodnessOfFit: 9,
          robustness: 10,
          resultNotes: ['ok'],
        },
        execution,
      }).finish(),
    result: {
      solutionValid: true,
      refinedTcpInWorking: { values: identity },
      uncertaintiesInTcpFixtureFrame: six,
      uncertaintiesInWorkingFrame: six,
      rmsError: 7,
      maximumAbsoluteError: 8,
      goodnessOfFit: 9,
      robustness: 10,
      resultNotes: ['ok'],
    },
  },
  {
    rpc: 'GetLastSolvedTcpFixtureUncertaintyCovarianceMatrix',
    property: 'tcpFixture',
    itemField: 2,
    invoke: (client, tcpFixture, options) =>
      client.instrumentOperations.getLastSolvedTcpFixtureUncertaintyCovarianceMatrix(
        { tcpFixture },
        options,
      ),
    reply: (execution) =>
      GetLastSolvedTcpFixtureUncertaintyCovarianceMatrixResult.encode({
        covarianceMatrix: {
          row1: vector6,
          row2: vector6,
          row3: vector6,
          row4: vector6,
          row5: vector6,
          row6: vector6,
        },
        execution,
      }).finish(),
    result: {
      row1: six,
      row2: six,
      row3: six,
      row4: six,
      row5: six,
      row6: six,
    },
  },
];
const methods = [construct, ...consumers];

function reply(execution = succeeded()): Responder {
  return ({ rpc }, answer) => {
    const method = methods.find((candidate) => candidate.rpc === rpc);
    assert.ok(method !== undefined);
    answer(null, Buffer.from(method.reply(execution)));
  };
}

const loopback = new Loopback(reply());
const { calls, controlCalls } = loopback;
const withClient = loopback.withClient.bind(loopback);
before(() =>
  loopback.start(methods.map(({ rpc }) => `InstrumentOperations/${rpc}`)),
);
after(() => loopback.stop());
beforeEach(() => loopback.reset());

for (const method of methods) {
  void test(`${method.rpc} sends only the item field, with item numbers`, async () => {
    await withClient(async (client) => {
      const references: readonly (readonly [CollectionItemName, number[]])[] = [
        [fixture, itemBytes(40)],
        // Number 17 is Ellipse among items and Plane among objects.
        [{ ...fixture, itemType: ItemType.ellipse }, itemBytes(17)],
        [{ ...fixture, itemType: ItemType.plane }, itemBytes(26)],
        [{ ...fixture, itemType: ItemType.any }, itemBytes(1)],
        // An omitted type stays absent. The server then uses Any.
        [{ collectionName: 'C', itemName: 'F' }, namesOnly],
      ];
      for (const [reference, expected] of references) {
        calls.length = 0;
        assert.deepEqual(await method.invoke(client, reference), method.result);
        assert.deepEqual(
          calls.map(({ rpc }) => rpc),
          [method.rpc],
        );
        const fields = topLevelFields(calls[0]!.request);
        assert.equal(fields.has(1), false, 'the object field is absent');
        assert.deepEqual(
          fields.get(method.itemField)?.map((value) => [...value]),
          [expected],
        );
      }
    });
  });

  void test(`${method.rpc} refuses an object reference before any call`, async () => {
    await withClient(async (client) => {
      const object = { collectionName: 'C', objectName: 'F' };
      const shape = new RegExp(
        `^${method.property} must be a CollectionItemName\\.`,
      );
      const refused: readonly (readonly [unknown, RegExp])[] = [
        [{ ...object, objectType: 'plane' }, shape],
        [object, shape],
        // Without the shape check, these would select any item named F.
        [{ collectionName: 'C', itemName: 'F', objectType: 'plane' }, shape],
        [{ ...object, itemName: 'F' }, shape],
        [{ ...object, ...fixture }, shape],
        [{ collectionName: 'C', itemType: 'tcpFixture' }, /itemName is req/],
        [{ itemName: 'F', itemType: 'tcpFixture' }, /collectionName is req/],
        [{ ...fixture, itemType: 40 }, /must be a string value/],
        [{ ...fixture, itemType: 17 }, /must be a string value/],
        [{ ...fixture, itemType: '40' }, /Unknown MP choice/],
        [{ ...fixture, itemType: 'TCP Fixture' }, /Unknown MP choice/],
        [{ ...fixture, itemType: null }, /cannot be null/],
        [undefined, /is required/],
        [null, /is required/],
        ['C::F', /must be an object/],
        [[fixture], /must be an object/],
      ];
      for (const [reference, message] of refused) {
        await assert.rejects(
          method.invoke(client, reference as CollectionItemName),
          (error: unknown) => {
            assert.ok(
              error instanceof TypeError || error instanceof RangeError,
            );
            assert.match(error.message, message);
            return true;
          },
          JSON.stringify(reference),
        );
      }
      assert.deepEqual(calls, []);
    });
  });

  void test(`${method.rpc} keeps the typed outcome and never repeats a call`, async () => {
    await withClient(async (client) => {
      const completions: MpCompletion[] = [];
      const onMpCompletion = (value: MpCompletion): void => {
        completions.push(value);
      };
      const common = {
        operationId: 'instrument_operations.scripted',
        replayGuidance: ReplayGuidance.REPLAY_GUIDANCE_DO_NOT_REPLAY,
        replaySafety: ReplaySafety.REPLAY_SAFETY_UNSAFE,
      };
      const failures: readonly (readonly [status, OperationError, string])[] = [
        [
          status.DEADLINE_EXCEEDED,
          {
            ...common,
            diagnosticCode: 'worker-watchdog-timeout',
            kind: OperationFailureKind.OPERATION_FAILURE_KIND_WORKER_WATCHDOG_TIMEOUT,
            executionDisposition:
              ExecutionDisposition.EXECUTION_DISPOSITION_STARTED_OUTCOME_UNKNOWN,
            recoveryGuidance:
              RecoveryGuidance.RECOVERY_GUIDANCE_WORKER_REPLACEMENT,
          },
          'startedOutcomeUnknown',
        ],
        [
          status.DATA_LOSS,
          {
            ...common,
            diagnosticCode: 'sdk-output-retrieval-failed',
            kind: OperationFailureKind.OPERATION_FAILURE_KIND_OUTPUT_RETRIEVAL_FAILURE,
            executionDisposition:
              ExecutionDisposition.EXECUTION_DISPOSITION_COMPLETED,
            recoveryGuidance: RecoveryGuidance.RECOVERY_GUIDANCE_NONE,
            mpExecution: succeeded(),
          },
          'completed',
        ],
      ];
      for (const [code, detail, disposition] of failures) {
        calls.length = 0;
        loopback.respond = (_call, answer) => {
          const metadata = new Metadata();
          metadata.set(
            'briosa-operation-error-bin',
            Buffer.from(OperationError.encode(detail).finish()),
          );
          answer({ code, details: 'not parsed', metadata }, null);
        };
        await assert.rejects(
          method.invoke(client, fixture, { onMpCompletion }),
          (error: unknown) => {
            assert.ok(error instanceof BriosaOperationError);
            assert.equal(error.diagnosticCode, detail.diagnosticCode);
            assert.equal(error.executionDisposition, disposition);
            assert.equal(error.replayGuidance, 'doNotReplay');
            assert.equal(error.replaySafety, 'unsafe');
            assert.equal(
              error.mpExecution?.mpResultCode,
              detail.mpExecution?.mpResultCode,
            );
            return true;
          },
        );
        assert.equal(calls.length, 1, disposition);
      }

      // The server has the call when the caller stops waiting for it.
      calls.length = 0;
      const controller = new AbortController();
      loopback.respond = () => controller.abort();
      await assert.rejects(
        method.invoke(client, fixture, {
          onMpCompletion,
          signal: controller.signal,
        }),
        BriosaCallAbortedError,
      );
      assert.equal(calls.length, 1, 'aborted');
      assert.deepEqual(completions, []);
    });
  });
}

void test('a constructed fixture is an item that every consumer accepts', async () => {
  // Collection "Out", item "New", item type 40.
  const returned = '0a034f757412034e65771828';
  await withClient(async (client) => {
    for (const execution of [succeeded(), partialSuccess()]) {
      calls.length = 0;
      loopback.respond = reply(execution);
      const completions: MpCompletion[] = [];
      const constructed = await client.instrumentOperations.constructTcpFixture(
        { requestedTcpFixture: fixture },
        { onMpCompletion: (value) => completions.push(value) },
      );
      assert.deepEqual(constructed, construct.result);
      assert.deepEqual(
        completions.map(({ mpResultCode }) => mpResultCode),
        [execution.mpResultCode],
      );
      for (const consumer of consumers) {
        await consumer.invoke(client, constructed);
        const sent = topLevelFields(calls.at(-1)!.request);
        assert.deepEqual(
          sent.get(consumer.itemField)?.map((value) => value.toString('hex')),
          [returned],
        );
      }
      assert.equal(calls.length, methods.length);
    }
  });
});

// ConstructTcpFixtureResult: resulting_tcp_fixture = 1 (an object),
// resulting_tcp_fixture_item = 2 (an item), execution = 1000.
const field = (number: number, value: readonly number[]): number[] => [
  (number << 3) | 2,
  value.length,
  ...value,
];
const completed = ConstructTcpFixtureResult.encode({
  execution: { ...succeeded(), outputRetrievals: [fixtureRow] },
}).finish();
const answerWith =
  (outputs: readonly number[]): Responder =>
  (_call, answer) =>
    answer(null, Buffer.from([...outputs, ...completed]));

void test('construct merges the two parts of one returned item', async () => {
  const collection = field(2, [0x0a, 1, 0x43]);
  const nameAndType = field(2, [0x12, 1, 0x46, 0x18, 40]);
  loopback.respond = answerWith([...collection, ...nameAndType]);
  await withClient(async (client) => {
    const completions: MpCompletion[] = [];
    const result = await construct.invoke(client, fixture, {
      onMpCompletion: (value) => completions.push(value),
    });
    assert.deepEqual(result, fixture);
    assert.deepEqual(completions, [{ state: 'succeeded', mpResultCode: 2 }]);
    assert.equal(calls.length, 1);
  });
});

void test('construct keeps an earlier failed row when execution is split', async () => {
  const earlier = ConstructTcpFixtureResult.encode({
    execution: {
      ...succeeded(),
      outputRetrievals: [
        {
          ...fixtureRow,
          state: OutputRetrievalState.OUTPUT_RETRIEVAL_STATE_FAILED,
        },
      ],
    },
  }).finish();
  loopback.respond = answerWith([...earlier, ...field(2, itemBytes(40))]);
  await withClient(async (client) => {
    const completions: MpCompletion[] = [];
    await assert.rejects(
      construct.invoke(client, fixture, {
        onMpCompletion: (value) => completions.push(value),
      }),
      BriosaProtocolError,
    );
    assert.deepEqual(completions, [{ state: 'succeeded', mpResultCode: 2 }]);
    assert.equal(calls.length, 1);
  });
});

void test('construct reads each returned number as an item type', async () => {
  await withClient(async (client) => {
    for (const [number, itemType] of [
      [40, 'tcpFixture'],
      [17, 'ellipse'],
      [26, 'plane'],
      [1, 'any'],
    ] as const) {
      loopback.respond = answerWith(field(2, itemBytes(number)));
      assert.deepEqual(await construct.invoke(client, fixture), {
        ...fixture,
        itemType,
      });
    }
  });
});

void test('construct preserves a non-whitespace U+FEFF item name', async () => {
  await withClient(async (client) => {
    loopback.respond = answerWith(
      field(2, [0x0a, 1, 0x43, 0x12, 3, 0xef, 0xbb, 0xbf, 0x18, 40]),
    );
    assert.deepEqual(await construct.invoke(client, fixture), {
      ...fixture,
      itemName: '\ufeff',
    });
    assert.equal(calls.length, 1);
  });
});

const item = field(2, itemBytes(40));
const legacyPlane = field(1, itemBytes(17));
const legacy = 'unexpected-output:resultingTcpFixture';
const missing = 'required-domain-field-missing';
const rejectedReplies: readonly (readonly [string, number[], string])[] = [
  ['only a legacy Plane, number 17', legacyPlane, legacy],
  ['a legacy object numbered 40', field(1, itemBytes(40)), legacy],
  ['an empty legacy object', field(1, []), legacy],
  ['both encodings', [...legacyPlane, ...item], legacy],
  ['an item and an empty object', [...item, ...field(1, [])], legacy],
  ['no fixture', [], 'required-output-missing:resultingTcpFixtureItem'],
  ['an empty item', field(2, []), `${missing}:collectionName`],
  ['an item without a type', field(2, namesOnly), `${missing}:itemType`],
  [
    'an item without a name',
    field(2, [0x0a, 1, 0x43, 0x18, 40]),
    `${missing}:itemName`,
  ],
  [
    'an item without a collection',
    field(2, [0x12, 1, 0x46, 0x18, 40]),
    `${missing}:collectionName`,
  ],
  [
    'a blank item name',
    field(2, [0x0a, 1, 0x43, 0x12, 1, 0x20, 0x18, 40]),
    'invalid-domain-value',
  ],
  [
    'a blank collection name',
    field(2, [0x0a, 0, 0x12, 1, 0x46, 0x18, 40]),
    'invalid-domain-value',
  ],
  [
    'only a next-line character as its name',
    field(2, [0x0a, 1, 0x43, 0x12, 2, 0xc2, 0x85, 0x18, 40]),
    'invalid-domain-value',
  ],
  ['an unspecified type', field(2, itemBytes(0)), 'unknown-enum-value'],
  ['an undefined type', field(2, itemBytes(43)), 'unknown-enum-value'],
];
for (const [name, outputs, diagnosticCode] of rejectedReplies) {
  void test(`construct rejects a completed reply with ${name}`, async () => {
    await withClient(async (client) => {
      loopback.respond = answerWith(outputs);
      const completions: MpCompletion[] = [];
      await assert.rejects(
        construct.invoke(client, fixture, {
          onMpCompletion: (value) => completions.push(value),
        }),
        (error: unknown) => {
          assert.ok(error instanceof BriosaProtocolError);
          assert.equal(error.diagnosticCode, diagnosticCode);
          return true;
        },
      );
      // The step ran. The caller learns that, and the client never repeats it.
      assert.deepEqual(completions, [{ state: 'succeeded', mpResultCode: 2 }]);
      assert.equal(calls.length, 1);
    });
  });
}

void test('the returned item needs exactly one clean retrieval after completion', async () => {
  const invalid: MpExecutionDetails['outputRetrievals'][] = [
    [],
    [fixtureRow, fixtureRow],
    [{ ...fixtureRow, fieldName: 'resulting_tcp_fixture' }],
    [
      {
        ...fixtureRow,
        state: OutputRetrievalState.OUTPUT_RETRIEVAL_STATE_NOT_ATTEMPTED,
      },
    ],
    [
      {
        ...fixtureRow,
        state: OutputRetrievalState.OUTPUT_RETRIEVAL_STATE_FAILED,
      },
    ],
    [{ ...fixtureRow, diagnosticCode: 'sdk-output-getter-refused' }],
    [{ ...fixtureRow, diagnosticCode: '' }],
  ];
  await withClient(async (client) => {
    for (const execution of [succeeded(), partialSuccess()]) {
      for (const outputRetrievals of invalid) {
        const wire = ConstructTcpFixtureResult.encode({
          execution: { ...execution, outputRetrievals },
        }).finish();
        calls.length = 0;
        loopback.respond = (_call, answer) =>
          answer(null, Buffer.from([...item, ...wire]));
        const completions: MpCompletion[] = [];
        await assert.rejects(
          construct.invoke(client, fixture, {
            onMpCompletion: (value) => completions.push(value),
          }),
          (error: unknown) => {
            assert.ok(error instanceof BriosaProtocolError);
            assert.equal(error.diagnosticCode, 'tcp-fixture-retrieval-invalid');
            return true;
          },
        );
        assert.deepEqual(
          completions.map(({ mpResultCode }) => mpResultCode),
          [execution.mpResultCode],
        );
        assert.equal(calls.length, 1);
      }
    }
  });
});

// A typed DATA_LOSS failure, as the server writes it: one OperationError.
const retrievalFailure = {
  operationId: 'instrument_operations.construct_tcp_fixture',
  kind: OperationFailureKind.OPERATION_FAILURE_KIND_OUTPUT_RETRIEVAL_FAILURE,
  diagnosticCode: 'sdk-output-retrieval-failed',
  executionDisposition: ExecutionDisposition.EXECUTION_DISPOSITION_COMPLETED,
  recoveryGuidance: RecoveryGuidance.RECOVERY_GUIDANCE_NONE,
  replayGuidance: ReplayGuidance.REPLAY_GUIDANCE_DO_NOT_REPLAY,
  replaySafety: ReplaySafety.REPLAY_SAFETY_UNSAFE,
} satisfies OperationError;

// The same failure, split by hand. OperationError: mp_execution = 6, a
// singular message that protobuf merges: scalars keep the last value and list
// entries append. MpExecutionDetails: state = 1, mp_result_code = 2,
// output_retrievals = 3. OutputRetrievalDetails: field_name = 1, state = 2,
// diagnostic_code = 3. The pieces sit apart, with the other fields between.
const text = (value: string): number[] => [...Buffer.from(value)];
const execution = (...parts: readonly number[][]): number[] =>
  field(6, parts.flat());
const retrieval = (...parts: readonly number[][]): number[] =>
  field(3, parts.flat());
const stateAndCode = (state: number, code: number): number[] => [
  0x08,
  state,
  0x10,
  code,
];
const rowName = field(1, text('resulting_tcp_fixture_item'));
const rowFailed = [0x10, 3];
const rowDiagnostic = field(3, text('sdk-output-getter-refused'));
const failedRow = retrieval(rowName, rowFailed, rowDiagnostic);
const skippedRow = retrieval(
  field(1, text('resulting_tcp_fixture')),
  [0x10, 2],
);
const split = (first: number[], second: number[]): Buffer =>
  Buffer.from([
    ...first,
    ...OperationError.encode(retrievalFailure).finish(),
    ...second,
  ]);

const failedRetrieval = {
  fieldName: 'resulting_tcp_fixture_item',
  state: 'failed',
  diagnosticCode: 'sdk-output-getter-refused',
};
const skippedRetrieval = {
  fieldName: 'resulting_tcp_fixture',
  state: 'notAttempted',
  diagnosticCode: null,
};
// Every public property of the typed failure, written out by hand.
const typedFailure = (
  state: string,
  mpResultCode: number,
  outputRetrievals: readonly object[],
): object => ({
  name: 'BriosaOperationError',
  message: 'Briosa operation failed (sdk-output-retrieval-failed).',
  operationId: 'instrument_operations.construct_tcp_fixture',
  kind: 'outputRetrievalFailure',
  diagnosticCode: 'sdk-output-retrieval-failed',
  executionDisposition: 'completed',
  recoveryGuidance: 'none',
  replayGuidance: 'doNotReplay',
  replaySafety: 'unsafe',
  completionUnknown: false,
  reconciliationRequired: false,
  policyDenial: null,
  mpExecution: { state, mpResultCode, outputRetrievals },
});
const observed = (error: BriosaOperationError): object => ({
  name: error.name,
  message: error.message,
  operationId: error.operationId,
  kind: error.kind,
  diagnosticCode: error.diagnosticCode,
  executionDisposition: error.executionDisposition,
  recoveryGuidance: error.recoveryGuidance,
  replayGuidance: error.replayGuidance,
  replaySafety: error.replaySafety,
  completionUnknown: error.completionUnknown,
  reconciliationRequired: error.reconciliationRequired,
  policyDenial: error.policyDenial,
  mpExecution: error.mpExecution,
});

/** Calls construct once over loopback and returns what it threw. */
async function failConstruct(
  client: BriosaClient,
  trailer: Uint8Array,
): Promise<unknown> {
  calls.length = 0;
  loopback.respond = (_call, answer) => {
    const metadata = new Metadata();
    metadata.set('briosa-operation-error-bin', Buffer.from(trailer));
    answer({ code: status.DATA_LOSS, details: 'not parsed', metadata }, null);
  };
  const completions: MpCompletion[] = [];
  const thrown = await construct
    .invoke(client, fixture, {
      onMpCompletion: (value) => completions.push(value),
    })
    .then(
      () => assert.fail('construct resolved'),
      (error: unknown) => error,
    );
  // The failure is final: the client neither repeats nor reports a completion.
  assert.equal(calls.length, 1);
  assert.deepEqual(completions, []);
  return thrown;
}

const occurrences = (trailer: Uint8Array): number =>
  topLevelFields(Buffer.from(trailer)).get(6)?.length ?? 0;

const failures: (readonly [string, Uint8Array, number, object])[] = [];
for (const [code, state, name] of [
  [2, 1, 'succeeded'],
  [4, 6, 'partialSuccess'],
] as const) {
  const expected = typedFailure(name, code, [failedRetrieval]);
  failures.push(
    [
      `MP ${code} details in one message`,
      OperationError.encode({
        ...retrievalFailure,
        mpExecution: {
          state,
          mpResultCode: code,
          outputRetrievals: [
            {
              fieldName: 'resulting_tcp_fixture_item',
              state: OutputRetrievalState.OUTPUT_RETRIEVAL_STATE_FAILED,
              diagnosticCode: 'sdk-output-getter-refused',
            },
          ],
        },
      }).finish(),
      1,
      expected,
    ],
    [
      `MP ${code} details split, the failed row first`,
      split(execution(failedRow), execution(stateAndCode(state, code))),
      2,
      expected,
    ],
    [
      `MP ${code} details split, the state and code first`,
      split(execution(stateAndCode(state, code)), execution(failedRow)),
      2,
      expected,
    ],
  );
}
// Two entries stay two entries, in order, wherever the split falls.
const bothRows = typedFailure('succeeded', 2, [
  failedRetrieval,
  skippedRetrieval,
]);
failures.push(
  [
    'two rows in one message',
    split([], execution(stateAndCode(1, 2), failedRow, skippedRow)),
    1,
    bothRows,
  ],
  [
    'two rows, one in each part',
    split(execution(stateAndCode(1, 2), failedRow), execution(skippedRow)),
    2,
    bothRows,
  ],
  [
    'two rows, the state and code last',
    split(execution(failedRow), execution(skippedRow, stateAndCode(1, 2))),
    2,
    bothRows,
  ],
  // Entries never merge: one row written as two entries stays two rows.
  [
    'one row written as two entries',
    split(
      execution(stateAndCode(1, 2), retrieval(rowName, rowFailed)),
      execution(retrieval(rowDiagnostic)),
    ),
    2,
    typedFailure('succeeded', 2, [
      { ...failedRetrieval, diagnosticCode: null },
      {
        fieldName: '',
        state: 'unspecified',
        diagnosticCode: 'sdk-output-getter-refused',
      },
    ]),
  ],
  // A later state and code replace earlier ones; the row stays.
  [
    'a later state and code',
    split(
      execution(stateAndCode(1, 2), failedRow),
      execution(stateAndCode(6, 4)),
    ),
    2,
    typedFailure('partialSuccess', 4, [failedRetrieval]),
  ],
);
for (const [name, trailer, count, expected] of failures) {
  void test(`a typed failure keeps ${name}`, async () => {
    assert.equal(occurrences(trailer), count);
    await withClient(async (client) => {
      const error = await failConstruct(client, trailer);
      // Each assert.ok has a message. Without one, a failure here stalls
      // Node 24.0.0 while it builds the message from this source file.
      assert.ok(error instanceof BriosaOperationError, String(error));
      assert.deepEqual(observed(error), expected);
    });
  });
}

// Each part must be complete on its own. Joined, these parts would decode,
// so a decoder that borrowed bytes across parts would accept them.
const malformedParts: readonly (readonly [string, number[], number[]])[] = [
  [
    'an incomplete diagnostic inside a retrieval row',
    execution(stateAndCode(1, 2), retrieval(rowName, rowFailed, [0x1a, 2])),
    execution([0x08, 1]),
  ],
  [
    'a zero tag after two parts',
    execution(failedRow),
    [...execution(stateAndCode(1, 2)), 0],
  ],
  [
    'an unmatched end group after two parts',
    execution(failedRow),
    [...execution(stateAndCode(1, 2)), 0x0c],
  ],
  [
    'a state that continues past its part',
    execution([0x08, 0x81]),
    execution([0x00, 0x10, 2], failedRow),
  ],
  [
    'a row longer than its part',
    execution(stateAndCode(1, 2), [0x1a, failedRow.length - 2]),
    execution(failedRow.slice(2)),
  ],
  [
    'a part longer than the trailer',
    execution(stateAndCode(1, 2), failedRow),
    [0x32, 0x10, 0x08],
  ],
];
for (const [name, first, second] of malformedParts) {
  void test(`a typed failure with ${name} is malformed`, async () => {
    const trailer = split(first, second);
    await withClient(async (client) => {
      const error = await failConstruct(client, trailer);
      assert.ok(error instanceof BriosaTransportError, String(error));
      assert.equal(error.diagnosticCode, 'typed-error-malformed');
    });
  });
}

void test('a live 4.0 server is refused before the SDK starts', async () => {
  loopback.revision = 0;
  const client = loopback.createClient();
  await assert.rejects(
    client.start(),
    (error: unknown) =>
      error instanceof BriosaCompatibilityError &&
      error.diagnosticCode === 'server-contract-incompatible',
  );
  await client.stop();
  assert.deepEqual(controlCalls, ['info', 'capabilities']);
  assert.deepEqual(calls, []);
});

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

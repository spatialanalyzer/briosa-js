// Successful MP replies whose execution details arrive split, through the
// client and its real gRPC transport. The server writes one message. A peer
// may split the singular execution message (field 1000) into parts, which
// protobuf merges: scalars keep the last value and list entries append.

import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';

import {
  QueryPointToPointAlongCurveRequest,
  QueryPointToPointAlongCurveResult,
} from '../src/generated/protocol/briosa/analysis_operations.js';
import { GetWorkingDirectoryResult } from '../src/generated/protocol/briosa/file_operations.js';
import { OutputRetrievalState } from '../src/generated/protocol/briosa/operation_outcomes.js';
import {
  BriosaTransportError,
  getRelationshipAssociatedDataWithOutputs,
  getWorkingDirectory,
  ObjectType,
  queryPointToPointAlongCurve,
  type BriosaClient,
  type MpCompletion,
} from '../src/index.js';
import { GrpcClientTransport } from '../src/transport.js';
import { Loopback } from './support/loopback.js';

// The bytes are written by hand. MpExecutionDetails: state = 1,
// mp_result_code = 2, output_retrievals = 3. OutputRetrievalDetails:
// field_name = 1, state = 2.
const varint = (value: number): number[] => {
  const bytes: number[] = [];
  for (; value > 0x7f; value >>>= 7) bytes.push((value & 0x7f) | 0x80);
  return [...bytes, value];
};
const field = (number: number, value: readonly number[]): number[] => [
  ...varint((number << 3) | 2),
  ...varint(value.length),
  ...value,
];
const text = (value: string): number[] => [...Buffer.from(value)];
const execution = (...parts: readonly number[][]): number[] =>
  field(1000, parts.flat());
const stateAndCode = (state: number, code: number): number[] => [
  0x08,
  state,
  0x10,
  code,
];
const retrievedRow = (name: string): number[] =>
  field(3, [...field(1, text(name)), 0x10, 1]);

interface Reply {
  readonly rpc: string;
  /** The one public call, with an observer of its completion. */
  readonly invoke: (
    client: BriosaClient,
    onMpCompletion: (completion: MpCompletion) => void,
  ) => Promise<unknown>;
  /** The reply as the server writes it: one message. */
  readonly original: (state: number, code: number) => Uint8Array;
  /** The reply's output field, written by hand. */
  readonly output: number[];
  readonly row: number[];
  readonly result: unknown;
}

const distance = Buffer.alloc(8);
distance.writeDoubleLE(12.5);
const directory = String.raw`C:\Working`;

const replies: readonly Reply[] = [
  {
    // An ordinary operation: its codec does not merge any field.
    rpc: 'AnalysisOperations/QueryPointToPointAlongCurve',
    invoke: (client, onMpCompletion) =>
      queryPointToPointAlongCurve(
        client,
        {
          value1stPoint: {
            collectionName: 'A',
            groupName: 'G',
            targetName: '1',
          },
          value2ndPoint: {
            collectionName: 'A',
            groupName: 'G',
            targetName: '2',
          },
          curve: {
            collectionName: 'A',
            objectName: 'C',
            objectType: ObjectType.any,
          },
        },
        { onMpCompletion },
      ),
    original: (state, code) =>
      QueryPointToPointAlongCurveResult.encode({
        distanceAlongCurve: 12.5,
        execution: {
          state,
          mpResultCode: code,
          outputRetrievals: [
            {
              fieldName: 'distance_along_curve',
              state: OutputRetrievalState.OUTPUT_RETRIEVAL_STATE_RETRIEVED,
            },
          ],
        },
      }).finish(),
    output: [0x09, ...distance],
    row: retrievedRow('distance_along_curve'),
    result: 12.5,
  },
  {
    // The separate public function, on its own transport method.
    rpc: 'FileOperations/GetWorkingDirectory',
    invoke: (client, onMpCompletion) =>
      getWorkingDirectory(client, { onMpCompletion }),
    original: (state, code) =>
      GetWorkingDirectoryResult.encode({
        directory,
        execution: {
          state,
          mpResultCode: code,
          outputRetrievals: [
            {
              fieldName: 'directory',
              state: OutputRetrievalState.OUTPUT_RETRIEVAL_STATE_RETRIEVED,
            },
          ],
        },
      }).finish(),
    output: field(1, text(directory)),
    row: retrievedRow('directory'),
    result: directory,
  },
];

const loopback = new Loopback((_call, answer) => answer(null, Buffer.alloc(0)));
const { calls } = loopback;
before(() =>
  loopback.start([
    ...replies.map(({ rpc }) => rpc),
    'RelationshipOperations/GetRelationshipAssociatedData',
  ]),
);
after(() => loopback.stop());
beforeEach(() => loopback.reset());

// This public result exposes rows, so losing the first part is observable
// even when the last part supplies the entire completion.
void test('the opted-in relationship read keeps all five rows before the completion', async () => {
  const fields = [
    'relationship_type',
    'individual_points',
    'point_groups',
    'point_clouds',
    'objects',
  ];
  const bytes = Buffer.from([
    ...execution(...fields.slice(0, 2).map(retrievedRow)),
    ...field(1, field(1, text('Plane'))),
    ...execution(...fields.slice(2).map(retrievedRow), stateAndCode(1, 2)),
  ]);
  loopback.respond = (_call, answer) => answer(null, bytes);
  await loopback.withClient(async (client) => {
    const completions: MpCompletion[] = [];
    const result = await getRelationshipAssociatedDataWithOutputs(
      client,
      {
        relationshipName: {
          collectionName: 'C',
          itemName: 'R',
          itemType: 'relationship',
        },
        allowPartialResults: true,
      },
      { onMpCompletion: (value) => completions.push(value) },
    );
    assert.deepEqual(
      result.outputRetrievals,
      fields.map((fieldName) => ({
        fieldName,
        state: 'retrieved',
        diagnosticCode: null,
      })),
    );
    assert.deepEqual(completions, [{ state: 'succeeded', mpResultCode: 2 }]);
    assert.deepEqual(
      calls.map(({ rpc }) => rpc),
      ['GetRelationshipAssociatedData'],
    );
  });
});

/** Answers one call with the given reply and returns what the call did. */
async function callWith(
  client: BriosaClient,
  reply: Reply,
  bytes: Uint8Array,
): Promise<{
  readonly result?: unknown;
  readonly error?: unknown;
  readonly completions: readonly MpCompletion[];
}> {
  calls.length = 0;
  loopback.respond = (_call, answer) => answer(null, Buffer.from(bytes));
  const completions: MpCompletion[] = [];
  const outcome = await reply
    .invoke(client, (completion) => completions.push(completion))
    .then(
      (result) => ({ result, completions }),
      (error: unknown) => ({ error, completions }),
    );
  // The client never repeats a call, whatever the reply.
  assert.deepEqual(
    calls.map(({ rpc }) => rpc),
    [reply.rpc.slice(reply.rpc.indexOf('/') + 1)],
  );
  return outcome;
}

for (const reply of replies) {
  const name = reply.rpc.slice(reply.rpc.indexOf('/') + 1);
  // These public methods return a scalar. Inspect the transport response
  // before mapping so dropping a row from the first part fails the test.
  void test(`${name} retains a retrieval row before the completion`, async () => {
    const answerBytes = Buffer.from([
      ...execution(reply.row),
      ...reply.output,
      ...execution(stateAndCode(1, 2)),
    ]);
    loopback.respond = (_call, answer) => answer(null, answerBytes);
    const transport = new GrpcClientTransport(loopback.target);
    try {
      const directoryCall = name === 'GetWorkingDirectory';
      const result = directoryCall
        ? await transport.getWorkingDirectory(5000)
        : await transport.invokeOperation(
            'AnalysisOperations',
            'QueryPointToPointAlongCurve',
            {},
            QueryPointToPointAlongCurveRequest,
            QueryPointToPointAlongCurveResult,
            5000,
          );
      assert.deepEqual(
        calls.map(({ rpc }) => rpc),
        [name],
      );
      assert.deepEqual(
        result.execution?.outputRetrievals?.map((row) => [
          row.fieldName,
          row.state,
        ]),
        [
          [
            directoryCall ? 'directory' : 'distance_along_curve',
            OutputRetrievalState.OUTPUT_RETRIEVAL_STATE_RETRIEVED,
          ],
        ],
      );
    } finally {
      transport.close();
    }
  });

  for (const [code, state, completion] of [
    [2, 1, 'succeeded'],
    [4, 6, 'partialSuccess'],
  ] as const) {
    const parts = execution(stateAndCode(state, code));
    const row = execution(reply.row);
    const cases: readonly (readonly [string, Uint8Array, number])[] = [
      ['in one message', reply.original(state, code), 1],
      [
        'split, the row first',
        Buffer.from([...row, ...reply.output, ...parts]),
        2,
      ],
      [
        'split, the state and code first',
        Buffer.from([...parts, ...reply.output, ...row]),
        2,
      ],
    ];
    for (const [shape, bytes, count] of cases) {
      void test(`${name} reports MP ${code} once with its execution ${shape}`, async () => {
        assert.equal(
          countExecutionFields(Buffer.from(bytes)),
          count,
          'execution parts',
        );
        await loopback.withClient(async (client) => {
          const outcome = await callWith(client, reply, bytes);
          assert.equal(outcome.error, undefined, String(outcome.error));
          assert.deepEqual(outcome.result, reply.result);
          assert.deepEqual(outcome.completions, [
            { state: completion, mpResultCode: code },
          ]);
        });
      });
    }
  }

  // Each part must be complete on its own. Joined, the first two pairs of
  // parts would decode, so a decoder that borrowed bytes across parts would
  // accept them.
  // The row's tag and length take one byte each.
  const rowContent = reply.row.slice(2);
  assert.equal(reply.row[1], rowContent.length);
  const malformed: readonly (readonly [string, number[]])[] = [
    [
      'an incomplete diagnostic inside a retrieval row',
      [
        ...reply.output,
        ...execution(stateAndCode(1, 2), field(3, [0x1a, 2])),
        ...execution([0x08, 1]),
      ],
    ],
    [
      'a zero tag after the second part',
      [
        ...reply.output,
        ...execution(reply.row),
        ...execution(stateAndCode(1, 2)),
        0,
      ],
    ],
    [
      'an unmatched end group after the second part',
      [
        ...reply.output,
        ...execution(reply.row),
        ...execution(stateAndCode(1, 2)),
        0x0c,
      ],
    ],
    [
      'a state that continues past its part',
      [
        ...execution([0x08, 0x81]),
        ...reply.output,
        ...execution([0x00, 0x10, 2], reply.row),
      ],
    ],
    [
      'a row longer than its part',
      [
        ...execution(stateAndCode(1, 2), [0x1a, rowContent.length]),
        ...reply.output,
        ...execution(rowContent),
      ],
    ],
    [
      'a part longer than the reply',
      [...reply.original(1, 2), ...varint(8002), 0x10, 0x08],
    ],
  ];
  for (const [shape, bytes] of malformed) {
    void test(`${name} rejects a reply with ${shape}, then keeps working`, async () => {
      await loopback.withClient(async (client) => {
        const outcome = await callWith(client, reply, Buffer.from(bytes));
        assert.ok(
          outcome.error instanceof BriosaTransportError,
          String(outcome.error),
        );
        assert.equal(outcome.error.diagnosticCode, 'transport-internal');
        assert.deepEqual(outcome.completions, []);
        // The connection stays usable for the next call.
        const next = await callWith(client, reply, reply.original(1, 2));
        assert.deepEqual(next.result, reply.result);
        assert.deepEqual(next.completions, [
          { state: 'succeeded', mpResultCode: 2 },
        ]);
      });
    });
  }
}

/** Counts top-level occurrences of field 1000 without any protobuf code. */
function countExecutionFields(message: Buffer): number {
  let at = 0;
  let count = 0;
  const read = (): number => {
    let value = 0;
    for (let shift = 0; ; shift += 7) {
      const byte = message.readUInt8(at++);
      value += (byte & 0x7f) * 2 ** shift;
      if (byte < 0x80) return value;
    }
  };
  while (at < message.length) {
    const tag = read();
    const wireType = tag & 7;
    if (wireType === 0) read();
    else if (wireType === 1) at += 8;
    else {
      assert.equal(wireType, 2);
      const length = read();
      at += length;
    }
    if (tag >>> 3 === 1000) count += 1;
  }
  return count;
}

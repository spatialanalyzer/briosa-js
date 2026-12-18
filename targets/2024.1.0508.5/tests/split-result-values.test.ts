// Successful MP replies whose output messages arrive split, through the
// public client and its real gRPC transport. The server writes each message
// once. A peer may split a singular message into parts, which protobuf
// merges: scalars and strings keep their last value and list entries append
// in wire order. Every part, and every list element, must be complete on its
// own. The bytes are written by hand, without any protobuf code.

import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';

import {
  BriosaProtocolError,
  BriosaTransportError,
  doRelationshipFit,
  getIthPointFromGroup,
  getNamedDoubleListVariable,
  getPointsToPointsRelationshipAssociatedData,
  getRelationshipAssociatedDataWithOutputs,
  getWorkingDirectory,
  ObjectType,
  type BriosaClient,
  type MpCompletion,
} from '../src/index.js';
import { Loopback } from './support/loopback.js';

const varint = (value: number): number[] => {
  const bytes: number[] = [];
  for (; value > 0x7f; value >>>= 7) bytes.push((value & 0x7f) | 0x80);
  return [...bytes, value];
};
/** A length-delimited field. */
const field = (number: number, ...content: readonly number[][]): number[] => {
  const value = content.flat();
  return [...varint((number << 3) | 2), ...varint(value.length), ...value];
};
const text = (value: string): number[] => [...Buffer.from(value)];
const float64 = (value: number): number[] => {
  const bytes = Buffer.alloc(8);
  bytes.writeDoubleLE(value);
  return [...bytes];
};
/** A double field (wire type 1). */
const double = (number: number, value: number): number[] => [
  ...varint((number << 3) | 1),
  ...float64(value),
];
// PointName: collection_name = 1, group_name = 2, target_name = 3.
const point = (target: string, collection = 'C', group = 'G'): number[] => [
  ...field(1, text(collection)),
  ...field(2, text(group)),
  ...field(3, text(target)),
];
// MpExecutionDetails: state = 1, mp_result_code = 2, output_retrievals = 3.
// OutputRetrievalDetails: field_name = 1, state = 2 (1 is retrieved).
const row = (name: string): number[] =>
  field(3, field(1, text(name)), [0x10, 1]);
const stateAndCode = (code: 2 | 4): number[] => [
  0x08,
  code === 2 ? 1 : 6,
  0x10,
  code,
];
const execution = (...parts: readonly number[][]): number[] =>
  field(1000, ...parts);

const loopback = new Loopback((_call, answer) => answer(null, Buffer.alloc(0)));
const { calls } = loopback;
before(() =>
  loopback.start([
    'RelationshipOperations/GetPointsToPointsRelationshipAssociatedData',
    'RelationshipOperations/GetRelationshipAssociatedData',
    'RelationshipOperations/DoRelationshipFit',
    'AnalysisOperations/GetIthPointFromGroup',
    'FileOperations/GetWorkingDirectory',
    'Variables/GetNamedDoubleListVariable',
  ]),
);
after(() => loopback.stop());
beforeEach(() => loopback.reset());

interface Outcome {
  readonly result?: unknown;
  readonly error?: unknown;
  readonly completions: readonly MpCompletion[];
}

/** Answers one call with the given reply and returns what the call did. */
async function callWith(
  rpc: string,
  invoke: (
    onMpCompletion: (completion: MpCompletion) => void,
  ) => Promise<unknown>,
  bytes: readonly number[],
): Promise<Outcome> {
  calls.length = 0;
  loopback.respond = (_call, answer) => answer(null, Buffer.from(bytes));
  const completions: MpCompletion[] = [];
  const outcome = await invoke((completion) =>
    completions.push(completion),
  ).then(
    (result) => ({ result, completions }),
    (error: unknown) => ({ error, completions }),
  );
  // The client never repeats a call, whatever the reply.
  assert.deepEqual(
    calls.map((call) => call.rpc),
    [rpc],
  );
  return outcome;
}

const relationshipName = {
  collectionName: 'C',
  itemName: 'R',
  itemType: 'relationship',
} as const;

function readPoints(client: BriosaClient) {
  return (onMpCompletion: (completion: MpCompletion) => void) =>
    getPointsToPointsRelationshipAssociatedData(
      client,
      { relationshipName },
      { onMpCompletion },
    );
}

const pointName = (targetName: string) => ({
  collectionName: 'C',
  groupName: 'G',
  targetName,
});

// GetPointsToPointsRelationshipAssociatedDataResult: associated_data = 1.
// PointsToPointsRelationshipAssociatedData: nominal_points = 1 and
// actual_points = 2, both lists of PointName.
const data = (...content: readonly number[][]): number[] =>
  field(1, ...content);
const nominal = (target: string): number[] => field(1, point(target));
const actual = (target: string): number[] => field(2, point(target));

for (const code of [2, 4] as const) {
  const finished = execution(row('associated_data'), stateAndCode(code));
  const completion = {
    state: code === 2 ? 'succeeded' : 'partialSuccess',
    mpResultCode: code,
  };
  const points: readonly (readonly [
    string,
    number[],
    readonly string[],
    readonly string[],
  ])[] = [
    [
      'in one message',
      [...data(nominal('N'), actual('A')), ...finished],
      ['N'],
      ['A'],
    ],
    [
      'split, the nominal point first',
      [...data(nominal('N')), ...data(actual('A')), ...finished],
      ['N'],
      ['A'],
    ],
    [
      'split, the actual point first',
      [...data(actual('A')), ...data(nominal('N')), ...finished],
      ['N'],
      ['A'],
    ],
    [
      'split around the execution details',
      [...data(actual('A')), ...finished, ...data(nominal('N'))],
      ['N'],
      ['A'],
    ],
    [
      'split, with the execution details split too',
      [
        ...execution(row('associated_data')),
        ...data(nominal('N')),
        ...execution(stateAndCode(code)),
        ...data(actual('A')),
      ],
      ['N'],
      ['A'],
    ],
    [
      'split inside one list, in wire order',
      [...data(nominal('B'), actual('A')), ...data(nominal('N')), ...finished],
      ['B', 'N'],
      ['A'],
    ],
    [
      'split, with repeated equal entries',
      [
        ...data(nominal('N'), nominal('N')),
        ...data(actual('A'), nominal('N')),
        ...data(actual('A')),
        ...finished,
      ],
      ['N', 'N', 'N'],
      ['A', 'A'],
    ],
    [
      'split, with an empty part after the data',
      [...data(nominal('N'), actual('A')), ...data(), ...finished],
      ['N'],
      ['A'],
    ],
    [
      'split, with an empty part before the data',
      [...data(), ...data(nominal('N'), actual('A')), ...finished],
      ['N'],
      ['A'],
    ],
    ['present and empty', [...data(), ...finished], [], []],
    [
      'present and empty in two parts',
      [...data(), ...data(), ...finished],
      [],
      [],
    ],
    [
      'with a leading byte order mark, in one message',
      [...data(nominal('\uFEFFN'), actual('\uFEFF')), ...finished],
      ['\uFEFFN'],
      ['\uFEFF'],
    ],
    [
      'with a leading byte order mark, split',
      [
        ...data(actual('\uFEFFA')),
        ...data(nominal('\uFEFF\uFEFFN')),
        ...finished,
      ],
      ['\uFEFF\uFEFFN'],
      ['\uFEFFA'],
    ],
  ];
  for (const [shape, bytes, nominalPoints, actualPoints] of points) {
    void test(`points-to-points data with MP ${code} ${shape}`, async () => {
      await loopback.withClient(async (client) => {
        const outcome = await callWith(
          'GetPointsToPointsRelationshipAssociatedData',
          readPoints(client),
          bytes,
        );
        assert.equal(outcome.error, undefined, String(outcome.error));
        assert.deepEqual(outcome.result, {
          nominalPoints: nominalPoints.map(pointName),
          actualPoints: actualPoints.map(pointName),
        });
        assert.deepEqual(outcome.completions, [completion]);
      });
    });
  }

  void test(`missing points-to-points data with MP ${code} is not an empty result`, async () => {
    await loopback.withClient(async (client) => {
      const outcome = await callWith(
        'GetPointsToPointsRelationshipAssociatedData',
        readPoints(client),
        finished,
      );
      assert.ok(
        outcome.error instanceof BriosaProtocolError,
        String(outcome.error),
      );
      assert.equal(
        outcome.error.diagnosticCode,
        'required-output-missing:associatedData',
      );
      assert.deepEqual(outcome.completions, [completion]);
    });
  });
}

// A point whose target name claims more bytes than the point holds. Read
// past its end, the name would swallow the bytes that follow.
const overrunningPoint = (swallowed: number): number[] => [
  ...field(1, text('C')),
  ...field(2, text('G')),
  ...varint((3 << 3) | 2),
  ...varint(1 + swallowed),
  ...text('N'),
];
const swallowedNominal = nominal('B');
const done = execution(row('associated_data'), stateAndCode(2));
const malformedPoints: readonly (readonly [string, number[]])[] = [
  [
    'a field numbered zero before two parts',
    [0x02, 0, ...data(nominal('N')), ...data(actual('A')), ...done],
  ],
  [
    'a field numbered zero before an overlong name',
    [
      0x02,
      0,
      ...data(
        field(1, overrunningPoint(swallowedNominal.length)),
        swallowedNominal,
        actual('A'),
      ),
      ...done,
    ],
  ],
  [
    'an unknown group closed by a different field',
    [0x53, 0x5c, ...data(nominal('N')), ...data(actual('A')), ...done],
  ],
  [
    'a truncated second part containing a zero tag',
    [...data(nominal('N'), actual('A')), ...done, 0x0a, 0x20, 0],
  ],
  [
    'a name that continues into the next part',
    [
      ...data(field(1, overrunningPoint(swallowedNominal.length))),
      ...data(swallowedNominal, actual('A')),
      ...done,
    ],
  ],
  [
    'a name that continues into the next point of one message',
    [
      ...data(
        field(1, overrunningPoint(swallowedNominal.length)),
        swallowedNominal,
        actual('A'),
      ),
      ...done,
    ],
  ],
  [
    'a point longer than its part',
    [
      ...data([0x0a, point('N').length], point('N').slice(0, 4)),
      ...data(point('N').slice(4), actual('A')),
      ...done,
    ],
  ],
  [
    'a part longer than the reply',
    [...data(nominal('N'), actual('A')), ...done, 0x0a, 0x20, 0x0a, 0x00],
  ],
  [
    'a standalone end-group after a complete unsplit reply',
    [...data(nominal('N'), actual('A')), ...done, 0x54],
  ],
  [
    'a zero tag after the second part',
    [...data(nominal('N')), ...data(actual('A')), ...done, 0],
  ],
  [
    'a zero tag inside a point',
    [...data(field(1, [0], point('N')), actual('A')), ...done],
  ],
];
for (const [shape, bytes] of malformedPoints) {
  void test(`points-to-points data with ${shape} is rejected, then the client keeps working`, async () => {
    await loopback.withClient(async (client) => {
      const outcome = await callWith(
        'GetPointsToPointsRelationshipAssociatedData',
        readPoints(client),
        bytes,
      );
      assert.ok(
        outcome.error instanceof BriosaTransportError,
        `${String(outcome.error)} ${JSON.stringify(outcome.result)}`,
      );
      assert.equal(outcome.error.diagnosticCode, 'transport-internal');
      assert.deepEqual(outcome.completions, []);
      const next = await callWith(
        'GetPointsToPointsRelationshipAssociatedData',
        readPoints(client),
        [...data(nominal('N'), actual('A')), ...done],
      );
      assert.deepEqual(next.result, {
        nominalPoints: [pointName('N')],
        actualPoints: [pointName('A')],
      });
      assert.deepEqual(next.completions, [
        { state: 'succeeded', mpResultCode: 2 },
      ]);
    });
  });
}

void test('a complete unknown group does not separate split lists', async () => {
  await loopback.withClient(async (client) => {
    const outcome = await callWith(
      'GetPointsToPointsRelationshipAssociatedData',
      readPoints(client),
      [
        ...data(nominal('N')),
        0x53,
        0x08,
        1,
        0x54,
        ...data(actual('A')),
        ...done,
      ],
    );
    assert.equal(outcome.error, undefined, String(outcome.error));
    assert.deepEqual(outcome.result, {
      nominalPoints: [pointName('N')],
      actualPoints: [pointName('A')],
    });
    assert.deepEqual(outcome.completions, [
      { state: 'succeeded', mpResultCode: 2 },
    ]);
  });
});

// Keep the previous terminator behavior for a complete unsplit reply.
void test('an unsplit reply still ends at a zero tag after its fields', async () => {
  await loopback.withClient(async (client) => {
    const outcome = await callWith(
      'GetPointsToPointsRelationshipAssociatedData',
      readPoints(client),
      [...data(nominal('N'), actual('A')), ...done, 0, 0xff],
    );
    assert.equal(outcome.error, undefined, String(outcome.error));
    assert.deepEqual(outcome.result, {
      nominalPoints: [pointName('N')],
      actualPoints: [pointName('A')],
    });
    assert.deepEqual(outcome.completions, [
      { state: 'succeeded', mpResultCode: 2 },
    ]);
  });
});

// The name-result reader of the opted-in relationship read keeps its own
// checks. A point name in one message cannot swallow the next point either.
// RelationshipAssociatedData: relationship_type = 1, individual_points = 2.
void test('the opted-in relationship read rejects a name that continues into the next point', async () => {
  const fields = [
    'relationship_type',
    'individual_points',
    'point_groups',
    'point_clouds',
    'objects',
  ];
  const swallowed = field(2, point('B'));
  const bytes = [
    ...field(
      1,
      field(1, text('Plane')),
      field(2, overrunningPoint(swallowed.length)),
      swallowed,
    ),
    ...execution(...fields.map(row), stateAndCode(2)),
  ];
  await loopback.withClient(async (client) => {
    const outcome = await callWith(
      'GetRelationshipAssociatedData',
      (onMpCompletion) =>
        getRelationshipAssociatedDataWithOutputs(
          client,
          { relationshipName, allowPartialResults: true },
          { onMpCompletion },
        ),
      bytes,
    );
    assert.ok(
      outcome.error instanceof BriosaTransportError,
      `${String(outcome.error)} ${JSON.stringify(outcome.result)}`,
    );
    assert.equal(outcome.error.diagnosticCode, 'transport-internal');
    assert.deepEqual(outcome.completions, []);
  });
});

// GetIthPointFromGroupResult: complete_point_name = 1 (PointName),
// point_name_only = 2 (string), vector_in_working = 3 (Vector: x = 1,
// y = 2, z = 3, doubles).
function readIthPoint(client: BriosaClient) {
  return (onMpCompletion: (completion: MpCompletion) => void) =>
    getIthPointFromGroup(
      client,
      {
        groupName: {
          collectionName: 'C',
          objectName: 'G',
          objectType: ObjectType.pointGroup,
        },
      },
      { onMpCompletion },
    );
}

interface IthPoint {
  readonly name: unknown;
  readonly only: string;
  readonly vector: unknown;
}
const ithPoints: readonly (readonly [string, number[], IthPoint])[] = [
  [
    'in one message',
    [
      ...field(1, point('P')),
      ...field(2, text('P')),
      ...field(3, double(1, 1), double(2, 2), double(3, 3)),
    ],
    { name: pointName('P'), only: 'P', vector: { x: 1, y: 2, z: 3 } },
  ],
  [
    'with the vector and the name split',
    [
      ...field(3, double(1, 1)),
      ...field(1, field(1, text('C')), field(2, text('G'))),
      ...field(2, text('P')),
      ...field(3, double(2, 2)),
      ...field(1, field(3, text('P'))),
      ...field(3, double(3, 3)),
    ],
    { name: pointName('P'), only: 'P', vector: { x: 1, y: 2, z: 3 } },
  ],
  [
    'with an explicit zero and a later string replacing earlier values',
    [
      ...field(1, point('Old')),
      ...field(2, text('Old')),
      ...field(3, double(1, 1), double(2, 2), double(3, 3)),
      ...field(3, double(1, 0), double(3, 0)),
      ...field(2, text('P')),
      ...field(1, field(3, text('P'))),
    ],
    { name: pointName('P'), only: 'P', vector: { x: 0, y: 2, z: 0 } },
  ],
  [
    'with a leading byte order mark in each string',
    [
      ...field(1, point('\uFEFFP', '\uFEFFC', '\uFEFFG')),
      ...field(2, text('\uFEFF')),
      ...field(3, double(1, 1), double(2, 2), double(3, 3)),
    ],
    {
      name: {
        collectionName: '\uFEFFC',
        groupName: '\uFEFFG',
        targetName: '\uFEFFP',
      },
      only: '\uFEFF',
      vector: { x: 1, y: 2, z: 3 },
    },
  ],
];
for (const code of [2, 4] as const) {
  for (const [shape, output, { name, only, vector }] of ithPoints) {
    void test(`a point from a group with MP ${code} ${shape}`, async () => {
      await loopback.withClient(async (client) => {
        const outcome = await callWith(
          'GetIthPointFromGroup',
          readIthPoint(client),
          [...output, ...execution(stateAndCode(code))],
        );
        assert.equal(outcome.error, undefined, String(outcome.error));
        assert.deepEqual(outcome.result, {
          completePointName: name,
          pointNameOnly: only,
          vectorInWorking: vector,
        });
        assert.equal(outcome.completions.length, 1);
        assert.equal(outcome.completions[0]?.mpResultCode, code);
      });
    });
  }
}

void test('a vector coordinate that continues into the next part is rejected', async () => {
  const coordinate = double(1, 1);
  await loopback.withClient(async (client) => {
    const outcome = await callWith(
      'GetIthPointFromGroup',
      readIthPoint(client),
      [
        ...field(1, point('P')),
        ...field(2, text('P')),
        ...field(3, coordinate.slice(0, 5)),
        ...field(3, coordinate.slice(5), double(2, 2), double(3, 3)),
        ...execution(stateAndCode(2)),
      ],
    );
    assert.ok(
      outcome.error instanceof BriosaTransportError,
      `${String(outcome.error)} ${JSON.stringify(outcome.result)}`,
    );
    assert.equal(outcome.error.diagnosticCode, 'transport-internal');
    assert.deepEqual(outcome.completions, []);
  });
});

// DoRelationshipFitResult: transform_in_reference = 1 (Transform),
// transform_in_working = 2 and transform_in_world = 3 (WorldTransform),
// fit_objective_value = 4 (double). Transform: values = 1, packed doubles.
// WorldTransform: transform = 1 (Transform), scale_factor = 2 (double).
const values = Array.from({ length: 16 }, (_, index) => (index % 4) + 1);
const packed = (items: readonly number[]): number[] =>
  field(1, items.flatMap(float64));
void test('a relationship fit merges nested transforms split at two levels, with MP 2 and 4', async () => {
  for (const code of [2, 4] as const) {
    const bytes = [
      ...field(1, packed(values.slice(0, 7))),
      ...field(2, field(1, packed(values.slice(0, 8))), double(2, 5)),
      ...field(3, field(1, packed(values)), double(2, 3)),
      ...double(4, 7),
      ...execution(stateAndCode(code)),
      ...field(1, packed(values.slice(7))),
      ...field(2, field(1, packed(values.slice(8)))),
      ...field(3, double(2, 0)),
      ...double(4, 0),
    ];
    await loopback.withClient(async (client) => {
      const outcome = await callWith(
        'DoRelationshipFit',
        (onMpCompletion) =>
          doRelationshipFit(
            client,
            {
              collectionContainingRelationships: 'C',
              objectsToMove: [],
              instrumentsToMove: [],
              motionToAllow: {},
            },
            { onMpCompletion },
          ),
        bytes,
      );
      assert.equal(outcome.error, undefined, String(outcome.error));
      assert.deepEqual(outcome.result, {
        transformInReference: { values },
        transformInWorking: { transform: { values }, scaleFactor: 5 },
        transformInWorld: { transform: { values }, scaleFactor: 0 },
        fitObjectiveValue: 0,
      });
      assert.equal(outcome.completions.length, 1);
      assert.equal(outcome.completions[0]?.mpResultCode, code);
    });
  }
});

void test('the working directory keeps a leading byte order mark', async () => {
  await loopback.withClient(async (client) => {
    const outcome = await callWith(
      'GetWorkingDirectory',
      (onMpCompletion) => getWorkingDirectory(client, { onMpCompletion }),
      [
        ...field(1, text('\uFEFFC:\\Working')),
        ...execution(row('directory'), stateAndCode(2)),
      ],
    );
    assert.equal(outcome.result, '\uFEFFC:\\Working');
    assert.deepEqual(outcome.completions, [
      { state: 'succeeded', mpResultCode: 2 },
    ]);
  });
});

// Only six bytes belong to the double. The two following bytes form
// another field and must never complete the value as 4.
const shortDouble = [...field(1, float64(0).slice(0, 6)), 0x10, 0x40];

void test('a field numbered zero cannot hide a partial double', async () => {
  await loopback.withClient(async (client) => {
    const bad = await callWith(
      'GetNamedDoubleListVariable',
      (onMpCompletion) =>
        getNamedDoubleListVariable(client, { name: 'L' }, { onMpCompletion }),
      [
        0x02,
        0,
        ...packed([1]),
        ...shortDouble,
        ...execution(row('double_list_variable'), stateAndCode(2)),
      ],
    );
    assert.ok(bad.error instanceof BriosaTransportError, 'truncated list');
    assert.equal(bad.error.diagnosticCode, 'transport-internal');
    assert.deepEqual(bad.completions, []);
  });
});

for (const code of [2, 4] as const) {
  void test(`packed doubles stay inside their field with MP ${code}`, async () => {
    await loopback.withClient(async (client) => {
      const read = (onMpCompletion: (completion: MpCompletion) => void) =>
        getNamedDoubleListVariable(client, { name: 'L' }, { onMpCompletion });
      const end = execution(row('double_list_variable'), stateAndCode(code));
      for (const [wire, expected] of [
        [packed([]), []],
        [
          [...packed([1]), ...double(1, 0), ...packed([1, 2])],
          [1, 0, 1, 2],
        ],
      ] as const) {
        const ok = await callWith('GetNamedDoubleListVariable', read, [
          ...wire,
          ...end,
        ]);
        assert.deepEqual(ok.result, expected);
        assert.equal(ok.completions.length, 1);
        assert.equal(ok.completions[0]?.mpResultCode, code);
      }
      const bad = await callWith('GetNamedDoubleListVariable', read, [
        ...packed([1]),
        ...shortDouble,
        ...end,
      ]);
      assert.ok(bad.error instanceof BriosaTransportError, 'truncated list');
      assert.equal(bad.error.diagnosticCode, 'transport-internal');
      assert.deepEqual(bad.completions, []);
    });
  });
}

void test('split transforms cannot borrow bytes for a partial double', async () => {
  await loopback.withClient(async (client) => {
    const bad = await callWith(
      'DoRelationshipFit',
      (onMpCompletion) =>
        doRelationshipFit(
          client,
          {
            collectionContainingRelationships: 'C',
            objectsToMove: [],
            instrumentsToMove: [],
            motionToAllow: {},
          },
          { onMpCompletion },
        ),
      [
        ...field(1, packed(values.slice(0, 15))),
        ...field(1, shortDouble),
        ...field(2, field(1, packed(values)), double(2, 1)),
        ...field(3, field(1, packed(values)), double(2, 1)),
        ...double(4, 7),
        ...execution(stateAndCode(2)),
      ],
    );
    assert.ok(bad.error instanceof BriosaTransportError, 'truncated transform');
    assert.equal(bad.error.diagnosticCode, 'transport-internal');
    assert.deepEqual(bad.completions, []);
  });
});

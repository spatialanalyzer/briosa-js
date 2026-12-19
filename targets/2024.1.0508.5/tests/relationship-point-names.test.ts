// A leading U+FEFF belongs to a point name. The strict relationship read
// returns it unchanged through the public client and its real gRPC
// transport. The reply bytes are written by hand, without any protobuf code.

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import {
  getRelationshipAssociatedData,
  type MpCompletion,
} from '../src/index.js';
import { Loopback, topLevelFields } from './support/loopback.js';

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
/** A string in UTF-8, exactly as written, including any U+FEFF. */
const text = (value: string): number[] => [...Buffer.from(value)];

const targetName = '\uFEFFP1';
const outputs = [
  'relationship_type',
  'individual_points',
  'point_groups',
  'point_clouds',
  'objects',
];
// GetRelationshipAssociatedDataResult: associated_data = 1, execution = 1000.
// RelationshipAssociatedData: relationship_type = 1, individual_points = 2.
// PointName: collection_name = 1, group_name = 2, target_name = 3.
// MpExecutionDetails: state = 1 (1 is succeeded), mp_result_code = 2,
// output_retrievals = 3. OutputRetrievalDetails: field_name = 1, state = 2
// (1 is retrieved).
const reply = Buffer.from([
  ...field(
    1,
    field(1, text('Plane')),
    field(
      2,
      field(1, text('C')),
      field(2, text('G')),
      field(3, text(targetName)),
    ),
  ),
  ...field(
    1000,
    [0x08, 1, 0x10, 2],
    ...outputs.map((name) => field(3, field(1, text(name)), [0x10, 1])),
  ),
]);

const loopback = new Loopback((_call, answer) => answer(null, reply));
const { calls } = loopback;
before(() =>
  loopback.start(['RelationshipOperations/GetRelationshipAssociatedData']),
);
after(() => loopback.stop());

void test('the strict relationship read keeps a leading U+FEFF in a point name', async () => {
  // The name starts with EF BB BF on the wire.
  assert.deepEqual(text(targetName).slice(0, 3), [0xef, 0xbb, 0xbf]);
  const completions: MpCompletion[] = [];
  await loopback.withClient(async (client) => {
    const data = await getRelationshipAssociatedData(
      client,
      {
        relationshipName: {
          collectionName: 'C',
          itemName: 'R',
          itemType: 'relationship',
        },
      },
      { onMpCompletion: (completion) => completions.push(completion) },
    );
    assert.equal(data.relationshipType, 'Plane');
    assert.deepEqual(data.individualPoints, [
      { collectionName: 'C', groupName: 'G', targetName },
    ]);
    assert.equal(data.individualPoints[0]?.targetName.codePointAt(0), 0xfeff);
    assert.deepEqual(
      [data.pointGroups, data.pointClouds, data.objects],
      [[], [], []],
    );
  });
  assert.deepEqual(completions, [{ state: 'succeeded', mpResultCode: 2 }]);
  // One request, which carries the relationship and no opt-in.
  assert.equal(calls.length, 1);
  const [call] = calls;
  assert.ok(call !== undefined, 'no request arrived');
  assert.equal(call.rpc, 'GetRelationshipAssociatedData');
  assert.deepEqual([...topLevelFields(call.request).keys()], [1]);
});

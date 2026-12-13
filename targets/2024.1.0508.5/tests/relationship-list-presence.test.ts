import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  setRelationshipAssociatedData,
  type SetRelationshipAssociatedDataInput,
} from '../src/index.js';
import type { SetRelationshipAssociatedDataRequest } from '../src/generated/protocol/briosa/relationship_operations.js';
import { startedClient } from './support/fakes.js';

const relationshipName = {
  collectionName: 'C',
  itemName: 'R',
  itemType: 'relationship',
} as const;
const point = { collectionName: 'C', groupName: 'G', targetName: 'P' };
const group = {
  collectionName: 'C',
  objectName: 'G',
  objectType: 'pointGroup',
} as const;
const cloudName = {
  collectionName: 'C',
  objectName: 'Cloud',
  objectType: 'cloud',
} as const;
const plane = {
  collectionName: 'C',
  objectName: 'Plane',
  objectType: 'plane',
} as const;
const lists = [
  'individualPoints',
  'pointGroups',
  'pointClouds',
  'objects',
] as const;

void test('each category can be sent on its own without filling other lists', async () => {
  const { client, transport } = await startedClient();
  try {
    for (const input of [
      { individualPoints: [point].values() },
      { pointGroups: [group].values() },
      { pointClouds: [cloudName].values() },
      { objects: [plane].values() },
    ]) {
      await setRelationshipAssociatedData(client, {
        relationshipName,
        ...input,
      });
      const sent =
        transport.lastWireRequest<SetRelationshipAssociatedDataRequest>();
      assert.deepEqual(
        lists.filter((k) => sent[k] !== undefined),
        Object.keys(input),
      );
      for (const key of lists)
        if (key in input) assert.equal(sent[key]?.values?.length, 1);
      assert.equal(sent.relationshipName?.itemName, 'R');
      assert.equal(sent.ignoreEmptyArguments, true);
    }
    assert.equal(transport.operations.length, 4);
  } finally {
    await client.stop();
  }
});

void test('missing, undefined, empty and null relationship lists are different inputs', async () => {
  const { client, transport } = await startedClient();
  try {
    const read = () =>
      transport.lastWireRequest<SetRelationshipAssociatedDataRequest>();
    await setRelationshipAssociatedData(client, { relationshipName });
    const omitted = read();
    for (const key of lists) assert.equal(omitted[key], undefined);
    await setRelationshipAssociatedData(client, {
      relationshipName,
      individualPoints: undefined,
      pointGroups: undefined,
      pointClouds: undefined,
      objects: undefined,
    });
    assert.deepEqual(read(), omitted);
    await setRelationshipAssociatedData(client, {
      relationshipName,
      individualPoints: [],
      pointGroups: [],
      pointClouds: [],
      objects: [],
    });
    const empty = read();
    for (const key of lists) {
      assert.ok(empty[key]);
      assert.deepEqual(empty[key].values ?? [], []);
      await assert.rejects(
        setRelationshipAssociatedData(client, {
          relationshipName,
          [key]: null,
        }),
        { name: 'TypeError', message: `${key} cannot be null.` },
      );
    }
    assert.equal(transport.operations.length, 3);
  } finally {
    await client.stop();
  }
});

void test('existing typed calls retain their lists, false flag and completion observer', async () => {
  const { client, transport } = await startedClient();
  try {
    const input: SetRelationshipAssociatedDataInput = {
      relationshipName,
      individualPoints: [point],
      pointGroups: [group],
      pointClouds: [cloudName],
      objects: [plane],
      ignoreEmptyArguments: false,
    };
    let completions = 0;
    await setRelationshipAssociatedData(client, input, {
      onMpCompletion: () => {
        completions++;
      },
    });
    const sent =
      transport.lastWireRequest<SetRelationshipAssociatedDataRequest>();
    assert.equal(sent.individualPoints?.values?.[0]?.targetName, 'P');
    assert.equal(sent.pointGroups?.values?.[0]?.objectName, 'G');
    assert.equal(sent.pointClouds?.values?.[0]?.objectName, 'Cloud');
    assert.equal(sent.objects?.values?.[0]?.objectName, 'Plane');
    assert.equal(sent.ignoreEmptyArguments, false);
    assert.equal(completions, 1);
  } finally {
    await client.stop();
  }
});

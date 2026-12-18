// The client finds the message fields of each generated MP result from the
// generated functions alone, so that it can merge split singular messages
// and check each part and list element before the generated decoder runs.

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

import { GetIthPointFromGroupResult } from '../src/generated/protocol/briosa/analysis_operations.js';
import { GetWorkingDirectoryResult } from '../src/generated/protocol/briosa/file_operations.js';
import {
  DoRelationshipFitResult,
  GetPointsToPointsRelationshipAssociatedDataResult,
} from '../src/generated/protocol/briosa/relationship_operations.js';
import { messageShape, type MessageCodec } from '../src/mergeMessageFields.js';

const leaf = { repeated: false, fields: {} };
const list = { repeated: true, fields: {} };
// MpExecutionDetails: output_retrievals = 3, a list of messages.
const execution = { repeated: false, fields: { 3: list } };

void test('a points-to-points result has two lists of points', () => {
  assert.deepEqual(
    messageShape(GetPointsToPointsRelationshipAssociatedDataResult),
    { 1: { repeated: false, fields: { 1: list, 2: list } }, 1000: execution },
  );
});

void test('a point from a group has a point name and a vector', () => {
  assert.deepEqual(messageShape(GetIthPointFromGroupResult), {
    1: leaf,
    3: leaf,
    1000: execution,
  });
});

void test('a relationship fit has transforms nested two levels deep', () => {
  const transform = {
    repeated: false,
    fields: { packedDoubles: new Set([1]) },
  };
  const worldTransform = { repeated: false, fields: { 1: transform } };
  assert.deepEqual(messageShape(DoRelationshipFitResult), {
    1: transform,
    2: worldTransform,
    3: worldTransform,
    1000: execution,
  });
});

void test('a string result has only its execution message', () => {
  assert.deepEqual(messageShape(GetWorkingDirectoryResult), {
    1000: execution,
  });
});

void test('every generated MP result has a shape with its execution message', async () => {
  const directory = new URL(
    '../src/generated/protocol/briosa/',
    import.meta.url,
  );
  let declared = 0;
  let found = 0;
  for (const file of readdirSync(directory)) {
    const url = new URL(file, directory);
    declared +=
      readFileSync(url, 'utf8').split(
        '\n  execution?: MpExecutionDetails | undefined;\n',
      ).length - 1;
    const exports = (await import(url.href)) as Record<string, unknown>;
    for (const value of Object.values(exports)) {
      if (
        typeof value !== 'object' ||
        value === null ||
        !('fromPartial' in value)
      )
        continue;
      // A recursive message would exceed the nesting limit and throw here.
      const shape = messageShape(value as MessageCodec<unknown>);
      if (shape[1000] === undefined) continue;
      found += 1;
      assert.deepEqual(shape[1000], execution);
    }
  }
  assert.ok(declared > 0, 'generated MP results');
  assert.equal(found, declared);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  askForPointName,
  BriosaProtocolError,
  cloudDisplayControl,
  Font,
} from '../src/index.js';
import {
  mapOperationResponse,
  operationScalarSchemas,
} from '../src/operationProtocol.js';
import { startedClient, succeeded } from './support/fakes.js';

void test('integer MP inputs reject out-of-range and invalid values before dispatch', async () => {
  const { client, transport } = await startedClient();
  const initialValue = {
    collectionName: 'Inspection',
    groupName: 'Group',
    targetName: 'Point',
  };
  const ask = (size: number) =>
    askForPointName(client, {
      initialValue,
      font: { ...Font.default, size },
    });
  try {
    for (const thin of [2 ** 31, -(2 ** 31) - 1]) {
      await assert.rejects(cloudDisplayControl(client, { thin }), RangeError);
    }
    for (const size of [2 ** 32, -1])
      await assert.rejects(ask(size), RangeError);
    assert.equal(transport.operations.length, 0);
    for (const thin of [-(2 ** 31), 2 ** 31 - 1]) {
      await cloudDisplayControl(client, { thin });
      assert.equal(
        (transport.operations.at(-1)!.request as { thin: number }).thin,
        thin,
      );
    }
    transport.respond = () => ({
      execution: succeeded(),
      answer: initialValue,
    });
    for (const size of [0, 2 ** 32 - 1]) {
      await ask(size);
      assert.equal(
        (transport.operations.at(-1)!.request as { font: { size: number } })
          .font.size,
        size,
      );
    }
    assert.equal(transport.operations.length, 4);
  } finally {
    await client.stop();
  }
});

void test('wrong scalar type, fractional and non-finite numbers are caller errors', async () => {
  const { client, transport } = await startedClient();
  try {
    for (const thin of [
      1.25,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      '1' as never,
    ]) {
      await assert.rejects(cloudDisplayControl(client, { thin }), TypeError);
    }
    assert.equal(transport.operations.length, 0);
  } finally {
    await client.stop();
  }
});

void test('malformed scalar outputs still identify a protocol error', () => {
  assert.throws(
    () =>
      mapOperationResponse({ value: '1' }, [
        ['value', operationScalarSchemas.integer],
      ]),
    BriosaProtocolError,
  );
});

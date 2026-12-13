import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { createBriosaClient } from '../src/index.js';
import { GrpcClientTransport } from '../src/transport.js';

void test('command timeouts fit an eight-digit gRPC timeout in hours', () => {
  const maximum = 99_999_999 * 3_600_000;
  for (const commandTimeoutMs of [
    maximum + 1,
    3.6e14,
    3.6e14 + 60_000,
    Number.MAX_SAFE_INTEGER,
  ]) {
    assert.throws(() => createBriosaClient({ commandTimeoutMs }), RangeError);
  }
  for (const commandTimeoutMs of [null, 0.5, 3.5e14, maximum]) {
    assert.doesNotThrow(() => createBriosaClient({ commandTimeoutMs }));
  }
  assert.doesNotThrow(() => createBriosaClient());
});

void test('an unrepresentable absolute deadline is rejected before submission', async (t) => {
  const transport = new GrpcClientTransport('127.0.0.1:0');
  try {
    t.mock.method(Date, 'now', () => 8_640_000_000_000_000);
    await assert.rejects(transport.getWorkingDirectory(1), RangeError);
  } finally {
    transport.close();
  }
});

void test('out-of-range gRPC deadlines reject in the caller without terminating Node', () => {
  const child = spawnSync(
    process.execPath,
    [
      '--unhandled-rejections=throw',
      '--import',
      'tsx',
      fileURLToPath(new URL('./support/command-timeout.ts', import.meta.url)),
    ],
    { encoding: 'utf8', timeout: 20_000 },
  );
  assert.ifError(child.error);
  assert.equal(child.status, 0, child.stderr);
  assert.match(child.stdout, /caught and closed/);
});

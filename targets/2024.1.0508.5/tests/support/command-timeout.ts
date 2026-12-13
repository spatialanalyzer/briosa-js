import assert from 'node:assert/strict';

import { Server, ServerCredentials, status } from '@grpc/grpc-js';

import { GrpcClientTransport } from '../../src/transport.js';

// An unimplemented method still makes a real round trip, including formatting
// the gRPC timeout. An unhandled formatter rejection would terminate this child.
const server = new Server();
const port = await new Promise<number>((resolve, reject) => {
  server.bindAsync(
    '127.0.0.1:0',
    ServerCredentials.createInsecure(),
    (error, bound) => (error === null ? resolve(bound) : reject(error)),
  );
});
const transport = new GrpcClientTransport(`127.0.0.1:${String(port)}`);
try {
  for (const timeout of [null, 3.5e14]) {
    await assert.rejects(transport.getWorkingDirectory(timeout), {
      code: status.UNIMPLEMENTED,
    });
  }
  // The client builds an absolute deadline. gRPC reads the clock again later,
  // after it could have been corrected backwards.
  const now = Date.now;
  const withClockCorrection = (timeout: number) => {
    Date.now = () => now() + 2 * 3_600_000;
    try {
      return transport.getWorkingDirectory(timeout);
    } finally {
      Date.now = now;
    }
  };
  await assert.rejects(withClockCorrection(3.5e14), {
    code: status.UNIMPLEMENTED,
  });
  await assert.rejects(withClockCorrection(99_999_999 * 3_600_000), RangeError);
  // Exercise the submit-time guard even if caller-owned options have changed
  // since the client validated them at construction.
  for (const timeout of [3.6e14 + 60_000, Number.MAX_SAFE_INTEGER]) {
    await assert.rejects(transport.getWorkingDirectory(timeout), RangeError);
  }
} finally {
  transport.close();
  server.forceShutdown();
}
process.stdout.write('caught and closed\n');

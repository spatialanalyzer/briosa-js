import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { BriosaClientImplementation } from '../src/client.js';
import { BriosaStartupError, createBriosaClient } from '../src/index.js';
import { ChildProcessServer } from '../src/serverLauncher.js';
import { briosaProtocolIdentity } from '../src/generated/protocolIdentity.js';

const controlOnly = {
  startSpatialAnalyzerSdk: false,
  launchSpatialAnalyzer: false,
  connectToSpatialAnalyzer: false,
};

function startupDiagnostic(code: string): (error: unknown) => boolean {
  return (error: unknown) => {
    assert.ok(error instanceof BriosaStartupError);
    assert.equal(error.diagnosticCode, code);
    return true;
  };
}

for (const [exit, diagnostic] of [
  [2, 'server-configuration-invalid'],
  [3, 'server-endpoint-bind-failed'],
  [0, 'server-process-exited'],
  [17, 'server-process-exited'],
] as const) {
  void test(`exit ${String(exit)} interrupts discovery on an occupied endpoint`, async () => {
    const child = spawn(
      process.execPath,
      [
        '-e',
        "process.stdin.once('data', () => process.exit(Number(process.argv[1])))",
        String(exit),
      ],
      { windowsHide: true },
    );
    const sockets = new Set<Socket>();
    const listener = createServer((socket) => {
      sockets.add(socket);
      socket.on('error', () => socket.destroy());
      // The competing listener never answers. Exit only after discovery is in flight.
      if (sockets.size === 1) child.stdin.end('exit');
    });
    try {
      listener.listen(0, '127.0.0.1');
      await once(listener, 'listening');
      const address = listener.address();
      assert.ok(address && typeof address !== 'string');
      const server = new ChildProcessServer(
        '127.0.0.1:' + String(address.port),
        child,
        {
          installationId: 'controlled',
          executablePath: process.execPath,
          version: briosaProtocolIdentity.briosaVersion,
          sourceRevision: briosaProtocolIdentity.sourceRevision,
          spatialAnalyzerTarget: briosaProtocolIdentity.spatialAnalyzerTarget,
          runtimeIdentifier: 'win-x64',
          contractMajor: 4,
          contractRevision: 1,
          manifestSha256: 'a'.repeat(64),
          scope: 'portable',
        },
      );
      const client = new BriosaClientImplementation(
        {},
        { launch: () => Promise.resolve(server) },
      );
      try {
        await assert.rejects(
          client.start({ ...controlOnly, startupTimeoutMs: 5000 }),
          startupDiagnostic(diagnostic),
        );
        assert.ok(sockets.size > 0);
        assert.equal(child.exitCode, exit);
      } finally {
        await client.stop();
      }
    } finally {
      listener.close();
      for (const socket of sockets) socket.destroy();
      if (child.exitCode === null && child.signalCode === null) {
        child.kill();
        await once(child, 'exit');
      }
    }
  });
}

// Opt in with the released server executable for this target. No SDK or application is started.
const executablePath = process.env.BRIOSA_TEST_SERVER_EXECUTABLE;
for (const total of [200, 1000]) {
  void test(
    `a single log file override respects the inherited ${String(total)} MiB total`,
    { skip: !executablePath },
    async () => {
      assert.ok(executablePath);
      const previous = process.env;
      const client = createBriosaClient();
      try {
        process.env = {
          ...previous,
          Briosa__Desktop__Mode: 'Disabled',
          Briosa__Telemetry__Enabled: 'false',
        };
        if (total === 200)
          delete process.env.Briosa__Logging__File__MaxTotalSizeMiB;
        else process.env.Briosa__Logging__File__MaxTotalSizeMiB = String(total);
        const start = client.start({
          ...controlOnly,
          serverSelection: {
            executablePath,
            allowPrerelease: true,
            spatialAnalyzerExecutablePath: join(
              tmpdir(),
              'absent',
              'Spatial Analyzer64.exe',
            ),
          },
          logging: {
            maxFileSizeMiB: 500,
            fileEnabled: false,
            consoleEnabled: false,
          },
        });
        if (total === 200)
          await assert.rejects(
            start,
            startupDiagnostic('server-configuration-invalid'),
          );
        else await start;
      } finally {
        process.env = previous;
        await client.stop();
      }
    },
  );
}

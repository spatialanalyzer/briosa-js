import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

/* eslint-disable @typescript-eslint/require-await -- Async test doubles implement the launcher contract. */

import { BriosaClientImplementation } from '../src/client.js';
import {
  BriosaCompatibilityError,
  validateBriosaCompatibility,
  validateInstallation,
} from '../src/compatibility.js';
import { briosaProtocolIdentity } from '../src/generated/protocolIdentity.js';
import type { BriosaInstallation } from '../src/installationModels.js';
import {
  compatible,
  minimumCompatibilityRevision,
  selectInstallation,
} from '../src/installationPolicy.js';
import type { OwnedServer, ServerLauncher } from '../src/serverLauncher.js';
import {
  ScriptedTransport,
  defaultCapabilities,
  serverInfo,
} from './support/fakes.js';

function installation(
  version: string,
  revision: number,
  sourceRevision: string = briosaProtocolIdentity.sourceRevision,
  major = 4,
): BriosaInstallation {
  return {
    installationId: `briosa-${version}`,
    executablePath: `C:/Briosa/${version}/Briosa.Server.exe`,
    version,
    sourceRevision,
    spatialAnalyzerTarget: briosaProtocolIdentity.spatialAnalyzerTarget,
    runtimeIdentifier: 'win-x64',
    contractMajor: major,
    contractRevision: revision,
    manifestSha256: 'b'.repeat(64),
    scope: 'machine',
  };
}

void test('compatibility 4.0 starts a new revision sequence', () => {
  assert.equal(briosaProtocolIdentity.compatibilityMajor, 4);
  assert.equal(briosaProtocolIdentity.compatibilityRevision, 0);
  assert.equal(minimumCompatibilityRevision, 0);
  assert.equal(compatible(3, 3, '0.13.1', 'source'), false);
  assert.equal(compatible(4, 0, '0.14.0', 'source'), true);
  assert.equal(compatible(4, 1, '0.14.1', 'source'), true);
  assert.equal(compatible(5, 0, '1.0.0', 'source'), false);
});

void test('the README selector pins only the intended stable server', () => {
  const sample = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  const pin = /^const selection = \{ version: '([^']+)' \};/m.exec(sample)?.[1];
  assert.equal(pin, '0.14.0');
  const oldServers = [
    installation('0.13.0', 3, '68c989637d67d1380ccfd9dfb9f2f20db96216d6', 3),
    installation('0.13.1', 3, '26f80ca4dee0f377ad52ff68c27f2a089bf878c2', 3),
  ];
  const first = installation('0.14.0', 0);
  const next = installation('0.14.1', 1);
  const choices = [...oldServers, first, next];
  assert.equal(selectInstallation(choices, {}).selected, next);
  assert.equal(selectInstallation(choices, { version: pin }).selected, first);
  for (const previous of oldServers) {
    assert.equal(
      selectInstallation(choices, { version: previous.version }).diagnosticCode,
      'server-installation-incompatible',
    );
  }
  assert.equal(
    selectInstallation(oldServers, { version: pin }).diagnosticCode,
    'server-installation-incompatible',
  );
});

void test('prereleases require explicit opt-in even with only older releases installed', () => {
  const candidate = installation(briosaProtocolIdentity.briosaVersion, 0);
  const choices = [
    installation('0.10.0', 0, 'a'.repeat(40), 3),
    installation('0.10.1', 1, 'b'.repeat(40), 3),
    candidate,
  ];
  assert.equal(
    selectInstallation(choices, {}).diagnosticCode,
    'server-installation-incompatible',
  );
  assert.equal(
    selectInstallation(choices, { allowPrerelease: true }).selected,
    candidate,
  );
});

void test('live discovery accepts 4.0 and 4.1 and refuses earlier majors', () => {
  for (const revision of [0, 1]) {
    assert.doesNotThrow(() =>
      validateBriosaCompatibility(
        { ...serverInfo(false), compatibility: { major: 4, revision } },
        defaultCapabilities(),
      ),
    );
  }
  for (const compatibility of [
    { major: 2, revision: 1 },
    { major: 3, revision: 3 },
  ]) {
    assert.throws(
      () =>
        validateBriosaCompatibility(
          { ...serverInfo(false), compatibility },
          defaultCapabilities(),
        ),
      (error: unknown) =>
        error instanceof BriosaCompatibilityError &&
        error.diagnosticCode === 'server-contract-incompatible',
    );
  }
});

void test('live coordinates must still match the selected installation', () => {
  const live = (revision: number) => ({
    ...serverInfo(false),
    compatibility: { major: 4, revision },
  });
  const selected = (revision: number) =>
    installation(briosaProtocolIdentity.briosaVersion, revision);
  assert.doesNotThrow(() => validateInstallation(live(0), selected(0)));
  assert.doesNotThrow(() => validateInstallation(live(1), selected(1)));
  for (const [server, manifest] of [
    [1, 0],
    [0, 1],
  ] as const) {
    assert.throws(
      () => validateInstallation(live(server), selected(manifest)),
      (error: unknown) =>
        error instanceof BriosaCompatibilityError &&
        error.diagnosticCode === 'server-installation-identity-mismatch',
    );
  }
});

class InstalledLauncher implements ServerLauncher {
  constructor(readonly installation: BriosaInstallation) {}
  async launch(): Promise<OwnedServer> {
    return {
      installation: this.installation,
      target: '127.0.0.1:49152',
      hasExited: false,
      close: async () => undefined,
    };
  }
}

for (const revision of [0, 1]) {
  void test(`start() succeeds against a selected server declaring 4.${revision}`, async () => {
    const transport = new ScriptedTransport();
    transport.serverInfoFields = { compatibility: { major: 4, revision } };
    const client = new BriosaClientImplementation(
      {},
      new InstalledLauncher(
        installation(briosaProtocolIdentity.briosaVersion, revision),
      ),
      () => transport,
    );
    try {
      await client.start();
      assert.equal((await client.getServerSnapshot()).readyForMp, true);
    } finally {
      await client.stop();
    }
  });
}

void test('start() rejects a live server whose revision differs from its installation', async () => {
  const transport = new ScriptedTransport();
  transport.serverInfoFields = { compatibility: { major: 4, revision: 1 } };
  const client = new BriosaClientImplementation(
    {},
    new InstalledLauncher(
      installation(briosaProtocolIdentity.briosaVersion, 0),
    ),
    () => transport,
  );
  await assert.rejects(
    client.start(),
    (error: unknown) =>
      error instanceof BriosaCompatibilityError &&
      error.diagnosticCode === 'server-installation-identity-mismatch',
  );
  await client.stop();
});

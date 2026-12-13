import assert from 'node:assert/strict';
import { ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { channel } from 'node:diagnostics_channel';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { BriosaStartupError, resolveInstallation } from '../src/index.js';
import {
  validateBriosaCompatibility,
  validateInstallation,
} from '../src/compatibility.js';
import {
  GetServerInfoResponse,
  ListCapabilitiesResponse,
  TargetIsolationMode,
} from '../src/generated/protocol/briosa/discovery.js';
import { briosaProtocolIdentity as identity } from '../src/generated/protocolIdentity.js';
import {
  installationId,
  parseMetadata,
  readInstallation,
} from '../src/installationMetadata.js';
import {
  normalizeSelection,
  type BriosaInstallation,
  type BriosaServerSelection,
  type InstallationScope,
} from '../src/installationModels.js';
import { legacySource, selectInstallation } from '../src/installationPolicy.js';
import { LocalServerLauncher } from '../src/serverLauncher.js';
import {
  discoverWithPlatform as discoverInstallations,
  type DiscoveryPlatform,
} from '../src/serverDiscovery.js';
import {
  readWindowsRegistrations,
  runWindowsAdapter,
} from '../src/windowsDiscovery.js';

interface SelectionCase {
  name: string;
  target: string;
  requiredMajor: number;
  minimumRevision: number;
  selectedId: string | null;
  error?: string;
  options: BriosaServerSelection;
  candidates: {
    id: string;
    path: string;
    version: string;
    sourceRevision: string;
    target: string;
    rid: string;
    major: number;
    revision: number;
    manifestSha256: string;
    scope: InstallationScope;
  }[];
}
const vectors = JSON.parse(
  readFileSync(
    new URL('./fixtures/selection-cases.json', import.meta.url),
    'utf8',
  ),
) as { cases: SelectionCase[] };
for (const c of vectors.cases)
  void test('shared selection: ' + c.name, () => {
    const candidates = c.candidates.map((v) => ({
      installationId: v.id,
      executablePath: v.path,
      version: v.version,
      sourceRevision: v.sourceRevision,
      spatialAnalyzerTarget: v.target,
      runtimeIdentifier: v.rid,
      contractMajor: v.major,
      contractRevision: v.revision,
      manifestSha256: v.manifestSha256,
      scope: v.scope,
    }));
    const result = selectInstallation(
      candidates,
      c.options,
      c.target,
      c.requiredMajor,
      c.minimumRevision,
    );
    assert.equal(result.selected?.installationId ?? null, c.selectedId);
    assert.equal(result.diagnosticCode, c.error ?? null);
  });
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'briosa-Å 空間-'));
  const platform: DiscoveryPlatform = {
    platform: 'win32',
    moduleDirectory: join(root, 'client'),
    localAppData: join(root, 'user'),
    commonAppData: join(root, 'machine'),
    environmentOverride: undefined,
    readRegistry: () =>
      Promise.resolve({ elevated: false, registrations: [], diagnostics: [] }),
    isProtected: () => Promise.resolve(false),
  };
  return {
    root,
    platform,
    // On Windows, Node 24.0.0 can leave Unicode paths in place with rmSync.
    cleanup: () => rm(root, { recursive: true, force: true }),
  };
}
function install(
  root: string,
  version = '0.7.0',
  target: string = identity.spatialAnalyzerTarget,
): string {
  const id = 'briosa-' + version + '-sa-' + target + '-win-x64',
    product = join(root, 'Briosa', 'Packages', 'products', id),
    payload = join(product, 'payload');
  mkdirSync(payload, { recursive: true });
  const manifest = JSON.stringify({
    schemaVersion: 3,
    artifactName: id,
    briosaVersion: version,
    sourceRevision: 'a'.repeat(40),
    spatialAnalyzerTarget: target,
    runtimeIdentifier: 'win-x64',
    protocolPackage: 'briosa',
    spatialAnalyzerBundled: false,
    compatibility: { major: 3, revision: 0 },
  });
  writeFileSync(join(payload, 'manifest.json'), manifest);
  for (const name of ['Briosa.Server.exe', 'Briosa.Worker.exe'])
    writeFileSync(join(payload, name), 'inert');
  writeFileSync(
    join(product, 'receipt.json'),
    JSON.stringify({
      schemaVersion: 1,
      package: {
        id,
        component: 'server',
        version,
        spatialAnalyzerTarget: target,
        runtimeIdentifier: 'win-x64',
      },
      files: {
        'manifest.json': createHash('sha256').update(manifest).digest('hex'),
        'Briosa.Server.exe': 'a'.repeat(64),
        'Briosa.Worker.exe': 'a'.repeat(64),
      },
    }),
  );
  return join(payload, 'Briosa.Server.exe');
}
void test(
  'a path pin excluded by scope gives value-free store selection guidance',
  { skip: process.platform !== 'win32' },
  async () => {
    const f = fixture();
    try {
      const executablePath = install(f.platform.commonAppData, '0.13.0');
      const pinned = await resolveInstallation({
        executablePath,
        allowedScopes: ['portable'],
      });
      assert.equal(pinned.scope, 'portable');
      await assert.rejects(
        resolveInstallation({ executablePath, allowedScopes: ['machine'] }),
        (error: unknown) => {
          assert.ok(error instanceof BriosaStartupError);
          assert.equal(
            error.diagnosticCode,
            'server-installation-incompatible',
          );
          assert.match(error.message, /portable/);
          assert.match(error.message, /allowedScopes/);
          assert.match(error.message, /installationId/);
          assert.ok(!error.message.includes(f.root));
          return true;
        },
      );
    } finally {
      await f.cleanup();
    }
  },
);

void test('multiple targets and versions select only the highest compatible build', async () => {
  const f = fixture();
  try {
    install(f.platform.localAppData, '0.7.0');
    const latest = install(f.platform.localAppData, '0.8.0');
    install(f.platform.commonAppData, '9.0.0', 'other-target');
    assert.equal(
      (await discoverInstallations({}, f.platform)).selected?.executablePath,
      latest,
    );
    assert.equal(
      (await discoverInstallations({ version: '0.7.0' }, f.platform)).selected
        ?.version,
      '0.7.0',
    );
  } finally {
    await f.cleanup();
  }
});
void test('explicit invalid choice and opt-in legacy override never fall back', async () => {
  const f = fixture();
  try {
    const valid = install(f.platform.localAppData);
    const platform = {
      ...f.platform,
      environmentOverride: join(f.root, 'absent', 'Briosa.Server.exe'),
    };
    assert.equal(
      (await discoverInstallations({}, platform)).selected?.executablePath,
      valid,
    );
    assert.equal(
      (
        await discoverInstallations(
          { useLegacyEnvironmentOverride: true },
          platform,
        )
      ).diagnosticCode,
      'server-installation-invalid',
    );
    assert.equal(
      (
        await discoverInstallations(
          { executablePath: platform.environmentOverride },
          platform,
        )
      ).selected,
      null,
    );
    assert.throws(
      () => normalizeSelection({ executablePath: valid, installationId: 'id' }),
      TypeError,
    );
  } finally {
    await f.cleanup();
  }
});
const defects: ReadonlyArray<readonly [string, readonly string[], unknown]> = [
  ['receipt.json', ['schemaVersion'], true],
  ['receipt.json', ['package'], null],
  ['receipt.json', ['package', 'id'], 'wrong'],
  ['receipt.json', ['package', 'version'], '99.0.0'],
  ['receipt.json', ['files'], {}],
  ['receipt.json', ['files', 'Briosa.Worker.exe'], 'a'.repeat(64) + '\n'],
  ['manifest.json', ['schemaVersion'], 99],
  ['manifest.json', ['sourceRevision'], 'wrong'],
  ['manifest.json', ['protocolPackage'], 'wrong'],
  ['manifest.json', ['spatialAnalyzerBundled'], true],
  ['manifest.json', ['compatibility', 'major'], 0],
  ['manifest.json', ['compatibility', 'revision'], -1],
];
for (const [name, keys, value] of defects)
  void test('rejects damaged ' + name + ': ' + keys.join('.'), async () => {
    const f = fixture();
    try {
      const exe = install(f.platform.localAppData),
        payload = dirname(exe),
        path = join(name === 'receipt.json' ? dirname(payload) : payload, name);
      const data = JSON.parse(readFileSync(path, 'utf8')) as Record<
        string,
        unknown
      >;
      let parent = data;
      for (const key of keys.slice(0, -1))
        parent = parent[key] as Record<string, unknown>;
      parent[keys.at(-1)!] = value;
      writeFileSync(path, JSON.stringify(data));
      assert.throws(() => readInstallation(exe, 'user'));
    } finally {
      await f.cleanup();
    }
  });
void test('manifest digest and required files are verified', async () => {
  const f = fixture();
  try {
    const exe = install(f.platform.localAppData),
      manifest = join(dirname(exe), 'manifest.json');
    writeFileSync(manifest, readFileSync(manifest, 'utf8') + ' ');
    assert.throws(() => readInstallation(exe, 'user'));
    install(f.platform.localAppData);
    await rm(join(dirname(exe), 'Briosa.Worker.exe'));
    assert.throws(() => readInstallation(exe, 'user'));
    assert.throws(() => parseMetadata('{"schemaVersion":1,"schemaVersion":3}'));
    assert.deepEqual(
      parseMetadata('{"text":"{\\"ok\\":true}","nested":{"x":1}}').nested,
      { x: 1 },
    );
  } finally {
    await f.cleanup();
  }
});
void test('Registry64 hints find custom stores and cannot override receipt identity', async () => {
  const f = fixture();
  try {
    const exe = install(join(f.root, 'custom')),
      product = dirname(dirname(exe)),
      candidate = readInstallation(exe, 'user');
    const hint = {
      schemaVersion: 1,
      installationId: installationId(product),
      productDirectory: product,
      packageId:
        'briosa-0.7.0-sa-' + identity.spatialAnalyzerTarget + '-win-x64',
      serverVersion: '0.7.0',
      spatialAnalyzerTarget: identity.spatialAnalyzerTarget,
      runtimeIdentifier: 'win-x64',
    };
    const readRegistry = () =>
      Promise.resolve({
        elevated: false,
        diagnostics: [],
        registrations: [
          {
            id: candidate.installationId,
            scope: 'user',
            registration: JSON.stringify(hint),
          },
        ],
      });
    assert.equal(
      (await discoverInstallations({}, { ...f.platform, readRegistry }))
        .selected?.executablePath,
      exe,
    );
    hint.serverVersion = '99.0.0';
    assert.equal(
      (await discoverInstallations({}, { ...f.platform, readRegistry }))
        .selected,
      null,
    );
  } finally {
    await f.cleanup();
  }
});
void test('the local launcher passes its startup budget through discovery', async () => {
  const f = fixture();
  const controller = new AbortController();
  const reason = new Error('discovery deadline');
  let received: AbortSignal | undefined;
  const launcher = new LocalServerLauncher({
    ...f.platform,
    async readRegistry(signal) {
      await Promise.resolve();
      received = signal;
      controller.abort(reason);
      throw reason;
    },
  });
  try {
    await assert.rejects(
      launcher.launch(undefined, {}, controller.signal),
      (error) => error === reason,
    );
    assert.equal(received, controller.signal);
  } finally {
    await f.cleanup();
  }
});

void test(
  'the Windows discovery adapter interrupts a pending command',
  { skip: process.platform !== 'win32' },
  async () => {
    const controller = new AbortController();
    const pending = runWindowsAdapter(
      'Start-Sleep -Seconds 2',
      '',
      controller.signal,
    );
    controller.abort();
    await assert.rejects(
      pending,
      (error: unknown) =>
        error instanceof Error &&
        error.cause instanceof Error &&
        error.cause.name === 'AbortError',
    );
  },
);

void test(
  'the Windows discovery adapter stops a running child on budget expiry',
  { skip: process.platform !== 'win32' },
  async () => {
    const f = fixture();
    const marker = join(f.root, 'started');
    const controller = new AbortController();
    // Child creation is reported on the thread doing the spawn. Check the
    // adapter's own PID without a machine-dependent startup time threshold.
    const localChildren: ChildProcess[] = [];
    const created = channel('child_process');
    const onChild = (message: unknown) => {
      if (
        typeof message === 'object' &&
        message !== null &&
        'process' in message &&
        message.process instanceof ChildProcess
      ) {
        localChildren.push(message.process);
      }
    };
    created.subscribe(onChild);
    const result = runWindowsAdapter(
      '[Console]::InputEncoding=[Text.UTF8Encoding]::new($false);' +
        '$marker=[Console]::In.ReadToEnd();' +
        '[IO.File]::WriteAllText($marker + ".tmp", [string]$PID);' +
        '[IO.File]::Move($marker + ".tmp", $marker);' +
        'Start-Sleep -Seconds 15; [IO.File]::WriteAllText($marker, "late")',
      marker,
      controller.signal,
    ).catch((error: unknown) => error);
    try {
      const deadline = Date.now() + 15000;
      while (!existsSync(marker) && Date.now() < deadline) await delay(20);
      assert.ok(existsSync(marker), 'the adapter must reach its running state');
      controller.abort();
      const failure = await result;
      assert.ok(failure instanceof Error && failure.cause instanceof Error);
      assert.equal(failure.cause.name, 'AbortError');
      const pid = Number(readFileSync(marker, 'utf8'));
      assert.ok(Number.isSafeInteger(pid) && pid > 0);
      assert.equal(
        localChildren.some((child) => child.pid === pid),
        false,
        'the caller thread must not spawn the adapter',
      );
      assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' });
    } finally {
      created.unsubscribe(onChild);
      controller.abort();
      await result;
      await f.cleanup();
    }
  },
);

for (const stage of ['registry', 'protection'] as const) {
  void test(`discovery preserves a budget abort during ${stage}`, async () => {
    const f = fixture();
    const controller = new AbortController();
    const reason = new Error('discovery deadline');
    let observed: AbortSignal | undefined;
    let checks = 0;
    try {
      install(f.platform.commonAppData);
      const platform: DiscoveryPlatform = {
        ...f.platform,
        async readRegistry(signal) {
          await Promise.resolve();
          if (stage === 'registry') {
            observed = signal;
            controller.abort(reason);
            throw reason;
          }
          return { elevated: true, registrations: [], diagnostics: [] };
        },
        async isProtected(_path, signal) {
          await Promise.resolve();
          ++checks;
          observed = signal;
          controller.abort(reason);
          throw reason;
        },
      };
      await assert.rejects(
        discoverInstallations({}, platform, controller.signal),
        (error) => error === reason,
      );
      assert.equal(observed, controller.signal);
      assert.equal(checks, stage === 'registry' ? 0 : 1);
    } finally {
      await f.cleanup();
    }
  });
}

void test('elevated automatic discovery excludes user and unprotected machine payloads', async () => {
  const f = fixture();
  try {
    install(f.platform.localAppData);
    const machine = install(f.platform.commonAppData);
    const elevated = {
      ...f.platform,
      readRegistry: () =>
        Promise.resolve({ elevated: true, registrations: [], diagnostics: [] }),
    };
    const excluded = await discoverInstallations({}, elevated);
    assert.equal(excluded.selected, null);
    assert.equal(excluded.diagnosticCode, 'server-installation-unprotected');
    assert.deepEqual(excluded.diagnostics, [
      { path: machine, code: 'server-installation-unprotected' },
    ]);
    assert.equal(
      (
        await discoverInstallations(
          {},
          { ...elevated, isProtected: () => Promise.resolve(true) },
        )
      ).selected?.executablePath,
      machine,
    );
  } finally {
    await f.cleanup();
  }
});
void test('elevated discovery distinguishes an installer, a server exclusion and damage', async () => {
  const f = fixture();
  const platform = {
    ...f.platform,
    readRegistry: () =>
      Promise.resolve({ elevated: true, registrations: [], diagnostics: [] }),
  };
  const code = async () =>
    (await discoverInstallations({}, platform)).diagnosticCode;
  try {
    assert.equal(await code(), 'server-distribution-not-found');
    const product = join(
      platform.commonAppData,
      'Briosa',
      'Packages',
      'products',
      'installer',
    );
    mkdirSync(join(product, 'payload'), { recursive: true });
    writeFileSync(join(product, 'payload', 'Briosa.Installer.exe'), '');
    writeFileSync(
      join(product, 'receipt.json'),
      JSON.stringify({
        schemaVersion: 1,
        package: {
          id: 'installer',
          component: 'installer',
          version: '0.4.1',
          runtimeIdentifier: 'win-x64',
        },
        files: {
          'Briosa.Installer.exe': createHash('sha256').update('').digest('hex'),
        },
      }),
    );
    assert.equal(await code(), 'server-distribution-not-found');
    const first = install(platform.commonAppData);
    assert.equal(await code(), 'server-installation-unprotected');
    const second = install(platform.commonAppData, '0.13.0');
    const mixed = await discoverInstallations(
      {},
      {
        ...platform,
        isProtected: (path: string) => Promise.resolve(path === second),
      },
    );
    assert.equal(mixed.selected?.executablePath, second);
    assert.equal(mixed.diagnosticCode, null);
    writeFileSync(join(dirname(first), 'manifest.json'), '{');
    assert.equal(await code(), 'server-installation-invalid');
    await rm(dirname(dirname(first)), { recursive: true });
    assert.equal(await code(), 'server-installation-unprotected');
    await rm(second);
    assert.equal(await code(), 'server-installation-invalid');
  } finally {
    await f.cleanup();
  }
});

void test(
  'revalidation failures are distinct from process creation failures',
  {
    skip: process.platform !== 'win32',
  },
  async () => {
    const f = fixture();
    try {
      const installed = install(f.root, '0.13.0');
      const executablePath = join(f.root, 'Briosa.Server.exe');
      const manifestPath = join(f.root, 'manifest.json');
      const original = readFileSync(
        join(dirname(installed), 'manifest.json'),
        'utf8',
      );
      writeFileSync(executablePath, '');
      writeFileSync(join(f.root, 'Briosa.Worker.exe'), '');
      const launcher = new LocalServerLauncher();
      // The unchanged installation passes validation, but its empty executable cannot run.
      writeFileSync(manifestPath, original);
      await assert.rejects(
        launcher.launch(undefined, { executablePath }),
        (error) =>
          error instanceof BriosaStartupError &&
          error.diagnosticCode === 'server-process-start-failed',
      );
      for (const replacement of [
        original.replace('a'.repeat(40), 'b'.repeat(40)),
        '{',
      ]) {
        writeFileSync(manifestPath, original);
        const pending = launcher.launch(undefined, { executablePath });
        // The explicit path has been read. Mutate it before port reservation completes.
        await Promise.resolve();
        writeFileSync(manifestPath, replacement);
        await assert.rejects(
          pending,
          (error) =>
            error instanceof BriosaStartupError &&
            error.diagnosticCode === 'server-installation-changed',
        );
      }
    } finally {
      await f.cleanup();
    }
  },
);

void test('a machine registration and product scan describe one protection exclusion', async () => {
  const f = fixture();
  try {
    const executable = install(f.platform.commonAppData, '0.13.0');
    const productDirectory = dirname(dirname(executable));
    const id = installationId(productDirectory);
    const registration = JSON.stringify({
      schemaVersion: 1,
      installationId: id,
      productDirectory:
        process.platform === 'win32'
          ? productDirectory.replace(f.root, f.root.toUpperCase())
          : productDirectory,
      packageId:
        'briosa-0.13.0-sa-' + identity.spatialAnalyzerTarget + '-win-x64',
      serverVersion: '0.13.0',
      spatialAnalyzerTarget: identity.spatialAnalyzerTarget,
      runtimeIdentifier: 'win-x64',
    });
    const report = await discoverInstallations(
      {},
      {
        ...f.platform,
        readRegistry: () =>
          Promise.resolve({
            elevated: true,
            diagnostics: [],
            registrations: [{ id, scope: 'machine', registration }],
          }),
      },
    );
    assert.equal(report.diagnosticCode, 'server-installation-unprotected');
    assert.equal(report.diagnostics.length, 1);
    assert.equal(
      report.diagnostics[0]?.code,
      'server-installation-unprotected',
    );
  } finally {
    await f.cleanup();
  }
});

function snapshot() {
  return [
    GetServerInfoResponse.fromPartial({
      version: {
        briosaVersion: '0.9.0',
        sourceRevision: 'a'.repeat(40),
        protocolPackage: 'briosa',
        spatialAnalyzerTarget: identity.spatialAnalyzerTarget,
      },
      compatibility: { major: 3, revision: 0 },
      targetIsolationMode:
        TargetIsolationMode.TARGET_ISOLATION_MODE_SINGLE_TENANT,
    }),
    ListCapabilitiesResponse.fromPartial({
      protocolPackage: 'briosa',
      spatialAnalyzerTarget: identity.spatialAnalyzerTarget,
    }),
  ] as const;
}
void test('compatibility is independent of generation pins; selected runtime identity is exact', () => {
  const [server, caps] = snapshot();
  validateBriosaCompatibility(server, caps);
  const installation: BriosaInstallation = {
    installationId: 'id',
    executablePath: 'path',
    version: '0.9.0',
    sourceRevision: 'a'.repeat(40),
    spatialAnalyzerTarget: identity.spatialAnalyzerTarget,
    runtimeIdentifier: 'win-x64',
    contractMajor: 3,
    contractRevision: 0,
    manifestSha256: 'hash',
    scope: 'user',
  };
  validateInstallation(server, installation);
  server.version!.sourceRevision = 'b'.repeat(40);
  assert.throws(
    () => validateInstallation(server, installation),
    /server-installation-identity-mismatch/,
  );
  server.compatibility!.major = 2;
  assert.throws(
    () => validateBriosaCompatibility(server, caps),
    /server-contract-incompatible/,
  );
});
void test('missing compatibility is rejected including the legacy build', () => {
  const [server, caps] = snapshot();
  server.compatibility = undefined;
  assert.throws(() => validateBriosaCompatibility(server, caps));
  server.version!.briosaVersion = '0.6.1';
  server.version!.sourceRevision = legacySource;
  assert.throws(
    () => validateBriosaCompatibility(server, caps),
    /server-contract-incompatible/,
  );
  server.version!.sourceRevision = 'b'.repeat(40);
  assert.throws(() => validateBriosaCompatibility(server, caps));
});
void test(
  'native adapter reads without mutation and preserves Unicode data',
  { skip: process.platform !== 'win32' },
  async () => {
    const report = await readWindowsRegistrations();
    assert.equal(typeof report.elevated, 'boolean');
    const data = 'C:\\An installation\\Å 空間\\$(never-executed)';
    const result = await runWindowsAdapter(
      '[Console]::InputEncoding=[Text.UTF8Encoding]::new($false);[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);[Console]::Write([Console]::In.ReadToEnd())',
      JSON.stringify(data),
    );
    assert.equal(JSON.parse(result) as string, data);
    await assert.rejects(() =>
      runWindowsAdapter("throw 'injected adapter failure'"),
    );
  },
);

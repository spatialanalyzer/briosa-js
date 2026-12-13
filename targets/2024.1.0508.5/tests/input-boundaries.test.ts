import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BriosaClientImplementation } from '../src/client.js';
import {
  cloudDisplayControl,
  createBriosaClient,
  getWorkingDirectory,
  setCloudDefaultClippingPlane,
  setUserInterfaceProfile,
  type DoubleVector6,
} from '../src/index.js';
import { normalizeSelection } from '../src/installationModels.js';
import {
  FakeLauncher,
  ScriptedTransport,
  startedClient,
  succeeded,
} from './support/fakes.js';

void test('startup and standalone launch forward fully qualified Windows job paths', async () => {
  for (const jobFilePath of [
    '\\\\server\\share\\job.xit',
    '\\\\?\\C:\\jobs\\job.xit',
    '\\\\?\\UNC\\server\\share\\job.xit',
    'C:/jobs/job.xit',
  ]) {
    const paths: (string | undefined)[] = [];
    const transport = new ScriptedTransport();
    const launch = transport.launchApplication.bind(transport);
    Object.assign(transport, {
      launchApplication(options: { jobFilePath?: string }) {
        paths.push(options.jobFilePath);
        return launch();
      },
    });
    const started = new BriosaClientImplementation(
      {},
      new FakeLauncher(),
      () => transport,
    );
    try {
      await started.start({ launchOptions: { jobFilePath } });
      await started.launchSpatialAnalyzer({ jobFilePath });
      assert.deepEqual(paths, [jobFilePath, jobFilePath]);
    } finally {
      await started.stop();
    }
  }
});

void test('partially qualified paths never reach launch or selection', async () => {
  const client = new BriosaClientImplementation(
    {},
    new FakeLauncher(),
    () => new ScriptedTransport(),
  );
  for (const path of ['\\j.xit', '/j.xit', 'C:j.xit', 'j.xit']) {
    assert.throws(
      () => client.launchSpatialAnalyzer({ jobFilePath: path }),
      TypeError,
    );
    await assert.rejects(
      client.start({ launchOptions: { jobFilePath: path } }),
      TypeError,
    );
  }
  if (process.platform !== 'win32') return;
  for (const path of [
    '\\Briosa\\Briosa.Server.exe',
    '/Briosa/Briosa.Server.exe',
    '\\\\server\\share\\Briosa.Server.exe',
    'C:Briosa.Server.exe',
  ]) {
    for (const selection of [
      { executablePath: path },
      { spatialAnalyzerExecutablePath: path },
      { searchRoots: [path] },
    ]) {
      assert.throws(() => normalizeSelection(selection), TypeError);
    }
  }
  assert.doesNotThrow(() =>
    normalizeSelection({ executablePath: 'D:/Briosa/Briosa.Server.exe' }),
  );
});

void test('client reads and validates the deadline once, leaving caller options mutable', async () => {
  const seen: (number | null)[] = [];
  const options = { commandTimeoutMs: 5_000 };
  const transport = new ScriptedTransport();
  const get = transport.getWorkingDirectory.bind(transport);
  transport.getWorkingDirectory = (timeout, signal) => {
    seen.push(timeout);
    return get(timeout, signal);
  };
  const client = new BriosaClientImplementation(
    options,
    new FakeLauncher(),
    () => transport,
  );
  try {
    await client.start();
    await getWorkingDirectory(client);
    options.commandTimeoutMs = 1;
    await getWorkingDirectory(client);
    options.commandTimeoutMs = Number.NaN;
    await getWorkingDirectory(client);
    assert.deepEqual(seen, [5_000, 5_000, 5_000]);
    let reads = 0;
    createBriosaClient({
      get commandTimeoutMs() {
        return ++reads === 1 ? 5_000 : -1;
      },
    });
    assert.equal(reads, 1);
  } finally {
    await client.stop();
  }
});

void test('neither covariance setter dispatches a row with a missing entry', async () => {
  const { client, transport } = await startedClient();
  const row: DoubleVector6 = [0, 1, 2, 3, 4, 5];
  try {
    for (let i = 0; i < 6; i++) {
      const sparse = [...row];
      // Keep length six while deliberately leaving one slot unassigned.
      Reflect.deleteProperty(sparse, i);
      assert.equal(i in sparse, false);
      const input = {
        instrument: { collectionName: 'Inspection', instrumentId: 1 },
        covarianceMatrix: {
          row1: sparse as unknown as DoubleVector6,
          row2: row,
          row3: row,
          row4: row,
          row5: row,
          row6: row,
        },
      };
      await assert.rejects(
        client.instrumentOperations.setInstrumentBaseUncertaintyCovarianceMatrixWrtBase(
          input,
        ),
        TypeError,
      );
      await assert.rejects(
        client.instrumentOperations.setInstrumentBaseUncertaintyCovarianceMatrixWrtWorld(
          input,
        ),
        TypeError,
      );
    }
    assert.equal(transport.operations.length, 0);
    await client.instrumentOperations.setInstrumentBaseUncertaintyCovarianceMatrixWrtWorld(
      {
        instrument: { collectionName: 'Inspection', instrumentId: 1 },
        covarianceMatrix: {
          row1: row,
          row2: row,
          row3: row,
          row4: row,
          row5: row,
          row6: row,
        },
      },
    );
    assert.equal(transport.operations.length, 1);
    assert.deepEqual(
      (
        transport.operations[0]!.request as {
          covarianceMatrix: { row1: { values: number[] } };
        }
      ).covarianceMatrix.row1.values,
      row,
    );
  } finally {
    await client.stop();
  }
});

for (const [method, field] of [
  ['makeAnnotationRefListWildcardSelection', 'annotationWildcardCriteria'],
  [
    'makeFeatureCheckReferenceListWildcardSelection',
    'featureCheckWildcardCriteria',
  ],
] as const) {
  void test(`${method} rejects null and preserves omitted wildcard defaults`, async () => {
    const { client, transport } = await startedClient();
    transport.respond = () => ({
      execution: succeeded(),
      annotations: [],
      featureChecks: [],
    });
    try {
      await assert.rejects(
        client.gdtOperations[method](null as never),
        TypeError,
      );
      assert.equal(transport.operations.length, 0);
      await client.gdtOperations[method]();
      assert.deepEqual(
        transport.operations.map(({ request }) => request),
        [{ collectionWildcardCriteria: '*', [field]: '*' }],
      );
    } finally {
      await client.stop();
    }
  });
}

void test('outer and optional MP inputs reject null but still accept omission', async () => {
  const { client, transport } = await startedClient();
  try {
    for (const call of [
      () => cloudDisplayControl(client, null as never),
      () => client.constructionOperations.deleteHiddenPointRod(null as never),
      () => cloudDisplayControl(client, { thin: null as never }),
      () => setUserInterfaceProfile(client, { profileFileName: null as never }),
      () =>
        setCloudDefaultClippingPlane(client, {
          referenceObject: null as never,
        }),
    ]) {
      await assert.rejects(call(), TypeError);
    }
    assert.equal(transport.operations.length, 0);
    await cloudDisplayControl(client);
    await cloudDisplayControl(client, undefined);
    await setUserInterfaceProfile(client, {});
    await setCloudDefaultClippingPlane(client);
    assert.equal(transport.operations.length, 4);
  } finally {
    await client.stop();
  }
});

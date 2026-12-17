/* eslint-disable @typescript-eslint/require-await -- Async test doubles implement the transport contract. */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { Metadata, status, type ServiceError } from '@grpc/grpc-js';

import {
  BriosaCallAbortedError,
  BriosaCompatibilityError,
  BriosaLifecycleError,
  BriosaOperationError,
  BriosaProtocolError,
  BriosaSpatialAnalyzerError,
  BriosaTransportError,
  FitConstraintScalarOptions,
  ItemType,
  ObjectType,
  WAVE_B_OPERATIONS,
  autoFilterPointsGroupsCloudsToSurfaceFaces,
  cloudDisplayControl,
  deleteObjects,
  createBriosaClient,
  getActiveUnits,
  getActiveCollectionName,
  getObjectReportingFrame,
  getCloudPointCount,
  getWorkingDirectory,
  setRelationshipFitConstraintsScalarType,
} from '../src/index.js';
import * as briosaPackage from '../src/index.js';
import * as waveAOperations from '../src/waveAOperations.js';
import * as waveBOperations from '../src/waveBOperations.js';
import * as publicApi from '../src/index.js';
import { validateBriosaCompatibility } from '../src/compatibility.js';
import { mapServiceError } from '../src/errors.js';
import {
  BriosaClientImplementation,
  type BriosaClient,
} from '../src/client.js';
import { briosaProtocolIdentity } from '../src/generated/protocolIdentity.js';
import {
  SpatialAnalyzerConnectionState,
  SpatialAnalyzerExecutionReadinessState,
  TargetIsolationMode,
  WorkerRuntimeState,
  type GetServerInfoResponse,
  type ListCapabilitiesResponse,
} from '../src/generated/protocol/briosa/discovery.js';
import {
  LifecycleRecoveryGuidance,
  SpatialAnalyzerApplicationState,
  SpatialAnalyzerLifecycleError,
  SpatialAnalyzerLifecycleFailureKind,
  SpatialAnalyzerOwnership,
  SpatialAnalyzerSdkLifecycleError,
  SpatialAnalyzerSdkLifecycleFailureKind,
  SpatialAnalyzerSdkRecoveryState,
  SpatialAnalyzerSdkState,
  type SpatialAnalyzerLifecycleState,
  type SpatialAnalyzerSdkLifecycleState,
} from '../src/generated/protocol/briosa/lifecycle.js';
import {
  ExecutionDisposition,
  MpExecutionState,
  OperationError,
  OperationFailureKind,
  RecoveryGuidance,
  ReplayGuidance,
  ReplaySafety,
} from '../src/generated/protocol/briosa/operation_outcomes.js';
import type { GetWorkingDirectoryResult } from '../src/generated/protocol/briosa/file_operations.js';
import type { OwnedServer, ServerLauncher } from '../src/serverLauncher.js';
import type { ClientTransport, OperationCodec } from '../src/transport.js';
import {
  loggingArguments,
  type BriosaLoggingOptions,
} from '../src/loggingOptions.js';

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

void test('legacy surface construction preserves all seven explicit false selectors', async () => {
  const transport = new FakeTransport();
  const client = createTestClient(new FakeLauncher(), transport);
  await client.start();
  const selectors = {
    constructPlanes: false,
    constructCylinders: false,
    constructSpheres: false,
    constructCones: false,
    constructLines: false,
    constructPoints: false,
    constructCircles: false,
  };
  await publicApi.constructObjectsFromSurfaceFacesRuntimeSelect(
    client,
    selectors,
  );
  assert.deepEqual(transport.lastOperation?.request, selectors);
  await assert.rejects(
    () =>
      publicApi.constructObjectsFromSurfaceFacesRuntimeSelect(
        client,
        {} as publicApi.ConstructObjectsFromSurfaceFacesRuntimeSelectInput,
      ),
    TypeError,
  );
  await client.stop();
});

void test('legacy instrument commands materialize once and preserve empty values', async () => {
  const transport = new FakeTransport();
  const client = createTestClient(new FakeLauncher(), transport);
  await client.start();
  const instrument = { collectionName: 'Inspection', instrumentId: 2 };
  await publicApi.runCribSheet(client, {
    collection: { name: 'Inspection' },
    cribSheetName: '',
    instrument,
  });
  assert.equal(transport.lastOperation?.rpc, 'RunCribSheet');
  assert.equal(
    (transport.lastOperation?.request as { cribSheetName: string })
      .cribSheetName,
    '',
  );
  let iterations = 0;
  function* objects(): Generator<publicApi.CollectionObjectName> {
    iterations++;
    const frame = {
      collectionName: 'Inspection',
      objectName: 'F1',
      objectType: ObjectType.frame,
    };
    yield frame;
    yield frame;
  }
  await publicApi.projectObjects(client, {
    instrument,
    objectsToProject: objects(),
  });
  const request = transport.lastOperation?.request as {
    objectsToProject: readonly unknown[];
  };
  assert.equal(iterations, 1);
  assert.equal(request.objectsToProject.length, 2);
  assert.deepEqual(request.objectsToProject[0], request.objectsToProject[1]);
  await publicApi.projectObjects(client, { instrument, objectsToProject: [] });
  assert.deepEqual(
    (
      transport.lastOperation?.request as {
        objectsToProject: readonly unknown[];
      }
    ).objectsToProject,
    [],
  );
  await publicApi.stopProjection(client, { instrument });
  assert.equal(transport.lastOperation?.rpc, 'StopProjection');
  await client.stop();
});

void test('legacy statistics preserve signed max and require the output', async () => {
  const transport = new FakeTransport();
  const client = createTestClient(new FakeLauncher(), transport);
  await client.start();
  transport.operationResponse = {
    maxDeviation: -2,
    rms: 1,
    hasSignedDeviation: false,
    signedMaxDeviation: 0,
    signedMinDeviation: 0,
  };
  const input = {
    relationshipName: { collectionName: 'Inspection', itemName: 'R1' },
  };
  const result = await publicApi.getGeneralRelationshipStatistics(
    client,
    input,
  );
  assert.equal(result.maxDeviation, -2);
  transport.operationResponse = { rms: 1 };
  await assert.rejects(
    () => publicApi.getGeneralRelationshipStatistics(client, input),
    BriosaProtocolError,
  );
  await client.stop();
});

void test('legacy enum holes preserve later wire values and reject enhanced clouds', async () => {
  assert.equal('enhancedCloud' in ObjectType, false);
  assert.equal('enhancedCloud' in publicApi.ItemType, false);
  const transport = new FakeTransport();
  const client = createTestClient(new FakeLauncher(), transport);
  await client.start();
  await publicApi.projectObjects(client, {
    instrument: { collectionName: 'Inspection', instrumentId: 1 },
    objectsToProject: [
      {
        collectionName: 'Inspection',
        objectName: 'C1',
        objectType: ObjectType.scanStripeCloud,
      },
    ],
  });
  assert.equal(
    (
      transport.lastOperation?.request as {
        objectsToProject: readonly { objectType: number }[];
      }
    ).objectsToProject[0]?.objectType,
    6,
  );
  await assert.rejects(
    () =>
      publicApi.projectObjects(client, {
        instrument: { collectionName: 'Inspection', instrumentId: 1 },
        objectsToProject: [
          {
            collectionName: 'Inspection',
            objectName: 'C1',
            objectType: 'enhancedCloud' as publicApi.ObjectType,
          },
        ],
      }),
    RangeError,
  );
  await client.stop();
});

void test('legacy package requires CAD compatibility and QDAS timestamps', async () => {
  const client = createTestClient(new FakeLauncher(), new FakeTransport());
  await client.start();
  await assert.rejects(
    () =>
      publicApi.directCadAccess(client, {
        cadFileName: { path: 'C:\\model.step' },
      } as publicApi.DirectCadAccessInput),
    TypeError,
  );
  await assert.rejects(
    () =>
      publicApi.prepareQdasDataList(
        client,
        {} as publicApi.PrepareQdasDataListInput,
      ),
    TypeError,
  );
  await client.stop();
});

void test('legacy package rejects otherwise matching 2026 discovery', () => {
  const [server, capabilities] = matchingSnapshot(false);
  server.version = {
    ...server.version,
    spatialAnalyzerTarget: '2026.1.0529.7',
  };
  assert.throws(() => validateBriosaCompatibility(server, capabilities), {
    diagnosticCode: 'server-sa-target-mismatch',
  });
});

class FakeServer implements OwnedServer {
  readonly target = '127.0.0.1:49152';
  readonly hasExited = false;
  closed = false;
  closeCount = 0;
  async close(): Promise<void> {
    this.closeCount += 1;
    this.closed = true;
  }
}

class FakeLauncher implements ServerLauncher {
  readonly server = new FakeServer();
  launchCount = 0;
  logging: BriosaLoggingOptions | undefined;
  async launch(logging?: BriosaLoggingOptions): Promise<OwnedServer> {
    this.logging = logging;
    this.launchCount += 1;
    return this.server;
  }
}

void test('logging startup controls map to validated server arguments', async () => {
  const logging: BriosaLoggingOptions = {
    minimumLevel: 'Debug',
    categoryLevels: { Microsoft: 'Error' },
    consoleEnabled: false,
    fileEnabled: true,
    fileDirectory: 'C:\\Logs with spaces',
    maxFileSizeMiB: 4,
    retainedFileCount: 3,
    maxAgeDays: 2,
    maxTotalSizeMiB: 12,
  };
  const args = loggingArguments(logging);
  assert.ok(args.includes('--Logging:LogLevel:Default=Debug'));
  assert.ok(args.includes('--Logging:LogLevel:Microsoft=Error'));
  assert.ok(
    args.includes('--Briosa:Logging:File:Directory=C:\\Logs with spaces'),
  );
  assert.ok(args.includes('--Briosa:Logging:File:MaxTotalSizeMiB=12'));
  assert.deepEqual(loggingArguments(), []);
  assert.equal(loggingArguments({ maxFileSizeMiB: 512 }).length, 1);
  assert.throws(
    () => loggingArguments({ maxFileSizeMiB: 20, maxTotalSizeMiB: 1 }),
    TypeError,
  );
  assert.throws(
    () => loggingArguments({ fileDirectory: 'relative' }),
    TypeError,
  );
  assert.throws(() => loggingArguments({ retainedFileCount: 0 }), TypeError);
  assert.throws(
    () => loggingArguments({ categoryLevels: { 'Default:Injected': 'Trace' } }),
    TypeError,
  );
  const launcher = new FakeLauncher();
  const client = new BriosaClientImplementation(
    {},
    launcher,
    () => new FakeTransport(),
  );
  await client.start({
    startSpatialAnalyzerSdk: false,
    launchSpatialAnalyzer: false,
    connectToSpatialAnalyzer: false,
    logging,
  });
  assert.equal(launcher.logging, logging);
  await client.stop();
});

const mpSuccess = {
  state: MpExecutionState.MP_EXECUTION_STATE_SUCCEEDED,
  mpResultCode: 2,
  outputRetrievals: [],
};

class FakeTransport implements ClientTransport {
  readonly calls: string[] = [];
  readonly connectGenerations: number[] = [];
  readonly stopGenerations: number[] = [];
  readonly closeGenerations: number[] = [];
  sdkGeneration = 0;
  connected = false;
  closeApplicationCount = 0;
  launchFailure: ServiceError | null = null;
  publishReadySnapshot = true;
  operationResponse: unknown = {};
  lastOperation: {
    readonly service: string;
    readonly rpc: string;
    readonly request: unknown;
  } | null = null;

  async getServerSnapshot(): Promise<
    readonly [GetServerInfoResponse, ListCapabilitiesResponse]
  > {
    this.calls.push('snapshot');
    return matchingSnapshot(this.connected && this.publishReadySnapshot);
  }

  async listCapabilities(): Promise<ListCapabilitiesResponse> {
    this.calls.push('capabilities');
    return matchingSnapshot(this.connected && this.publishReadySnapshot)[1];
  }

  async getApplicationState(): Promise<SpatialAnalyzerLifecycleState> {
    this.calls.push('get-sa-state');
    return applicationNotRunning();
  }

  async launchApplication(): Promise<SpatialAnalyzerLifecycleState> {
    this.calls.push('launch-sa');
    if (this.launchFailure !== null) throw this.launchFailure;
    return {
      stateRevision: 2n,
      applicationState:
        SpatialAnalyzerApplicationState.SPATIAL_ANALYZER_APPLICATION_STATE_RUNNING,
      ownership:
        SpatialAnalyzerOwnership.SPATIAL_ANALYZER_OWNERSHIP_SERVER_LAUNCHED,
      applicationGeneration: 2,
    };
  }

  async closeApplication(
    expectedGeneration: number,
  ): Promise<SpatialAnalyzerLifecycleState> {
    this.calls.push('close-sa');
    this.closeApplicationCount += 1;
    this.closeGenerations.push(expectedGeneration);
    return applicationNotRunning();
  }

  async getSdkState(): Promise<SpatialAnalyzerSdkLifecycleState> {
    this.calls.push('get-sdk-state');
    return this.#sdkState();
  }

  async startSdk(): Promise<SpatialAnalyzerSdkLifecycleState> {
    this.calls.push('start-sdk');
    this.sdkGeneration += 1;
    this.connected = false;
    return this.#sdkState();
  }

  async connectSdk(
    expectedGeneration: number,
    reconnect: boolean,
  ): Promise<SpatialAnalyzerSdkLifecycleState> {
    this.calls.push(reconnect ? 'reconnect-sdk' : 'connect-sdk');
    this.connectGenerations.push(expectedGeneration);
    this.connected = true;
    return this.#sdkState();
  }

  async stopSdk(
    expectedGeneration: number,
  ): Promise<SpatialAnalyzerSdkLifecycleState> {
    this.calls.push('stop-sdk');
    this.stopGenerations.push(expectedGeneration);
    this.sdkGeneration = 0;
    this.connected = false;
    return this.#sdkState();
  }

  async recoverSdk(): Promise<SpatialAnalyzerSdkLifecycleState> {
    this.calls.push('recover-sdk');
    this.sdkGeneration += 1;
    this.connected = false;
    return this.#sdkState();
  }

  async getWorkingDirectory(): Promise<GetWorkingDirectoryResult> {
    this.calls.push('get-working-directory');
    return { directory: String.raw`C:\Working`, execution: mpSuccess };
  }

  async invokeOperation<TRequest, TResponse>(
    service: string,
    rpc: string,
    request: TRequest,
    _requestCodec: OperationCodec<TRequest>,
    _responseCodec: OperationCodec<TResponse>,
  ): Promise<TResponse> {
    void _requestCodec;
    void _responseCodec;
    this.calls.push(`operation:${service}/${rpc}`);
    this.lastOperation = { service, rpc, request };
    // Every scripted response is a success, so it carries valid execution
    // details unless the test sets its own (C1 checks every success).
    return {
      execution: mpSuccess,
      ...(this.operationResponse as object),
    } as TResponse;
  }

  close(): void {
    this.calls.push('close-transport');
  }

  #sdkState(): SpatialAnalyzerSdkLifecycleState {
    return {
      stateRevision: 3n,
      sdkState:
        this.sdkGeneration === 0
          ? SpatialAnalyzerSdkState.SPATIAL_ANALYZER_SDK_STATE_STOPPED
          : this.connected
            ? SpatialAnalyzerSdkState.SPATIAL_ANALYZER_SDK_STATE_READY
            : SpatialAnalyzerSdkState.SPATIAL_ANALYZER_SDK_STATE_RUNNING,
      ...(this.sdkGeneration === 0
        ? {}
        : { sdkGeneration: this.sdkGeneration }),
      connectionState: this.connected
        ? SpatialAnalyzerConnectionState.SPATIAL_ANALYZER_CONNECTION_STATE_CONNECTED
        : SpatialAnalyzerConnectionState.SPATIAL_ANALYZER_CONNECTION_STATE_DISCONNECTED,
      executionReadinessState: this.connected
        ? SpatialAnalyzerExecutionReadinessState.SPATIAL_ANALYZER_EXECUTION_READINESS_STATE_EXECUTION_READY
        : SpatialAnalyzerExecutionReadinessState.SPATIAL_ANALYZER_EXECUTION_READINESS_STATE_UNVERIFIED,
      readyForMp: this.connected,
      recoveryState:
        SpatialAnalyzerSdkRecoveryState.SPATIAL_ANALYZER_SDK_RECOVERY_STATE_NOT_REQUIRED,
    };
  }
}

function createTestClient(
  launcher: FakeLauncher,
  transport: FakeTransport,
): BriosaClient {
  return new BriosaClientImplementation({}, launcher, () => transport);
}

function applicationNotRunning(): SpatialAnalyzerLifecycleState {
  return {
    stateRevision: 1n,
    applicationState:
      SpatialAnalyzerApplicationState.SPATIAL_ANALYZER_APPLICATION_STATE_NOT_RUNNING,
    ownership: SpatialAnalyzerOwnership.SPATIAL_ANALYZER_OWNERSHIP_NONE,
  };
}

function matchingSnapshot(
  ready: boolean,
): readonly [GetServerInfoResponse, ListCapabilitiesResponse] {
  return [
    {
      version: {
        briosaVersion: briosaProtocolIdentity.briosaVersion,
        sourceRevision: briosaProtocolIdentity.sourceRevision,
        protocolPackage: briosaProtocolIdentity.protocolPackage,
        spatialAnalyzerTarget: briosaProtocolIdentity.spatialAnalyzerTarget,
      },
      workerState: WorkerRuntimeState.WORKER_RUNTIME_STATE_READY,
      spatialAnalyzerConnectionState: ready
        ? SpatialAnalyzerConnectionState.SPATIAL_ANALYZER_CONNECTION_STATE_CONNECTED
        : SpatialAnalyzerConnectionState.SPATIAL_ANALYZER_CONNECTION_STATE_DISCONNECTED,
      spatialAnalyzerExecutionReadinessState: ready
        ? SpatialAnalyzerExecutionReadinessState.SPATIAL_ANALYZER_EXECUTION_READINESS_STATE_EXECUTION_READY
        : SpatialAnalyzerExecutionReadinessState.SPATIAL_ANALYZER_EXECUTION_READINESS_STATE_UNVERIFIED,
      targetIsolationMode:
        TargetIsolationMode.TARGET_ISOLATION_MODE_SINGLE_TENANT,
      compatibility: { major: 4, revision: 1 },
      readyForMp: ready,
    },
    {
      protocolPackage: briosaProtocolIdentity.protocolPackage,
      spatialAnalyzerTarget: briosaProtocolIdentity.spatialAnalyzerTarget,
      operations: [
        {
          operationId: 'file_operations.get_working_directory',
          grpcService: 'briosa.FileOperations',
          rpc: 'GetWorkingDirectory',
          fullyQualifiedMethod: '/briosa.FileOperations/GetWorkingDirectory',
        },
      ],
    },
  ];
}

function serviceError(
  code: status,
  key: string,
  detail: Uint8Array,
): ServiceError {
  const metadata = new Metadata();
  metadata.set(key, Buffer.from(detail));
  return Object.assign(new Error('status text must not be parsed'), {
    code,
    details: 'status text must not be parsed',
    metadata,
  });
}

void test('records the pinned 0.14.0-dev.4 checkpoint artifact and generated semantics', () => {
  assert.equal(
    briosaProtocolIdentity.artifactName,
    'briosa-protocol-0.14.0-dev.4-sa-2024.1.0508.5',
  );
  assert.equal(
    briosaProtocolIdentity.artifactSha256,
    'e73118f6071df5a8cc063e2dcb0f69039472075f8bd9de66718b369e5f66a263',
  );
  assert.equal(
    briosaProtocolIdentity.descriptorSetSha256,
    '0a07a916d52540e6fd427aa5ab46f7d1508e0d412a5f6d5ee17816b5da997ab1',
  );
  assert.equal(
    briosaProtocolIdentity.sourceRevision,
    '5f4016bb5dd92feaa25e6e9592989b8930768702',
  );
  assert.equal(briosaProtocolIdentity.compatibilityMajor, 4);
  assert.equal(briosaProtocolIdentity.compatibilityRevision, 1);
  assert.equal(briosaProtocolIdentity.protocolPackage, 'briosa');
  assert.equal(
    briosaProtocolIdentity.clientGenerationContract,
    'standard-protobuf-grpc',
  );

  const lock = JSON.parse(
    readFileSync(resolve(repositoryRoot, 'protocol.lock.json'), 'utf8'),
  ) as { protocol: { javascript_semantics: { int64: string } } };
  assert.equal(lock.protocol.javascript_semantics.int64, 'bigint');
});

void test('exports all 462 approved Wave A operations as functions', () => {
  const operations = Object.values(waveAOperations).filter(
    (value) => typeof value === 'function',
  );
  assert.equal(operations.length, 461);
  assert.equal(new Set(operations).size, 461);
  assert.equal(typeof getWorkingDirectory, 'function');
  assert.equal(operations.length + 1, 462);
});

void test('exports all 521 approved Wave B operations once', () => {
  assert.equal(WAVE_B_OPERATIONS.length, 521);
  assert.equal(new Set(WAVE_B_OPERATIONS).size, 521);
  assert.equal(462 + WAVE_B_OPERATIONS.length + 3 + 1, 987);
  const client = createTestClient(new FakeLauncher(), new FakeTransport());
  const groupedSurfaces = [
    client.constructionOperations,
    client.gdtOperations,
    client.instrumentOperations,
    client.robotCalibrationApplianceNodeOperations,
    client.robotOperations,
  ] as unknown as readonly Readonly<Record<string, unknown>>[];
  const flatSurface = waveBOperations as Readonly<Record<string, unknown>>;
  const namingOverrides: Readonly<Record<string, string>> = {
    filterCloudsToBsplines: 'filterCloudsToBSplines',
    getCloudRgbValues: 'getCloudRGBValues',
    getCloudRgbValuesNearPoint: 'getCloudRGBValuesNearPoint',
    autoFilterCloudsToNominalGeometry2d: 'autoFilterCloudsToNominalGeometry2D',
    autoFilterCloudsToNominalGeometry3d: 'autoFilterCloudsToNominalGeometry3D',
    autoFilterPointsToNominalGeometry3d: 'autoFilterPointsToNominalGeometry3D',
  };
  for (const operationId of WAVE_B_OPERATIONS) {
    const operationName = operationId.split('.', 2)[1];
    assert.notEqual(operationName, undefined);
    const conventionalName = operationName!.replaceAll(
      /_([a-z0-9])/g,
      (_match, value) => String(value).toUpperCase(),
    );
    const method = namingOverrides[conventionalName] ?? conventionalName;
    assert.ok(
      typeof flatSurface[method] === 'function' ||
        groupedSurfaces.some(
          (surface) => typeof surface[method] === 'function',
        ),
      `Missing public Wave B function: ${method}`,
    );
  }
});

// Contract major 3 retires nine operations (briosa#320, #357 and #363); they
// leave the public surface with their inputs and value types.
const retiredOperations: readonly (readonly [string, string])[] = [
  [
    'cloud_and_mesh_operations.delete_cloud_points_by_xyz_range',
    'deleteCloudPointsByXYZRange',
  ],
  ['construction_operations.mirror_objects', 'mirrorObjects'],
  [
    'construction_operations.construct_circles_lines_from_surfaces',
    'constructCirclesLinesFromSurfaces',
  ],
  [
    'construction_operations.add_collection_instruments_to_ref_list_wildcard_selection',
    'addCollectionInstrumentsToRefListWildcardSelection',
  ],
  [
    'construction_operations.make_callout_view_ref_list_wildcard_selection',
    'makeCalloutViewRefListWildcardSelection',
  ],
  [
    'construction_operations.set_callout_view_properties',
    'setCalloutViewProperties',
  ],
  [
    'construction_operations.construct_polygonized_surface_from_point_clouds',
    'constructPolygonizedSurfaceFromPointClouds',
  ],
  [
    'construction_operations.make_collection_vector_group_name_ref_list_runtime_select',
    'makeCollectionVectorGroupNameRefListRuntimeSelect',
  ],
  [
    'construction_operations.make_vector_name_ref_list_runtime_select',
    'makeVectorNameRefListRuntimeSelect',
  ],
];

void test('the nine operations retired at contract major 3 are gone', () => {
  const client = createTestClient(new FakeLauncher(), new FakeTransport());
  const surfaces = [
    briosaPackage,
    waveAOperations,
    waveBOperations,
    client.constructionOperations,
    client.gdtOperations,
    client.instrumentOperations,
    client.robotCalibrationApplianceNodeOperations,
    client.robotOperations,
  ] as unknown as readonly Readonly<Record<string, unknown>>[];
  for (const [operationId, method] of retiredOperations) {
    assert.equal(
      (WAVE_B_OPERATIONS as readonly string[]).includes(operationId),
      false,
      `Retired operation still listed: ${operationId}`,
    );
    for (const surface of surfaces)
      assert.equal(
        method in surface,
        false,
        `Retired method present: ${method}`,
      );
  }
});

void test('maps Wave B defaults, results, groups, and optional list wrappers', async () => {
  const transport = new FakeTransport();
  const client = createTestClient(new FakeLauncher(), transport);
  await client.start();

  assert.equal(
    typeof client.constructionOperations.autoArrangeCalloutView,
    'function',
  );
  assert.equal(typeof client.gdtOperations.datumAlignment, 'function');
  assert.equal(
    typeof client.instrumentOperations.getCurrentTrappingStatus,
    'function',
  );
  assert.equal(
    typeof client.robotCalibrationApplianceNodeOperations
      .getCalibrationApplianceNodeData,
    'function',
  );
  assert.equal(typeof client.robotOperations.getRobotPoseForAFrame, 'function');

  await cloudDisplayControl(client);
  assert.deepEqual(transport.lastOperation, {
    service: 'CloudAndMeshOperations',
    rpc: 'CloudDisplayControl',
    request: { thin: 1, pointSize: 1 },
  });

  transport.operationResponse = {
    currentlyActiveCollectionName: 'Inspection',
  };
  assert.equal(await getActiveCollectionName(client), 'Inspection');

  transport.operationResponse = {
    pointsCount: 42,
    planarOffset: 0.1,
    radialOffset: 0.2,
    activeClippingPlanes: 3,
  };
  assert.deepEqual(
    await getCloudPointCount(client, {
      cloudName: {
        collectionName: 'Clouds',
        objectName: 'Scan 1',
        objectType: ObjectType.cloud,
      },
    }),
    {
      pointsCount: 42,
      planarOffset: 0.1,
      radialOffset: 0.2,
      activeClippingPlanes: 3,
    },
  );

  transport.operationResponse = {};
  await autoFilterPointsGroupsCloudsToSurfaceFaces(client, {
    surfaces: [
      {
        collectionName: 'Surfaces',
        objectName: 'Surface 1',
        objectType: ObjectType.surface,
      },
    ],
    points: [
      {
        collectionName: 'Points',
        groupName: 'Measured',
        targetName: 'P1',
      },
    ],
    // The server requires all three lists and the offset direction (C3).
    groups: [
      {
        collectionName: 'Points',
        objectName: 'Measured',
        objectType: ObjectType.pointGroup,
      },
    ],
    clouds: [
      {
        collectionName: 'Clouds',
        objectName: 'Cloud 1',
        objectType: ObjectType.cloud,
      },
    ],
    offsetDirection: 'both',
  });
  const filterRequest = transport.lastOperation?.request as {
    points?: { values: readonly { targetName: string }[] };
    groups?: { values: readonly { objectName: string }[] };
    clouds?: { values: readonly { objectName: string }[] };
  };
  assert.equal(filterRequest.points?.values[0]?.targetName, 'P1');
  assert.equal(filterRequest.groups?.values[0]?.objectName, 'Measured');
  assert.equal(filterRequest.clouds?.values[0]?.objectName, 'Cloud 1');

  await client[Symbol.asyncDispose]();
});

void test('maps Wave A scalar, repeated, structured-default, and result values', async () => {
  const transport = new FakeTransport();
  const client = createTestClient(new FakeLauncher(), transport);
  await client.start();

  transport.operationResponse = {
    length: 'in',
    angular: 'deg',
    temperature: 'F',
  };
  assert.deepEqual(await getActiveUnits(client), {
    length: 'in',
    angular: 'deg',
    temperature: 'F',
  });
  assert.deepEqual(transport.lastOperation, {
    service: 'UtilityOperations',
    rpc: 'GetActiveUnits',
    request: {},
  });

  const objects = [
    {
      collectionName: 'A',
      objectName: 'First',
      objectType: ObjectType.pointGroup,
    },
    {
      collectionName: 'B',
      objectName: 'Second',
      objectType: ObjectType.plane,
    },
  ];
  transport.operationResponse = {};
  await deleteObjects(client, { objectNames: new Set(objects) });
  assert.deepEqual(
    (transport.lastOperation?.request as { objectNames: unknown }).objectNames,
    [
      { collectionName: 'A', objectName: 'First', objectType: 18 },
      { collectionName: 'B', objectName: 'Second', objectType: 17 },
    ],
  );

  await setRelationshipFitConstraintsScalarType(client, {
    relationshipName: {
      collectionName: 'Relationships',
      itemName: 'R1',
      itemType: ItemType.relationship,
    },
  });
  assert.deepEqual(
    (
      transport.lastOperation?.request as {
        fitConstraintOptions: unknown;
      }
    ).fitConstraintOptions,
    FitConstraintScalarOptions.default,
  );

  await client[Symbol.asyncDispose]();
});

void test('fails closed on an unknown Wave A enum returned by the server', async () => {
  const transport = new FakeTransport();
  const client = createTestClient(new FakeLauncher(), transport);
  await client.start();
  transport.operationResponse = {
    reportingFrame: {
      collectionName: 'Frames',
      objectName: 'Working',
      objectType: 0,
    },
  };

  await assert.rejects(
    () =>
      getObjectReportingFrame(client, {
        objectName: {
          collectionName: 'Objects',
          objectName: 'Plane 1',
          objectType: ObjectType.plane,
        },
      }),
    (error: unknown) =>
      error instanceof BriosaProtocolError &&
      error.diagnosticCode === 'unknown-enum-value',
  );
  await client[Symbol.asyncDispose]();
});

void test('fails closed when a required Wave A output is absent', async () => {
  const transport = new FakeTransport();
  const client = createTestClient(new FakeLauncher(), transport);
  await client.start();
  transport.operationResponse = {};

  await assert.rejects(
    () => getActiveUnits(client),
    (error: unknown) =>
      error instanceof BriosaProtocolError &&
      error.diagnosticCode === 'required-output-missing:length',
  );
  await client[Symbol.asyncDispose]();
});

void test('construction is dormant and options fail closed', async () => {
  const launcher = new FakeLauncher();
  void createTestClient(launcher, new FakeTransport());
  assert.equal(launcher.launchCount, 0);
  assert.throws(() => createBriosaClient({ commandTimeoutMs: 0 }), RangeError);
  await assert.rejects(
    () =>
      createTestClient(launcher, new FakeTransport()).start({
        startSpatialAnalyzerSdk: false,
      }),
    TypeError,
  );
});

function gate() {
  let open!: () => void;
  const reached = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { reached, open };
}

function nextTurn(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

void test('disposal while awaiting discovery closes unpublished resources exactly once', async () => {
  const launcher = new FakeLauncher();
  const transport = new FakeTransport();
  const entered = gate();
  const discovery = gate();
  transport.getServerSnapshot = async () => {
    entered.open();
    await discovery.reached;
    return matchingSnapshot(false);
  };
  const client = createTestClient(launcher, transport);
  const start = assert.rejects(client.start(), {
    diagnosticCode: 'client-finally-disposed',
  });
  await entered.reached;
  const dispose = client[Symbol.asyncDispose]();
  let joined = false;
  const second = client[Symbol.asyncDispose]().then(() => {
    joined = true;
  });
  await nextTurn();
  const early = joined;
  discovery.open();
  await Promise.all([start, dispose, second]);
  assert.deepEqual(transport.calls, ['close-transport']);
  assert.equal(launcher.server.closeCount, 1);
  assert.equal(early, false);
});

for (const action of ['stop', 'dispose']) {
  void test(
    action +
      ' overlapping a startup identity mismatch releases the owned session',
    async () => {
      const launcher = new FakeLauncher();
      const transport = new FakeTransport();
      const entered = gate();
      const fail = gate();
      transport.connectSdk = async () => {
        entered.open();
        await fail.reached;
        throw serviceError(
          status.FAILED_PRECONDITION,
          'briosa-spatial-analyzer-sdk-lifecycle-error-bin',
          SpatialAnalyzerSdkLifecycleError.encode({
            rpc: 'ConnectToSpatialAnalyzer',
            kind: SpatialAnalyzerSdkLifecycleFailureKind.SPATIAL_ANALYZER_SDK_LIFECYCLE_FAILURE_KIND_IDENTITY_MISMATCH,
            diagnosticCode: 'runtime-identity-not-ready',
            recoveryGuidance:
              LifecycleRecoveryGuidance.LIFECYCLE_RECOVERY_GUIDANCE_CORRECT_ENVIRONMENT,
            state: await transport.getSdkState(),
          }).finish(),
        );
      };
      const client = createTestClient(launcher, transport);
      const start = assert.rejects(
        client.start(),
        (error: unknown) =>
          error instanceof BriosaCompatibilityError &&
          error.diagnosticCode === 'runtime-identity-not-ready',
      );
      await entered.reached;
      const cleanup =
        action === 'stop' ? client.stop() : client[Symbol.asyncDispose]();
      await nextTurn();
      fail.open();
      await Promise.all([start, cleanup]);
      await client[Symbol.asyncDispose]();
      assert.deepEqual(transport.stopGenerations, [1]);
      assert.equal(
        transport.calls.filter((c) => c === 'close-transport').length,
        1,
      );
      assert.equal(launcher.server.closeCount, 1);
    },
  );
}

const admissionCalls: Record<
  string,
  (client: BriosaClient, options: { signal: AbortSignal }) => Promise<unknown>
> = {
  'direct MP': (client, options) => getWorkingDirectory(client, options),
  'typed MP': (client, options) => getActiveUnits(client, options),
  snapshot: (client, options) => client.getServerSnapshot(options),
  capabilities: (client, options) => client.listCapabilities(options),
  'application state': (client, options) =>
    client.getSpatialAnalyzerState(options),
  launch: (client, options) => client.launchSpatialAnalyzer({}, options),
  close: (client, options) => client.closeOwnedSpatialAnalyzer(options),
  'SDK state': (client, options) => client.getSpatialAnalyzerSdkState(options),
  'start SDK': (client, options) => client.startSpatialAnalyzerSdk(options),
  connect: (client, options) => client.connectToSpatialAnalyzer(options),
  reconnect: (client, options) => client.reconnectToSpatialAnalyzer(options),
  'stop SDK': (client, options) => client.stopSpatialAnalyzerSdk(options),
  'recover SDK': (client, options) =>
    client.recoverSpatialAnalyzerSdk('replaceWithoutReplay', options),
};

for (const [route, call] of Object.entries(admissionCalls)) {
  void test(
    route + ' admission abort is prompt and does not unlock the next caller',
    async () => {
      const transport = new FakeTransport();
      const client = createTestClient(new FakeLauncher(), transport);
      await client.start();
      const entered = gate();
      const release = gate();
      transport.getApplicationState = async () => {
        transport.calls.push('get-sa-state');
        entered.open();
        await release.reached;
        return applicationNotRunning();
      };
      const held = client.getSpatialAnalyzerState();
      await entered.reached;
      const priorCalls = transport.calls.length;
      const controller = new AbortController();
      const pending = call(client, { signal: controller.signal });
      const reason = new Error('caller no longer waiting');
      let outcome: unknown;
      const recorded = pending.catch((error: unknown) => {
        outcome = error;
      });
      await nextTurn();
      controller.abort(reason);
      let followed = false;
      const next = client.getSpatialAnalyzerSdkState().then(() => {
        followed = true;
      });
      await nextTurn();
      const beforeRelease = outcome;
      const bypassed = followed;
      release.open();
      await Promise.all([held, next, recorded]);
      const delivered = transport.calls.slice(priorCalls);
      await client.stop();
      assert.ok(beforeRelease instanceof BriosaCallAbortedError);
      assert.equal(beforeRelease.reason, reason);
      assert.equal(bypassed, false);
      // Only the non-aborted caller behind this waiter may reach the transport.
      assert.deepEqual(delivered, ['get-sdk-state']);
    },
  );
}

for (const action of ['stop', 'recover']) {
  void test(
    action + ' SDK forwards the caller signal to an uncached state read',
    async () => {
      const transport = new FakeTransport();
      const client = createTestClient(new FakeLauncher(), transport);
      await client.start({
        startSpatialAnalyzerSdk: false,
        launchSpatialAnalyzer: false,
        connectToSpatialAnalyzer: false,
      });
      transport.sdkGeneration = 5;
      const entered = gate();
      const release = gate();
      const original = transport.getSdkState.bind(transport);
      let received: AbortSignal | undefined;
      transport.getSdkState = async (signal?: AbortSignal) => {
        received = signal;
        entered.open();
        await Promise.race([
          release.reached,
          new Promise<never>((_, reject) => {
            signal?.addEventListener(
              'abort',
              () => reject(new BriosaCallAbortedError(signal.reason)),
              { once: true },
            );
          }),
        ]);
        return original();
      };
      const controller = new AbortController();
      const options = { signal: controller.signal };
      const pending =
        action === 'stop'
          ? client.stopSpatialAnalyzerSdk(options)
          : client.recoverSpatialAnalyzerSdk('replaceWithoutReplay', options);
      let outcome: unknown;
      const recorded = pending.catch((error: unknown) => {
        outcome = error;
      });
      await entered.reached;
      controller.abort('leave the SDK alone');
      await nextTurn();
      const beforeRelease = outcome;
      release.open();
      await recorded;
      const transitioned = transport.calls.some(
        (c) => c === 'stop-sdk' || c === 'recover-sdk',
      );
      transport.getSdkState = original;
      await client.stop();
      assert.equal(received, controller.signal);
      assert.ok(beforeRelease instanceof BriosaCallAbortedError);
      assert.equal(beforeRelease.reason, controller.signal.reason);
      assert.equal(transitioned, false);
    },
  );
}

void test('default startup is ordered and stop leaves SA running', async () => {
  const launcher = new FakeLauncher();
  const transport = new FakeTransport();
  const client = createTestClient(launcher, transport);

  await client.start();
  assert.equal(await getWorkingDirectory(client), String.raw`C:\Working`);
  await client.stop();

  assert.deepEqual(transport.calls, [
    'snapshot',
    'start-sdk',
    'launch-sa',
    'connect-sdk',
    'snapshot',
    'get-working-directory',
    'stop-sdk',
    'close-transport',
  ]);
  assert.equal(launcher.server.closed, true);
  assert.equal(transport.closeApplicationCount, 0);
  await client[Symbol.asyncDispose]();
});

void test('control-plane-only startup admits no MP commands', async () => {
  const transport = new FakeTransport();
  const client = createTestClient(new FakeLauncher(), transport);
  await client.start({
    startSpatialAnalyzerSdk: false,
    launchSpatialAnalyzer: false,
    connectToSpatialAnalyzer: false,
  });
  assert.equal((await client.getServerSnapshot()).readyForMp, false);
  await assert.rejects(() => getWorkingDirectory(client), BriosaLifecycleError);
  assert.deepEqual(transport.calls, ['snapshot', 'snapshot']);
  await client[Symbol.asyncDispose]();
});

void test('post-server lifecycle failure preserves diagnostic control plane', async () => {
  const launcher = new FakeLauncher();
  const transport = new FakeTransport();
  const detail = SpatialAnalyzerLifecycleError.encode({
    kind: SpatialAnalyzerLifecycleFailureKind.SPATIAL_ANALYZER_LIFECYCLE_FAILURE_KIND_LAUNCH_FAILED,
    diagnosticCode: 'sa-launch-failed',
    recoveryGuidance:
      LifecycleRecoveryGuidance.LIFECYCLE_RECOVERY_GUIDANCE_CORRECT_ENVIRONMENT,
    state: applicationNotRunning(),
  }).finish();
  transport.launchFailure = serviceError(
    status.FAILED_PRECONDITION,
    'briosa-spatial-analyzer-lifecycle-error-bin',
    detail,
  );
  const client = createTestClient(launcher, transport);

  await assert.rejects(
    () => client.start(),
    (error: unknown) =>
      error instanceof BriosaSpatialAnalyzerError &&
      error.kind === 'launchFailed' &&
      error.diagnosticCode === 'sa-launch-failed',
  );
  assert.equal(
    (await client.getSpatialAnalyzerState()).applicationState,
    'notRunning',
  );
  assert.equal(launcher.server.closed, false);
  await client.stop();
  assert.equal(launcher.server.closed, true);
  await client[Symbol.asyncDispose]();
});

void test('failed final readiness does not publish MP admission', async () => {
  const transport = new FakeTransport();
  transport.publishReadySnapshot = false;
  const client = createTestClient(new FakeLauncher(), transport);

  await assert.rejects(() => client.start(), BriosaProtocolError);
  assert.equal((await client.getSpatialAnalyzerSdkState()).readyForMp, true);
  await assert.rejects(() => getWorkingDirectory(client), BriosaLifecycleError);
  await client[Symbol.asyncDispose]();
});

void test('concurrent starts share one server and generations are guarded', async () => {
  const launcher = new FakeLauncher();
  const transport = new FakeTransport();
  const client = createTestClient(launcher, transport);

  await Promise.all([client.start(), client.start()]);
  await client.reconnectToSpatialAnalyzer();
  await client.stopSpatialAnalyzerSdk();
  await client.startSpatialAnalyzerSdk();
  await client.closeOwnedSpatialAnalyzer();

  assert.equal(launcher.launchCount, 1);
  assert.deepEqual(transport.connectGenerations, [1, 1]);
  assert.equal(transport.stopGenerations[0], 1);
  assert.deepEqual(transport.closeGenerations, [2]);
  await client[Symbol.asyncDispose]();
});

void test('typed MP error detaches policy and preserves unknown completion', () => {
  const detail = OperationError.encode({
    operationId: 'construction_operations.mutating_operation',
    kind: OperationFailureKind.OPERATION_FAILURE_KIND_WORKER_WATCHDOG_TIMEOUT,
    diagnosticCode: 'worker-execution-watchdog-timeout',
    executionDisposition:
      ExecutionDisposition.EXECUTION_DISPOSITION_STARTED_OUTCOME_UNKNOWN,
    recoveryGuidance: RecoveryGuidance.RECOVERY_GUIDANCE_WORKER_REPLACEMENT,
    replayGuidance: ReplayGuidance.REPLAY_GUIDANCE_RECONCILE_BEFORE_REPLAY,
    replaySafety: ReplaySafety.REPLAY_SAFETY_UNKNOWN,
  }).finish();
  const mapped = mapServiceError(
    serviceError(status.UNAVAILABLE, 'briosa-operation-error-bin', detail),
  );
  assert.ok(mapped instanceof BriosaOperationError);
  assert.equal(
    mapped.operationId,
    'construction_operations.mutating_operation',
  );
  assert.equal(mapped.kind, 'workerWatchdogTimeout');
  assert.equal(mapped.recoveryGuidance, 'workerReplacement');
  assert.equal(mapped.replaySafety, 'unknown');
  assert.equal(mapped.completionUnknown, true);
  assert.equal(mapped.reconciliationRequired, true);
});

void test('overload preserves not-started and independent replay guidance', () => {
  const detail = OperationError.encode({
    operationId: 'variables.set_double_variable',
    kind: OperationFailureKind.OPERATION_FAILURE_KIND_OVERLOADED,
    diagnosticCode: 'worker-admission-full',
    executionDisposition:
      ExecutionDisposition.EXECUTION_DISPOSITION_NOT_STARTED,
    recoveryGuidance: RecoveryGuidance.RECOVERY_GUIDANCE_NONE,
    replayGuidance: ReplayGuidance.REPLAY_GUIDANCE_MAY_REPLAY,
    replaySafety: ReplaySafety.REPLAY_SAFETY_UNKNOWN,
  }).finish();
  const mapped = mapServiceError(
    serviceError(
      status.RESOURCE_EXHAUSTED,
      'briosa-operation-error-bin',
      detail,
    ),
  );
  assert.ok(mapped instanceof BriosaOperationError);
  assert.equal(mapped.kind, 'overloaded');
  assert.equal(mapped.executionDisposition, 'notStarted');
  assert.equal(mapped.recoveryGuidance, 'none');
  assert.equal(mapped.replayGuidance, 'mayReplay');
  assert.equal(mapped.replaySafety, 'unknown');
  assert.equal(mapped.completionUnknown, false);
  assert.equal(mapped.reconciliationRequired, false);
});

void test('robot interface methods preserve instrument identity', async () => {
  const transport = new FakeTransport();
  const client = createTestClient(new FakeLauncher(), transport);
  await client.start();
  const machineId = { collectionName: 'Inspection', instrumentId: 7 };
  transport.operationResponse = { parameterValue: 1.5 };
  assert.equal(
    await client.robotOperations.getRobotMachineParameter({
      machineId,
      parameterName: 'Speed',
    }),
    1.5,
  );
  assert.deepEqual(
    (transport.lastOperation?.request as { machineId: unknown }).machineId,
    machineId,
  );
  transport.operationResponse = {};
  await client.robotOperations.startRobotMachineInterface({
    machineId,
    runInSimulation: true,
  });
  assert.deepEqual(transport.lastOperation?.request, {
    machineId,
    interfaceType: 0,
    runInSimulation: true,
  });
  await client.robotOperations.stopRobotMachineInterface({ machineId });
  assert.deepEqual(transport.lastOperation?.request, { machineId });
  await client.stop();
});

void test('transport failures do not expose raw grpc-js errors', () => {
  const error = serviceError(
    status.UNAVAILABLE,
    'unrelated-bin',
    new Uint8Array(),
  );
  const mapped = mapServiceError(error);
  assert.ok(mapped instanceof BriosaTransportError);
  assert.equal(mapped.diagnosticCode, 'transport-unavailable');
  assert.equal(mapped.cause, undefined);
});

void test('relationship references map the public item name and item type', async () => {
  const transport = new FakeTransport();
  const client = createTestClient(new FakeLauncher(), transport);
  await client.start();
  await waveBOperations.deleteRelationship(client, {
    relationshipName: {
      collectionName: 'Inspection',
      itemName: 'R1',
      itemType: 'relationship',
    },
  });
  const request = transport.lastOperation?.request as {
    relationshipName: { itemName: string; itemType: number };
  };
  assert.equal(request.relationshipName.itemName, 'R1');
  assert.equal(request.relationshipName.itemType, 30);
  await client.stop();
});

void test('renamed tolerance input keeps explicit zero and clean result keys', async () => {
  const transport = new FakeTransport();
  const client = createTestClient(new FakeLauncher(), transport);
  await client.start();
  transport.operationResponse = { angle: 12.5 };
  const angle = await waveAOperations.angleBetweenLineAndPlane(client, {
    selectedLine: {
      collectionName: 'C',
      objectName: 'L',
      objectType: ObjectType.line,
    },
    selectedPlane: {
      collectionName: 'C',
      objectName: 'P',
      objectType: ObjectType.plane,
    },
    angleTolerance: 0,
  });
  assert.equal(angle, 12.5);
  const request = transport.lastOperation?.request as Record<string, unknown>;
  assert.equal(request.angleTolerance, 0);
  assert.equal('angleTolerance00ForNone' in request, false);
  await client[Symbol.asyncDispose]();
});

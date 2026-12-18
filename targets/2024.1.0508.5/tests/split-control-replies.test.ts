// Discovery, lifecycle and typed-error replies whose singular messages arrive
// in several parts, through the public client and its real gRPC transport.
// The server writes each message once. A peer may legally split a singular
// message into several occurrences, which protobuf merges: scalars and strings
// keep their last value, list entries append in wire order, and a later case
// of a oneof replaces an earlier one. Each occurrence must be complete on its
// own. Every byte is written by hand, without any protobuf code, and every
// expected value is written out.

import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { inspect } from 'node:util';

import { status } from '@grpc/grpc-js';

import {
  BriosaCompatibilityError,
  BriosaOperationError,
  BriosaProtocolError,
  BriosaSpatialAnalyzerError,
  BriosaSpatialAnalyzerSdkError,
  BriosaTransportError,
  getWorkingDirectory,
  type BriosaCapabilityListing,
  type BriosaClient,
  type BriosaLifecycleBounds,
  type BriosaOperationCapability,
  type BriosaOperationRequestOption,
  type BriosaServerSnapshot,
  type PolicyDenialDetails,
  type SpatialAnalyzerLifecycleState,
  type SpatialAnalyzerSdkLifecycleState,
} from '../src/index.js';
import {
  ControlPeer,
  type PeerReply,
  type PeerRpc,
} from './support/controlPeer.js';

const target = '2024.1.0508.5';

type Bytes = readonly number[];
const varint = (value: number | bigint): number[] => {
  const bytes: number[] = [];
  let rest = BigInt(value);
  for (; rest > 0x7fn; rest >>= 7n) bytes.push(Number(rest & 0x7fn) | 0x80);
  return [...bytes, Number(rest)];
};
/** A varint field (wire type 0). */
const num = (field: number, value: number | bigint): number[] => [
  ...varint(field * 8),
  ...varint(value),
];
/** A length-delimited field (wire type 2) holding the given content. */
const ld = (field: number, ...content: readonly Bytes[]): number[] => {
  const value = content.flat();
  return [...varint(field * 8 + 2), ...varint(value.length), ...value];
};
/** A string field in UTF-8, exactly as written, including any U+FEFF. */
const str = (field: number, value: string): number[] =>
  ld(field, [...Buffer.from(value, 'utf8')]);
const utf8 = (value: string): number[] => [...Buffer.from(value, 'utf8')];

// GetServerInfoResponse: version = 1, ready_for_mp = 4,
// target_isolation_mode = 8 (1 is single tenant), compatibility = 11,
// lifecycle_bounds = 12, configured_spatial_analyzer_interaction_mode = 13
// (2 is silent). VersionCoordinates: briosa_version = 1,
// protocol_package = 2, spatial_analyzer_target = 3, source_revision = 7.
// CompatibilityContract: major = 1, revision = 2.
const briosaVersion = '0.14.0';
const sourceRevision = '0123456789abcdef0123456789abcdef01234567';
const version = (...content: readonly Bytes[]): number[] => ld(1, ...content);
const versionA = [...str(1, briosaVersion), ...str(2, 'briosa')];
const versionB = [...str(3, target), ...str(7, sourceRevision)];
const contract = (...content: readonly Bytes[]): number[] => ld(11, ...content);
const major = (value: number): number[] => num(1, value);
const revision = (value: number): number[] => num(2, value);
const infoTail = [...num(4, 1), ...num(8, 1), ...num(13, 2)];
// LifecycleBounds: the eight allowances are fields 1 to 8,
// host_graceful_shutdown = 9. GracefulShutdownBound: finite_milliseconds = 1,
// unbounded = 2, an empty message.
const bounds = (...content: readonly Bytes[]): number[] => ld(12, ...content);
const boundsA = [
  ...num(1, 45_000),
  ...num(2, 30_000),
  ...num(3, 60_000),
  ...num(4, 55_000),
];
const boundsB = [
  ...num(5, 15_000),
  ...num(6, 30_000),
  ...num(7, 100_000),
  ...num(8, 70_000),
];
const host = (...content: readonly Bytes[]): number[] => ld(9, ...content);
const finite = (milliseconds: number): number[] => num(1, milliseconds);
const unbounded = ld(2);

const wholeInfo = [
  ...version(versionA, versionB),
  ...contract(major(4), revision(1)),
  ...bounds(boundsA, boundsB, host(finite(105_000))),
  ...infoTail,
];

const expectedBounds: BriosaLifecycleBounds = {
  startSdkMs: 45_000,
  launchSpatialAnalyzerMs: 30_000,
  connectSpatialAnalyzerMs: 60_000,
  recoverSdkMs: 55_000,
  stopSdkMs: 15_000,
  closeOwnedSpatialAnalyzerMs: 30_000,
  startupWithLaunchMs: 100_000,
  startupWithoutLaunchMs: 70_000,
  hostGracefulShutdown: { kind: 'finite', milliseconds: 105_000 },
};

// ListCapabilitiesResponse: spatial_analyzer_target = 3,
// protocol_package = 4, operations = 5, admission_profile = 6,
// policy_fingerprint = 7. OperationCapability: operation_id = 1,
// grpc_service = 2, rpc = 3, fully_qualified_method = 4, risk_flags = 8
// (packed), duration_class = 9, validation_status = 10, admission = 11,
// policy_denial = 12, request_options = 13. OperationRequestOptions:
// options = 1.
const listingHead = [...str(3, target), ...str(4, 'briosa')];
const listingTail = [...str(6, 'standard'), ...str(7, 'sha256:0f')];
const operation = (...content: readonly Bytes[]): number[] => ld(5, ...content);
const workingDirectory = [
  ...str(1, 'file_operations.get_working_directory'),
  ...str(2, 'briosa.FileOperations'),
  ...str(3, 'GetWorkingDirectory'),
  ...str(4, '/briosa.FileOperations/GetWorkingDirectory'),
  ...num(9, 1),
  ...num(10, 1),
  ...num(11, 1),
  ...ld(13),
];
const wholeListing = [
  ...listingHead,
  ...operation(workingDirectory),
  ...listingTail,
];
const workingDirectoryCapability: BriosaOperationCapability = {
  operationId: 'file_operations.get_working_directory',
  grpcService: 'briosa.FileOperations',
  rpc: 'GetWorkingDirectory',
  fullyQualifiedMethod: '/briosa.FileOperations/GetWorkingDirectory',
  riskFlags: [],
  durationClass: 'quick',
  validationStatus: 'noRecordedGap',
  admission: 'admitted',
  policyDenial: null,
  requestOptions: [],
};

// PolicyDenialDetails: rule = 1 (2 is flag, 7 is caller flag),
// denied_flag = 2, request_option_field = 3, admission_profile = 4,
// caller_admission_profile = 5, caller_denied_flag = 6.
const denialA = [...num(1, 2), ...str(2, 'filesystem_write')];
const denialB = [...str(4, 'standard'), ...str(3, 'show_results_dialog')];
const expectedDenial: PolicyDenialDetails = {
  rule: 'flag',
  deniedFlag: 'filesystemWrite',
  admissionProfile: 'standard',
  requestOptionField: 'show_results_dialog',
};
// OperationRequestOption: field_name = 1, effect = 2, condition = 3,
// enabling_enum_values = 4, omission = 5, admission = 6, policy_denial = 7.
const optionHeadA = [
  ...str(1, 'show_results_dialog'),
  ...num(2, 1),
  ...num(3, 1),
  ...num(5, 1),
  ...num(6, 3),
];
const optionDenialA = [...num(1, 2), ...str(2, 'interactive_ui')];
const optionA = [...optionHeadA, ...ld(7, optionDenialA)];
const optionB = [
  ...str(1, 'mode'),
  ...num(2, 2),
  ...num(3, 5),
  ...str(4, 'MODE_A'),
  ...str(4, 'MODE_B'),
  ...num(5, 2),
  ...num(6, 1),
];
const expectedOptionA: BriosaOperationRequestOption = {
  fieldName: 'show_results_dialog',
  effect: 'interactiveUi',
  condition: 'whenTrue',
  enablingEnumValues: [],
  omission: 'doesNotActivate',
  admission: 'deniedFlag',
  policyDenial: {
    rule: 'flag',
    deniedFlag: 'interactiveUi',
    admissionProfile: null,
    requestOptionField: null,
  },
};
const expectedOptionB: BriosaOperationRequestOption = {
  fieldName: 'mode',
  effect: 'backgroundWork',
  condition: 'whenOneOf',
  enablingEnumValues: ['MODE_A', 'MODE_B'],
  omission: 'activates',
  admission: 'admitted',
  policyDenial: null,
};
// Risk flags 3 and 10 are filesystem_write and interactive_ui; duration 2 is
// long running, validation 3 at risk, admission 3 denied by a flag.
const deniedHead = [
  ...str(1, 'utility_operations.export_report'),
  ...str(2, 'briosa.UtilityOperations'),
  ...str(3, 'ExportReport'),
  ...str(4, '/briosa.UtilityOperations/ExportReport'),
  ...ld(8, [3, 10]),
  ...num(9, 2),
  ...num(10, 3),
  ...num(11, 3),
];
const options = (...entries: readonly Bytes[]): number[] =>
  ld(13, ...entries.map((entry) => ld(1, entry)));
const deniedCapability = (
  requestOptions: readonly BriosaOperationRequestOption[],
): BriosaOperationCapability => ({
  operationId: 'utility_operations.export_report',
  grpcService: 'briosa.UtilityOperations',
  rpc: 'ExportReport',
  fullyQualifiedMethod: '/briosa.UtilityOperations/ExportReport',
  riskFlags: ['filesystemWrite', 'interactiveUi'],
  durationClass: 'longRunning',
  validationStatus: 'atRiskUnvalidated',
  admission: 'deniedFlag',
  policyDenial: expectedDenial,
  requestOptions,
});

// SpatialAnalyzerLifecycleState: state_revision = 1, application_state = 2
// (1 is not running, 3 is running), ownership = 3 (1 is none, 3 is server
// launched), application_generation = 4, diagnostic_code = 5. Every
// application lifecycle reply holds it as state = 1.
const appA = [...num(1, 9), ...num(2, 3)];
const appB = [...num(3, 3), ...num(4, 5), ...str(5, 'launched-by-server')];
const appExpected: SpatialAnalyzerLifecycleState = {
  stateRevision: 9n,
  applicationState: 'running',
  ownership: 'serverLaunched',
  applicationGeneration: 5,
  diagnosticCode: 'launched-by-server',
};
const notRunning = ld(1, num(1, 1), num(2, 1), num(3, 1));

// SpatialAnalyzerSdkLifecycleState: state_revision = 1, sdk_state = 2 (1 is
// stopped, 3 is running, 6 is ready), sdk_generation = 3,
// application_generation = 4, connection_state = 5 (1 is disconnected, 3 is
// connected), execution_readiness_state = 6 (1 is unverified, 3 is execution
// ready), ready_for_mp = 7, recovery_state = 8 (1 is not required),
// last_incident = 9, diagnostic_code = 10. SpatialAnalyzerSdkIncident:
// sdk_generation = 1, termination_kind = 2 (6 is watchdog terminated),
// execution_disposition = 3 (2 is started, outcome unknown),
// operation_id = 4, diagnostic_code = 5.
const incident = (...content: readonly Bytes[]): number[] => ld(9, ...content);
const incidentA = [...num(1, 6), ...num(2, 6)];
const incidentB = [
  ...num(3, 2),
  ...str(4, 'file_operations.get_working_directory'),
  ...str(5, 'worker-watchdog-expired'),
];
const sdkA = [...num(1, 12), ...num(2, 6), ...num(3, 7)];
const sdkB = [
  ...num(4, 5),
  ...num(5, 3),
  ...num(6, 3),
  ...num(7, 1),
  ...num(8, 1),
  ...str(10, 'sdk-ready'),
];
const sdkExpected: SpatialAnalyzerSdkLifecycleState = {
  stateRevision: 12n,
  sdkState: 'ready',
  sdkGeneration: 7,
  applicationGeneration: 5,
  connectionState: 'connected',
  executionReadinessState: 'executionReady',
  readyForMp: true,
  recoveryState: 'notRequired',
  lastIncident: {
    sdkGeneration: 6,
    terminationKind: 'watchdogTerminated',
    executionDisposition: 'startedOutcomeUnknown',
    operationId: 'file_operations.get_working_directory',
    diagnosticCode: 'worker-watchdog-expired',
  },
  diagnosticCode: 'sdk-ready',
};
const wholeSdk = ld(1, sdkA, incident(incidentA, incidentB), sdkB);
const stoppedSdk = ld(1, num(1, 1), num(2, 1), num(5, 1), num(6, 1), num(8, 1));

// GetWorkingDirectoryResult: directory = 1, execution = 1000
// (MpExecutionDetails: state = 1, 1 is succeeded; mp_result_code = 2).
const directoryReply = [
  ...str(1, String.raw`C:\W`),
  ...ld(1000, num(1, 1), num(2, 2)),
];

const peer = new ControlPeer({
  GetServerInfo: wholeInfo,
  ListCapabilities: wholeListing,
  GetSpatialAnalyzerState: notRunning,
  LaunchSpatialAnalyzer: notRunning,
  CloseOwnedSpatialAnalyzer: notRunning,
  GetSpatialAnalyzerSdkState: stoppedSdk,
  StartSpatialAnalyzerSdk: stoppedSdk,
  ConnectToSpatialAnalyzer: stoppedSdk,
  ReconnectToSpatialAnalyzer: stoppedSdk,
  StopSpatialAnalyzerSdk: stoppedSdk,
  RecoverSpatialAnalyzerSdk: stoppedSdk,
  GetWorkingDirectory: directoryReply,
});
before(() => peer.start());
after(() => peer.stop());
beforeEach(() => peer.reset());

const discoveryOnly = {
  startSpatialAnalyzerSdk: false,
  launchSpatialAnalyzer: false,
  connectToSpatialAnalyzer: false,
} as const;

/** A client whose startup made only the two discovery calls. */
async function withClient(
  use: (client: BriosaClient) => Promise<void>,
): Promise<void> {
  const client = peer.createClient();
  try {
    await client.start(discoveryOnly);
    assert.deepEqual(peer.rpcs(), ['GetServerInfo', 'ListCapabilities']);
    await use(client);
  } finally {
    await client.stop();
  }
}

interface Outcome<T> {
  readonly value?: T;
  readonly error?: unknown;
}

/**
 * Answers `rpc` with `reply`, runs one public call and checks that it sent
 * exactly one request, with these request bytes, and never repeated it.
 */
async function outcomeOf<T>(
  rpc: PeerRpc,
  reply: PeerReply,
  invoke: () => Promise<T>,
  request: Bytes = [],
): Promise<Outcome<T>> {
  peer.calls.length = 0;
  peer.reply(rpc, reply);
  const outcome = await invoke().then(
    (value): Outcome<T> => ({ value }),
    (error: unknown): Outcome<T> => ({ error }),
  );
  assert.deepEqual(peer.calls, [{ rpc, request }]);
  return outcome;
}

function succeeded<T>(outcome: Outcome<T>): T {
  assert.equal(outcome.error, undefined, inspect(outcome.error));
  return outcome.value as T;
}

// ---------------------------------------------------------------------------
// GetServerInfo, through startup and getServerSnapshot.

type SnapshotView = Omit<BriosaServerSnapshot, 'supports'>;
/** Every snapshot value except the supports method. */
function view(snapshot: BriosaServerSnapshot): Record<string, unknown> {
  return {
    briosaVersion: snapshot.briosaVersion,
    sourceRevision: snapshot.sourceRevision,
    protocolPackage: snapshot.protocolPackage,
    spatialAnalyzerTarget: snapshot.spatialAnalyzerTarget,
    readyForMp: snapshot.readyForMp,
    admissionProfile: snapshot.admissionProfile,
    policyFingerprint: snapshot.policyFingerprint,
    operations: snapshot.operations,
    lifecycleBounds: snapshot.lifecycleBounds,
    configuredSpatialAnalyzerInteractionMode:
      snapshot.configuredSpatialAnalyzerInteractionMode,
  };
}

const expectedSnapshot = (
  hostGracefulShutdown: BriosaLifecycleBounds['hostGracefulShutdown'] = expectedBounds.hostGracefulShutdown,
): SnapshotView => ({
  briosaVersion,
  sourceRevision,
  protocolPackage: 'briosa',
  spatialAnalyzerTarget: target,
  readyForMp: true,
  admissionProfile: 'standard',
  policyFingerprint: 'sha256:0f',
  operations: [workingDirectoryCapability],
  lifecycleBounds: { ...expectedBounds, hostGracefulShutdown },
  configuredSpatialAnalyzerInteractionMode: 'silent',
});

const allBounds = [...boundsA, ...boundsB];
const snapshotCases: readonly (readonly [string, Bytes, SnapshotView])[] = [
  ['in one message', wholeInfo, expectedSnapshot()],
  [
    'with the 4.1 contract split, the major first',
    [
      ...contract(major(4)),
      ...version(versionA, versionB),
      ...contract(revision(1)),
      ...bounds(allBounds, host(finite(105_000))),
      ...infoTail,
    ],
    expectedSnapshot(),
  ],
  [
    'with the 4.1 contract split, the revision first',
    [
      ...contract(revision(1)),
      ...version(versionA, versionB),
      ...bounds(allBounds, host(finite(105_000))),
      ...infoTail,
      ...contract(major(4)),
    ],
    expectedSnapshot(),
  ],
  [
    'with the version split, the release first',
    [
      ...version(versionA),
      ...contract(major(4), revision(1)),
      ...version(versionB),
      ...bounds(allBounds, host(finite(105_000))),
      ...infoTail,
    ],
    expectedSnapshot(),
  ],
  [
    'with the version split, the target first',
    [
      ...version(versionB),
      ...contract(major(4), revision(1)),
      ...bounds(allBounds, host(finite(105_000))),
      ...version(versionA),
      ...infoTail,
    ],
    expectedSnapshot(),
  ],
  [
    'with the bounds split, the operation allowances first',
    [
      ...version(versionA, versionB),
      ...bounds(boundsA),
      ...contract(major(4), revision(1)),
      ...bounds(boundsB, host(finite(105_000))),
      ...infoTail,
    ],
    expectedSnapshot(),
  ],
  [
    'with the bounds split, the host bound first',
    [
      ...bounds(boundsB, host(finite(105_000))),
      ...version(versionA, versionB),
      ...contract(major(4), revision(1)),
      ...bounds(boundsA),
      ...infoTail,
    ],
    expectedSnapshot(),
  ],
  [
    'with empty later occurrences of every message',
    [...wholeInfo, ...version(), ...contract(), ...bounds(), ...bounds(host())],
    expectedSnapshot(),
  ],
  [
    'with an unbounded host wait',
    [
      ...version(versionA, versionB),
      ...contract(major(4), revision(1)),
      ...bounds(allBounds, host(unbounded)),
      ...infoTail,
    ],
    expectedSnapshot({ kind: 'unbounded' }),
  ],
  [
    'with a finite wait replaced by an unbounded one in a later fragment',
    [
      ...version(versionA, versionB),
      ...contract(major(4), revision(1)),
      ...bounds(allBounds, host(finite(105_000))),
      ...infoTail,
      ...bounds(host(unbounded)),
    ],
    expectedSnapshot({ kind: 'unbounded' }),
  ],
  [
    'with an unbounded wait replaced by a finite one in a later fragment',
    [
      ...version(versionA, versionB),
      ...bounds(allBounds, host(unbounded)),
      ...contract(major(4), revision(1)),
      ...bounds(host(finite(105_000))),
      ...infoTail,
    ],
    expectedSnapshot(),
  ],
  [
    'with the alternatives changing across host bound occurrences',
    [
      ...version(versionA, versionB),
      ...contract(major(4), revision(1)),
      ...bounds(allBounds, host(finite(5)), host(unbounded)),
      ...bounds(host(finite(7)), host(finite(105_000))),
      ...infoTail,
    ],
    expectedSnapshot(),
  ],
  [
    'with an empty later host bound after an unbounded wait',
    [
      ...version(versionA, versionB),
      ...contract(major(4), revision(1)),
      ...bounds(allBounds, host(unbounded)),
      ...infoTail,
      ...bounds(host()),
    ],
    expectedSnapshot({ kind: 'unbounded' }),
  ],
  // The last case on the wire wins, even after the same case twice.
  [
    'with the same unbounded wait twice before a finite one',
    [
      ...version(versionA, versionB),
      ...contract(major(4), revision(1)),
      ...bounds(allBounds, host(unbounded)),
      ...bounds(host(unbounded), host(finite(105_000))),
      ...infoTail,
      ...bounds(host()),
    ],
    expectedSnapshot(),
  ],
];

for (const [shape, bytes, expected] of snapshotCases) {
  void test(`server information ${shape} is accepted in full`, async () => {
    peer.reply('GetServerInfo', bytes);
    await withClient(async (client) => {
      peer.calls.length = 0;
      const snapshot = await client.getServerSnapshot();
      assert.deepEqual(peer.rpcs(), ['GetServerInfo', 'ListCapabilities']);
      assert.deepEqual(view(snapshot), expected);
    });
  });
}

// Genuine refusals: the accepted contract is 4.1 or a later 4.x revision.
const refusalCases: readonly (readonly [string, Bytes, string])[] = [
  [
    'a 4.0 contract in one message',
    [...version(versionA, versionB), ...contract(major(4)), ...infoTail],
    'server-contract-incompatible',
  ],
  [
    'a 4.0 contract with an explicit zero revision',
    [
      ...version(versionA, versionB),
      ...contract(major(4), revision(0)),
      ...infoTail,
    ],
    'server-contract-incompatible',
  ],
  [
    'a 4.0 contract split into major and revision',
    [
      ...contract(major(4)),
      ...version(versionA, versionB),
      ...contract(revision(0)),
      ...infoTail,
    ],
    'server-contract-incompatible',
  ],
  [
    'a 4.1 contract whose later fragment sets revision 0',
    [
      ...version(versionA, versionB),
      ...contract(major(4), revision(1)),
      ...infoTail,
      ...contract(revision(0)),
    ],
    'server-contract-incompatible',
  ],
  [
    'a 4.1 contract whose later fragment sets major 5',
    [
      ...version(versionA, versionB),
      ...contract(major(4), revision(1)),
      ...infoTail,
      ...contract(major(5)),
    ],
    'server-contract-incompatible',
  ],
  [
    'a protocol package with a leading U+FEFF',
    [
      ...version(str(1, briosaVersion), str(2, '\uFEFFbriosa'), versionB),
      ...contract(major(4), revision(1)),
      ...infoTail,
    ],
    'server-protocol-package-mismatch',
  ],
  [
    'a split target whose later fragment names another release',
    [
      ...version(versionA, versionB),
      ...contract(major(4), revision(1)),
      ...infoTail,
      ...version(str(3, '2025.1.0101.1')),
    ],
    'server-sa-target-mismatch',
  ],
];

for (const [shape, bytes, diagnosticCode] of refusalCases) {
  void test(`startup refuses ${shape} before any lifecycle call`, async () => {
    peer.reply('GetServerInfo', bytes);
    const client = peer.createClient();
    try {
      const error = await client.start().then(
        () => assert.fail('startup succeeded'),
        (cause: unknown) => cause,
      );
      assert.ok(error instanceof BriosaCompatibilityError, inspect(error));
      assert.equal(error.diagnosticCode, diagnosticCode);
      assert.deepEqual(peer.rpcs(), ['GetServerInfo', 'ListCapabilities']);
    } finally {
      await client.stop();
    }
  });
}

// ---------------------------------------------------------------------------
// ListCapabilities, with includeDenied, and the startup snapshot.

const listingCases: readonly (readonly [
  string,
  Bytes,
  readonly BriosaOperationCapability[],
])[] = [
  [
    'in one message',
    [
      ...listingHead,
      ...operation(
        deniedHead,
        ld(12, denialA, denialB),
        options(optionA, optionB),
      ),
      ...operation(workingDirectory),
      ...listingTail,
    ],
    [
      deniedCapability([expectedOptionA, expectedOptionB]),
      workingDirectoryCapability,
    ],
  ],
  [
    'with two options in separate request option occurrences',
    [
      ...listingHead,
      ...operation(
        deniedHead,
        options(optionA),
        ld(12, denialA, denialB),
        options(optionB),
      ),
      ...operation(workingDirectory),
      ...listingTail,
    ],
    [
      deniedCapability([expectedOptionA, expectedOptionB]),
      workingDirectoryCapability,
    ],
  ],
  [
    'with the options in the other order, in one message',
    [
      ...listingHead,
      ...operation(
        deniedHead,
        ld(12, denialA, denialB),
        options(optionB, optionA),
      ),
      ...listingTail,
    ],
    [deniedCapability([expectedOptionB, expectedOptionA])],
  ],
  [
    'with the options in the other order, in separate occurrences',
    [
      ...listingHead,
      ...operation(
        deniedHead,
        options(optionB),
        ld(12, denialA, denialB),
        options(optionA),
      ),
      ...listingTail,
    ],
    [deniedCapability([expectedOptionB, expectedOptionA])],
  ],
  [
    'with the operation denial split, the rule first',
    [
      ...listingHead,
      ...operation(
        deniedHead,
        ld(12, denialA),
        options(optionA, optionB),
        ld(12, denialB),
      ),
      ...operation(workingDirectory),
      ...listingTail,
    ],
    [
      deniedCapability([expectedOptionA, expectedOptionB]),
      workingDirectoryCapability,
    ],
  ],
  [
    'with the operation denial split, the profile first',
    [
      ...listingHead,
      ...operation(
        ld(12, denialB),
        deniedHead,
        options(optionA, optionB),
        ld(12, denialA),
      ),
      ...listingTail,
    ],
    [deniedCapability([expectedOptionA, expectedOptionB])],
  ],
  [
    "with an option's denial split inside its entry",
    [
      ...listingHead,
      ...operation(
        deniedHead,
        ld(12, denialA, denialB),
        options(
          [
            ...ld(7, str(2, 'interactive_ui')),
            ...optionHeadA,
            ...ld(7, num(1, 2)),
          ],
          optionB,
        ),
      ),
      ...listingTail,
    ],
    [deniedCapability([expectedOptionA, expectedOptionB])],
  ],
  [
    'with an empty later request option occurrence',
    [
      ...listingHead,
      ...operation(
        deniedHead,
        ld(12, denialA, denialB),
        options(optionA, optionB),
        ld(13),
        ld(12),
      ),
      ...listingTail,
    ],
    [deniedCapability([expectedOptionA, expectedOptionB])],
  ],
  [
    'with request options present and empty',
    [
      ...listingHead,
      ...operation(deniedHead, ld(12, denialA, denialB), ld(13)),
      ...listingTail,
    ],
    [deniedCapability([])],
  ],
  [
    'with request options absent',
    [
      ...listingHead,
      ...operation(deniedHead, ld(12, denialA, denialB)),
      ...listingTail,
    ],
    [{ ...deniedCapability([]), requestOptions: null }],
  ],
];

for (const [shape, bytes, operations] of listingCases) {
  void test(`a capability listing ${shape} keeps every operation detail`, async () => {
    await withClient(async (client) => {
      const listing = succeeded(
        await outcomeOf(
          'ListCapabilities',
          bytes,
          () => client.listCapabilities({ includeDenied: true }),
          num(1, 1),
        ),
      );
      const expected: BriosaCapabilityListing = {
        admissionProfile: 'standard',
        policyFingerprint: 'sha256:0f',
        operations,
      };
      assert.deepEqual(listing, expected);
    });
  });

  void test(`a startup snapshot ${shape} keeps every operation detail`, async () => {
    peer.reply('ListCapabilities', bytes);
    await withClient(async (client) => {
      peer.calls.length = 0;
      const snapshot = await client.getServerSnapshot();
      assert.deepEqual(peer.calls, [
        { rpc: 'GetServerInfo', request: [] },
        { rpc: 'ListCapabilities', request: [] },
      ]);
      assert.deepEqual(snapshot.operations, operations);
    });
  });
}

void test('a capability listing keeps a leading U+FEFF in every string', async () => {
  await withClient(async (client) => {
    const listing = succeeded(
      await outcomeOf(
        'ListCapabilities',
        [
          ...listingHead,
          ...operation(
            deniedHead,
            ld(12, denialA, str(4, '﻿standard')),
            options([
              ...str(1, '﻿mode'),
              ...num(3, 5),
              ...str(4, 'MODE_A'),
              ...str(4, '﻿MODE_B'),
            ]),
          ),
          ...str(6, '﻿standard'),
          ...str(7, '﻿sha256:0f'),
        ],
        () => client.listCapabilities({ includeDenied: true }),
        num(1, 1),
      ),
    );
    assert.equal(listing.admissionProfile, '﻿standard');
    assert.equal(listing.policyFingerprint, '﻿sha256:0f');
    const [denial] = listing.operations;
    assert.equal(denial?.policyDenial?.admissionProfile, '﻿standard');
    assert.deepEqual(
      denial?.requestOptions?.map((option) => [
        option.fieldName,
        option.enablingEnumValues,
      ]),
      [['﻿mode', ['MODE_A', '﻿MODE_B']]],
    );
  });
});

void test('list entries never merge: one operation written as two entries stays two', async () => {
  await withClient(async (client) => {
    const listing = succeeded(
      await outcomeOf(
        'ListCapabilities',
        [
          ...listingHead,
          ...operation(str(1, 'a.first'), options(optionA)),
          ...operation(str(1, 'a.first'), options(optionB)),
          ...listingTail,
        ],
        () => client.listCapabilities({ includeDenied: true }),
        num(1, 1),
      ),
    );
    const entry = (
      requestOptions: readonly BriosaOperationRequestOption[],
    ): BriosaOperationCapability => ({
      operationId: 'a.first',
      grpcService: '',
      rpc: '',
      fullyQualifiedMethod: '',
      riskFlags: [],
      durationClass: 'unspecified',
      validationStatus: 'unspecified',
      admission: 'unspecified',
      policyDenial: null,
      requestOptions,
    });
    assert.deepEqual(listing.operations, [
      entry([expectedOptionA]),
      entry([expectedOptionB]),
    ]);
  });
});

// ---------------------------------------------------------------------------
// The three application lifecycle calls.

interface LifecycleCall<T> {
  readonly rpc: PeerRpc;
  /** The request as the generated encoder writes it. */
  readonly request: Bytes;
  /** Brings the session to the state that the call needs, in full replies. */
  readonly prepare?: (client: BriosaClient) => Promise<unknown>;
  readonly invoke: (client: BriosaClient) => Promise<T>;
}

function knownApplication(client: BriosaClient): Promise<unknown> {
  peer.reply('GetSpatialAnalyzerState', ld(1, appA, appB));
  return client.getSpatialAnalyzerState();
}

/** A known SDK generation 7 that is ready for MP work. */
function knownSdk(client: BriosaClient): Promise<unknown> {
  peer.reply('GetSpatialAnalyzerSdkState', wholeSdk);
  return client.getSpatialAnalyzerSdkState();
}

// LaunchSpatialAnalyzerRequest: start_minimized = 3.
// CloseOwnedSpatialAnalyzerRequest: expected_application_generation = 1.
const applicationCalls: readonly LifecycleCall<SpatialAnalyzerLifecycleState>[] =
  [
    {
      rpc: 'GetSpatialAnalyzerState',
      request: [],
      invoke: (client) => client.getSpatialAnalyzerState(),
    },
    {
      rpc: 'LaunchSpatialAnalyzer',
      request: num(3, 1),
      invoke: (client) =>
        client.launchSpatialAnalyzer({ startMinimized: true }),
    },
    {
      rpc: 'CloseOwnedSpatialAnalyzer',
      request: num(1, 5),
      prepare: knownApplication,
      invoke: (client) => client.closeOwnedSpatialAnalyzer(),
    },
  ];

const applicationCases: readonly (readonly [
  string,
  Bytes,
  SpatialAnalyzerLifecycleState,
])[] = [
  ['in one message', ld(1, appA, appB), appExpected],
  ['split, the revision first', [...ld(1, appA), ...ld(1, appB)], appExpected],
  ['split, the ownership first', [...ld(1, appB), ...ld(1, appA)], appExpected],
  [
    'with an empty later occurrence',
    [...ld(1, appA, appB), ...ld(1)],
    appExpected,
  ],
  [
    'with explicit later values',
    [...ld(1, appA, appB), ...ld(1, num(1, 0), num(2, 1), str(5, ''))],
    {
      ...appExpected,
      stateRevision: 0n,
      applicationState: 'notRunning',
      diagnosticCode: '',
    },
  ],
  [
    'with a leading U+FEFF in the diagnostic, in one message',
    ld(1, appA, num(3, 3), num(4, 5), str(5, '\uFEFFlaunched-by-server')),
    { ...appExpected, diagnosticCode: '\uFEFFlaunched-by-server' },
  ],
  [
    'with a leading U+FEFF in the diagnostic, split',
    [...ld(1, str(5, '\uFEFFd'), appA), ...ld(1, num(3, 3), num(4, 5))],
    { ...appExpected, diagnosticCode: '\uFEFFd' },
  ],
];

for (const call of applicationCalls) {
  for (const [shape, bytes, expected] of applicationCases) {
    void test(`${call.rpc} keeps the application state ${shape}`, async () => {
      await withClient(async (client) => {
        await call.prepare?.(client);
        const state = succeeded(
          await outcomeOf(
            call.rpc,
            bytes,
            () => call.invoke(client),
            call.request,
          ),
        );
        assert.deepEqual(state, expected);
      });
    });
  }
}

// ---------------------------------------------------------------------------
// The six SDK lifecycle calls, including reconnect.

// Connect, Reconnect, Stop and Recover requests: expected_sdk_generation = 1.
// RecoverSpatialAnalyzerSdkRequest: mode = 2 (1 replaces without replay).
const sdkCalls: readonly LifecycleCall<SpatialAnalyzerSdkLifecycleState>[] = [
  {
    rpc: 'GetSpatialAnalyzerSdkState',
    request: [],
    invoke: (client) => client.getSpatialAnalyzerSdkState(),
  },
  {
    rpc: 'StartSpatialAnalyzerSdk',
    request: [],
    invoke: (client) => client.startSpatialAnalyzerSdk(),
  },
  {
    rpc: 'ConnectToSpatialAnalyzer',
    request: num(1, 7),
    prepare: knownSdk,
    invoke: (client) => client.connectToSpatialAnalyzer(),
  },
  {
    rpc: 'ReconnectToSpatialAnalyzer',
    request: num(1, 7),
    prepare: knownSdk,
    invoke: (client) => client.reconnectToSpatialAnalyzer(),
  },
  {
    rpc: 'StopSpatialAnalyzerSdk',
    request: num(1, 7),
    prepare: knownSdk,
    invoke: (client) => client.stopSpatialAnalyzerSdk(),
  },
  {
    rpc: 'RecoverSpatialAnalyzerSdk',
    request: [...num(1, 7), ...num(2, 1)],
    prepare: knownSdk,
    invoke: (client) =>
      client.recoverSpatialAnalyzerSdk('replaceWithoutReplay'),
  },
];

const sdkCases: readonly (readonly [
  string,
  Bytes,
  SpatialAnalyzerSdkLifecycleState,
])[] = [
  ['in one message', wholeSdk, sdkExpected],
  [
    'split, the incident in the first of two states',
    [...ld(1, sdkA, incident(incidentA, incidentB)), ...ld(1, sdkB)],
    sdkExpected,
  ],
  [
    'split, the incident in the second of two states',
    [...ld(1, sdkB), ...ld(1, incident(incidentA, incidentB), sdkA)],
    sdkExpected,
  ],
  [
    'split, the incident itself split across the two states',
    [...ld(1, sdkA, incident(incidentA)), ...ld(1, incident(incidentB), sdkB)],
    sdkExpected,
  ],
  [
    'with the incident split inside one state',
    ld(1, incident(incidentB), sdkA, sdkB, incident(incidentA)),
    sdkExpected,
  ],
  ['with an empty later state', [...wholeSdk, ...ld(1)], sdkExpected],
  [
    'with an empty later incident',
    [...ld(1, sdkA, incident(incidentA, incidentB), sdkB, incident())],
    sdkExpected,
  ],
  [
    'with explicit later values',
    [...wholeSdk, ...ld(1, num(1, 0), num(7, 0), str(10, ''))],
    {
      ...sdkExpected,
      stateRevision: 0n,
      readyForMp: false,
      diagnosticCode: '',
    },
  ],
  [
    'with a leading U+FEFF in the incident operation, in one message',
    ld(
      1,
      sdkA,
      incident(
        incidentA,
        num(3, 2),
        str(4, '\uFEFFfile_operations.get_working_directory'),
        str(5, 'worker-watchdog-expired'),
      ),
      sdkB,
    ),
    {
      ...sdkExpected,
      lastIncident: {
        ...sdkExpected.lastIncident!,
        operationId: '\uFEFFfile_operations.get_working_directory',
      },
    },
  ],
];

for (const call of sdkCalls) {
  for (const [shape, bytes, expected] of sdkCases) {
    void test(`${call.rpc} keeps the SDK state ${shape}`, async () => {
      await withClient(async (client) => {
        await call.prepare?.(client);
        const state = succeeded(
          await outcomeOf(
            call.rpc,
            bytes,
            () => call.invoke(client),
            call.request,
          ),
        );
        assert.deepEqual(state, expected);
      });
    });
  }
}

void test('a default startup reads every split reply in full and admits MP work', async () => {
  const runningA = [...num(1, 10), ...num(2, 3), ...num(3, 7)];
  const runningB = [...num(5, 1), ...num(6, 1), ...num(8, 1)];
  peer.reply('GetServerInfo', [
    ...contract(major(4)),
    ...version(versionB),
    ...bounds(boundsB, host(unbounded)),
    ...version(versionA),
    ...infoTail,
    ...contract(revision(1)),
    ...bounds(boundsA),
  ]);
  peer.reply('ListCapabilities', [
    ...listingHead,
    ...operation(workingDirectory),
    ...listingTail,
  ]);
  peer.reply('StartSpatialAnalyzerSdk', [
    ...ld(1, runningA),
    ...ld(1, runningB),
  ]);
  peer.reply('LaunchSpatialAnalyzer', [...ld(1, appB), ...ld(1, appA)]);
  peer.reply('ConnectToSpatialAnalyzer', [
    ...ld(1, sdkA, incident(incidentA, incidentB)),
    ...ld(1, sdkB),
  ]);
  const client = peer.createClient();
  try {
    await client.start();
    assert.deepEqual(peer.calls, [
      { rpc: 'GetServerInfo', request: [] },
      { rpc: 'ListCapabilities', request: [] },
      { rpc: 'StartSpatialAnalyzerSdk', request: [] },
      { rpc: 'LaunchSpatialAnalyzer', request: [] },
      { rpc: 'ConnectToSpatialAnalyzer', request: num(1, 7) },
      { rpc: 'GetServerInfo', request: [] },
      { rpc: 'ListCapabilities', request: [] },
    ]);
    const snapshot = await client.getServerSnapshot();
    assert.deepEqual(view(snapshot), expectedSnapshot({ kind: 'unbounded' }));
    assert.deepEqual(await client.getSpatialAnalyzerState(), {
      stateRevision: 1n,
      applicationState: 'notRunning',
      ownership: 'none',
      applicationGeneration: null,
      diagnosticCode: null,
    });
    assert.equal(await getWorkingDirectory(client), String.raw`C:\W`);
  } finally {
    await client.stop();
  }
});

// ---------------------------------------------------------------------------
// Typed lifecycle failures.

const applicationErrorTrailer = 'briosa-spatial-analyzer-lifecycle-error-bin';
const sdkErrorTrailer = 'briosa-spatial-analyzer-sdk-lifecycle-error-bin';
const operationErrorTrailer = 'briosa-operation-error-bin';
const failure = (key: string, trailer: Bytes): PeerReply => ({
  code: status.FAILED_PRECONDITION,
  trailers: { [key]: trailer },
});

// SpatialAnalyzerLifecycleError and SpatialAnalyzerSdkLifecycleError:
// rpc = 1, kind = 2, diagnostic_code = 3, state = 4,
// recovery_guidance = 5. Application kind 2 is a state conflict; SDK kind 16
// is a failed connection and 11 an identity mismatch. Guidance 2 refreshes
// the state and 6 recovers the SDK without replay.
const applicationError = (...states: readonly Bytes[]): number[] => [
  ...str(1, 'LaunchSpatialAnalyzer'),
  ...num(2, 2),
  ...states[0]!,
  ...str(3, 'application-state-conflict'),
  ...states.slice(1).flat(),
  ...num(5, 2),
];
const applicationErrorCases: readonly (readonly [
  string,
  Bytes,
  string,
  SpatialAnalyzerLifecycleState,
])[] = [
  [
    'in one message',
    applicationError(ld(4, appA, appB)),
    'application-state-conflict',
    appExpected,
  ],
  [
    'with the state split, the revision first',
    applicationError(ld(4, appA), ld(4, appB)),
    'application-state-conflict',
    appExpected,
  ],
  [
    'with the state split, the ownership first',
    applicationError(ld(4, appB), ld(4, appA)),
    'application-state-conflict',
    appExpected,
  ],
  [
    'with an empty later state',
    applicationError(ld(4, appA, appB), ld(4)),
    'application-state-conflict',
    appExpected,
  ],
  [
    'with a leading U+FEFF in the diagnostic',
    [
      ...str(3, '\uFEFFapplication-state-conflict'),
      ...num(2, 2),
      ...ld(4, appA),
      ...num(5, 2),
      ...ld(4, appB),
    ],
    '\uFEFFapplication-state-conflict',
    appExpected,
  ],
];

for (const [shape, trailer, diagnosticCode, state] of applicationErrorCases) {
  void test(`an application lifecycle failure ${shape} keeps its state and guidance`, async () => {
    await withClient(async (client) => {
      const outcome = await outcomeOf(
        'LaunchSpatialAnalyzer',
        failure(applicationErrorTrailer, trailer),
        () => client.launchSpatialAnalyzer({ startMinimized: true }),
        num(3, 1),
      );
      const error = outcome.error;
      assert.ok(error instanceof BriosaSpatialAnalyzerError, inspect(error));
      assert.equal(error.kind, 'stateConflict');
      assert.equal(error.diagnosticCode, diagnosticCode);
      assert.equal(error.recoveryGuidance, 'refreshState');
      assert.deepEqual(error.state, state);
    });
  });
}

const sdkError = (kind: number, ...content: readonly Bytes[]): number[] => [
  ...str(1, 'ConnectToSpatialAnalyzer'),
  ...num(2, kind),
  ...str(3, 'sdk-connection-failed'),
  ...content.flat(),
  ...num(5, 6),
];
const sdkErrorCases: readonly (readonly [string, Bytes])[] = [
  [
    'in one message',
    sdkError(16, ld(4, sdkA, incident(incidentA, incidentB), sdkB)),
  ],
  [
    'with the incident in the first of two states',
    sdkError(16, ld(4, sdkA, incident(incidentA, incidentB)), ld(4, sdkB)),
  ],
  [
    'with the incident in the second of two states',
    sdkError(16, ld(4, sdkB), ld(4, sdkA, incident(incidentA, incidentB))),
  ],
  [
    'with the incident split across the two states',
    sdkError(
      16,
      ld(4, sdkA, incident(incidentB)),
      ld(4, incident(incidentA), sdkB),
    ),
  ],
  [
    'with an empty later state and incident',
    sdkError(
      16,
      ld(4, sdkA, incident(incidentA, incidentB), sdkB),
      ld(4, incident()),
      ld(4),
    ),
  ],
  [
    'with the incident split inside one state',
    sdkError(16, ld(4, incident(incidentB), sdkA, sdkB, incident(incidentA))),
  ],
];

for (const [shape, trailer] of sdkErrorCases) {
  void test(`an SDK lifecycle failure ${shape} keeps its incident and guidance`, async () => {
    await withClient(async (client) => {
      await knownSdk(client);
      const outcome = await outcomeOf(
        'ConnectToSpatialAnalyzer',
        failure(sdkErrorTrailer, trailer),
        () => client.connectToSpatialAnalyzer(),
        num(1, 7),
      );
      const error = outcome.error;
      assert.ok(error instanceof BriosaSpatialAnalyzerSdkError, inspect(error));
      assert.equal(error.kind, 'sdkConnectionFailed');
      assert.equal(error.diagnosticCode, 'sdk-connection-failed');
      assert.equal(error.recoveryGuidance, 'recoverSdkWithoutReplay');
      assert.deepEqual(error.state, sdkExpected);
      // The failure is final: no reconnect, recovery or retry follows.
      assert.deepEqual(peer.rpcs(), ['ConnectToSpatialAnalyzer']);
    });
  });
}

for (const [shape, trailer] of [
  ['in one message', sdkError(11, ld(4, sdkA, sdkB))],
  ['with a split state', sdkError(11, ld(4, sdkA), ld(4, sdkB))],
] as const) {
  void test(`an SDK identity mismatch ${shape} is a compatibility refusal`, async () => {
    await withClient(async (client) => {
      await knownSdk(client);
      const outcome = await outcomeOf(
        'ConnectToSpatialAnalyzer',
        failure(sdkErrorTrailer, trailer),
        () => client.connectToSpatialAnalyzer(),
        num(1, 7),
      );
      assert.ok(
        outcome.error instanceof BriosaCompatibilityError,
        inspect(outcome.error),
      );
      assert.equal(outcome.error.diagnosticCode, 'sdk-connection-failed');
    });
  });
}

// ---------------------------------------------------------------------------
// Typed MP failures (OperationError) on Get Working Directory.

// OperationError: operation_id = 1, kind = 2 (13 is a policy denial, 10 an
// MP failure), diagnostic_code = 3, worker_generation = 5,
// mp_execution = 6, execution_disposition = 7, recovery_guidance = 8,
// replay_guidance = 9, replay_safety = 10, policy_denial = 11,
// request_validation = 12. RequestValidationDetails: field_path = 1,
// constraint = 2. MpExecutionDetails: state = 1 (3 is failed),
// mp_result_code = 2, output_retrievals = 3. OutputRetrievalDetails:
// field_name = 1, state = 2 (3 is failed), diagnostic_code = 3.
const operationId = 'file_operations.get_working_directory';
const deniedHeadFields = [
  ...str(1, operationId),
  ...num(2, 13),
  ...str(3, 'operation-policy-denied'),
];
// Not started (1), no recovery (1), do not replay (1), safe (1).
const deniedTail = [...num(7, 1), ...num(8, 1), ...num(9, 1), ...num(10, 1)];
const validationA = str(1, 'options.show_results_dialog');
const validationB = num(2, 1);

const observed = (error: BriosaOperationError): object => ({
  operationId: error.operationId,
  kind: error.kind,
  diagnosticCode: error.diagnosticCode,
  executionDisposition: error.executionDisposition,
  recoveryGuidance: error.recoveryGuidance,
  replayGuidance: error.replayGuidance,
  replaySafety: error.replaySafety,
  completionUnknown: error.completionUnknown,
  reconciliationRequired: error.reconciliationRequired,
  mpExecution: error.mpExecution,
  policyDenial: error.policyDenial,
});
const denied = (policyDenial: PolicyDenialDetails): object => ({
  operationId,
  kind: 'policyDenied',
  diagnosticCode: 'operation-policy-denied',
  executionDisposition: 'notStarted',
  recoveryGuidance: 'none',
  replayGuidance: 'doNotReplay',
  replaySafety: 'safe',
  completionUnknown: false,
  reconciliationRequired: false,
  mpExecution: null,
  policyDenial,
});
const callerDenial: PolicyDenialDetails = {
  rule: 'unknown',
  deniedFlag: null,
  admissionProfile: null,
  requestOptionField: null,
  callerRule: 'callerFlag',
  callerAdmissionProfile: 'read-only',
  callerDeniedFlag: 'filesystemMetadata',
};

const failedRow = ld(
  3,
  str(1, 'directory'),
  num(2, 3),
  str(3, 'sdk-output-getter-refused'),
);
const failedState = [...num(1, 3), ...num(2, 1)];
// Started with an unknown outcome (2), worker replacement (3), reconcile
// before replay (3), unknown replay safety (3).
const mpFailure = (...content: readonly Bytes[]): number[] => [
  ...str(1, operationId),
  ...num(2, 10),
  ...str(3, 'mp-command-failed'),
  ...num(5, 3),
  ...content.flat(),
  ...num(7, 2),
  ...num(8, 3),
  ...num(9, 3),
  ...num(10, 3),
];
const mpFailed = {
  operationId,
  kind: 'mpFailure',
  diagnosticCode: 'mp-command-failed',
  executionDisposition: 'startedOutcomeUnknown',
  recoveryGuidance: 'workerReplacement',
  replayGuidance: 'reconcileBeforeReplay',
  replaySafety: 'unknown',
  completionUnknown: true,
  reconciliationRequired: true,
  mpExecution: {
    state: 'failed',
    mpResultCode: 1,
    outputRetrievals: [
      {
        fieldName: 'directory',
        state: 'failed',
        diagnosticCode: 'sdk-output-getter-refused',
      },
    ],
  },
  policyDenial: null,
};

const operationErrorCases: readonly (readonly [string, Bytes, object])[] = [
  [
    'a policy denial in one message',
    [...deniedHeadFields, ...deniedTail, ...ld(11, denialA, denialB)],
    denied(expectedDenial),
  ],
  [
    'a policy denial split, the rule first',
    [
      ...ld(11, denialA),
      ...deniedHeadFields,
      ...deniedTail,
      ...ld(11, denialB),
    ],
    denied(expectedDenial),
  ],
  [
    'a policy denial split, the profile first',
    [
      ...deniedHeadFields,
      ...ld(11, denialB),
      ...deniedTail,
      ...ld(11, denialA),
    ],
    denied(expectedDenial),
  ],
  [
    'a policy denial with an empty later occurrence',
    [
      ...deniedHeadFields,
      ...ld(11, denialA, denialB),
      ...deniedTail,
      ...ld(11),
    ],
    denied(expectedDenial),
  ],
  [
    'a caller denial split into rule and caller details',
    [
      ...deniedHeadFields,
      ...ld(11, num(1, 7)),
      ...deniedTail,
      ...ld(11, str(5, 'read-only'), str(6, 'filesystem_metadata')),
    ],
    denied(callerDenial),
  ],
  [
    'a policy denial with a split request validation',
    [
      ...ld(12, validationA),
      ...deniedHeadFields,
      ...ld(11, denialA),
      ...deniedTail,
      ...ld(12, validationB),
      ...ld(11, denialB),
    ],
    denied(expectedDenial),
  ],
  [
    'a policy denial with a leading U+FEFF in its text',
    [
      ...str(1, `\uFEFF${operationId}`),
      ...num(2, 13),
      ...str(3, '\uFEFFoperation-policy-denied'),
      ...deniedTail,
      ...ld(11, denialA, str(4, '\uFEFFstandard')),
      ...ld(11, str(3, 'show_results_dialog')),
    ],
    {
      ...denied({ ...expectedDenial, admissionProfile: '\uFEFFstandard' }),
      operationId: `\uFEFF${operationId}`,
      diagnosticCode: '\uFEFFoperation-policy-denied',
    },
  ],
  [
    'an MP failure in one message',
    mpFailure(ld(6, failedState, failedRow)),
    mpFailed,
  ],
  [
    'an MP failure with split execution details and request validation',
    mpFailure(
      ld(6, failedRow),
      ld(12, validationB),
      ld(6, failedState),
      ld(12, validationA),
    ),
    mpFailed,
  ],
];

for (const [shape, trailer, expected] of operationErrorCases) {
  void test(`a typed MP failure keeps ${shape} and is never replayed`, async () => {
    await withClient(async (client) => {
      await knownSdk(client);
      const outcome = await outcomeOf(
        'GetWorkingDirectory',
        failure(operationErrorTrailer, trailer),
        () => getWorkingDirectory(client),
      );
      const error = outcome.error;
      assert.ok(error instanceof BriosaOperationError, inspect(error));
      assert.deepEqual(observed(error), expected);
      // Request validation stays outside the public error.
      assert.equal('requestValidation' in error, false);
      const next = await outcomeOf('GetWorkingDirectory', directoryReply, () =>
        getWorkingDirectory(client),
      );
      assert.equal(succeeded(next), String.raw`C:\W`);
    });
  });
}

// ---------------------------------------------------------------------------
// Incomplete nested data is refused without a fabricated value. In each
// split case the joined occurrences would decode, so a decoder that borrowed
// bytes across occurrences would accept them. In each whole case a nested
// field runs past its message into bytes that would complete it.

const applicationText = utf8('launched-by-server');
const overrun = utf8('x'.repeat(20));
const malformedApplication: readonly (readonly [string, Bytes])[] = [
  [
    'a diagnostic longer than its state occurrence',
    [...ld(1, appA, [0x2a, applicationText.length]), ...ld(1, applicationText)],
  ],
  [
    'a diagnostic that runs past its state into the reply',
    [...ld(1, appA, [0x2a, overrun.length]), ...overrun],
  ],
];
for (const [shape, bytes] of malformedApplication) {
  void test(`GetSpatialAnalyzerState refuses ${shape}, then keeps working`, async () => {
    await withClient(async (client) => {
      const outcome = await outcomeOf('GetSpatialAnalyzerState', bytes, () =>
        client.getSpatialAnalyzerState(),
      );
      assert.ok(
        outcome.error instanceof BriosaTransportError,
        inspect(outcome),
      );
      assert.equal(outcome.error.diagnosticCode, 'transport-internal');
      const next = await outcomeOf(
        'GetSpatialAnalyzerState',
        ld(1, appA, appB),
        () => client.getSpatialAnalyzerState(),
      );
      assert.deepEqual(succeeded(next), appExpected);
    });
  });
}

const incidentBytes = [...incidentA, ...incidentB];
const malformedSdk: readonly (readonly [string, Bytes])[] = [
  [
    'an incident longer than its state occurrence',
    [
      ...ld(1, sdkA, sdkB, [0x4a, incidentBytes.length]),
      ...ld(1, incidentBytes),
    ],
  ],
  [
    'an incident that runs past its state into the reply',
    [...ld(1, sdkA, sdkB, [0x4a, incidentBytes.length]), ...incidentBytes],
  ],
  [
    'an incident operation longer than its incident occurrence',
    ld(
      1,
      sdkA,
      sdkB,
      incident(incidentA, [0x22, operationId.length]),
      incident(utf8(operationId)),
    ),
  ],
];
for (const [shape, bytes] of malformedSdk) {
  void test(`GetSpatialAnalyzerSdkState refuses ${shape}, then keeps working`, async () => {
    await withClient(async (client) => {
      const outcome = await outcomeOf('GetSpatialAnalyzerSdkState', bytes, () =>
        client.getSpatialAnalyzerSdkState(),
      );
      assert.ok(
        outcome.error instanceof BriosaTransportError,
        inspect(outcome),
      );
      assert.equal(outcome.error.diagnosticCode, 'transport-internal');
      const next = await outcomeOf('GetSpatialAnalyzerSdkState', wholeSdk, () =>
        client.getSpatialAnalyzerSdkState(),
      );
      assert.deepEqual(succeeded(next), sdkExpected);
    });
  });
}

const profileText = utf8('standard');
void test('ListCapabilities keeps packed and unpacked risk flags in order', async () => {
  await withClient(async (client) => {
    const outcome = await outcomeOf(
      'ListCapabilities',
      [
        ...listingHead,
        ...operation(
          workingDirectory,
          ld(8),
          ld(8, [3], varint(150)),
          num(8, 10),
          ld(8, [3, 1]),
        ),
        ...listingTail,
      ],
      () => client.listCapabilities(),
    );
    assert.deepEqual(succeeded(outcome).operations, [
      {
        ...workingDirectoryCapability,
        riskFlags: [
          'filesystemWrite',
          'unknown',
          'interactiveUi',
          'filesystemMetadata',
        ],
      },
    ]);
  });
});

const malformedListing: readonly (readonly [string, Bytes])[] = [
  [
    'a packed risk flag that runs into the next field',
    [
      ...listingHead,
      ...operation(workingDirectory, ld(8, [3, 0x80]), ld(13)),
      ...listingTail,
    ],
  ],
  [
    'a packed risk flag that runs into the next list',
    [
      ...listingHead,
      ...operation(workingDirectory, ld(8, [0x80]), ld(8)),
      ...listingTail,
    ],
  ],
  [
    "an operation's denial longer than its occurrence",
    [
      ...listingHead,
      ...operation(
        deniedHead,
        ld(12, denialA, [0x22, profileText.length]),
        ld(12, profileText),
      ),
      ...listingTail,
    ],
  ],
  [
    "an option's denial that runs past its option",
    [
      ...listingHead,
      ...operation(
        deniedHead,
        ld(13, ld(1, optionHeadA, ld(7, num(1, 2), [0x12, 14]))),
        utf8('interactive_ui'),
      ),
      ...listingTail,
    ],
  ],
];
for (const [shape, bytes] of malformedListing) {
  void test(`ListCapabilities refuses ${shape}, then keeps working`, async () => {
    await withClient(async (client) => {
      const outcome = await outcomeOf(
        'ListCapabilities',
        bytes,
        () => client.listCapabilities({ includeDenied: true }),
        num(1, 1),
      );
      assert.ok(
        outcome.error instanceof BriosaTransportError,
        inspect(outcome),
      );
      assert.equal(outcome.error.diagnosticCode, 'transport-internal');
      const next = await outcomeOf('ListCapabilities', wholeListing, () =>
        client.listCapabilities(),
      );
      assert.deepEqual(succeeded(next).operations, [
        workingDirectoryCapability,
      ]);
    });
  });
}

// The unbounded case claims four more bytes than it holds: exactly the
// finite case after it, which a decoder that read past the case would skip.
const malformedInfo: readonly (readonly [string, Bytes])[] = [
  [
    'an unbounded wait whose content runs into the next case',
    [
      ...version(versionA, versionB),
      ...contract(major(4), revision(1)),
      ...bounds(allBounds, host(ld(2, [0x0a, 4]), finite(105_000))),
      ...infoTail,
    ],
  ],
  [
    'a contract revision longer than its occurrence',
    [
      ...version(versionA, versionB),
      ...contract(major(4), [0x10, 0x81]),
      ...contract([0x00]),
      ...infoTail,
    ],
  ],
];
for (const [shape, bytes] of malformedInfo) {
  void test(`startup refuses server information with ${shape}`, async () => {
    peer.reply('GetServerInfo', bytes);
    const client = peer.createClient();
    try {
      const error = await client.start().then(
        () => assert.fail('startup succeeded'),
        (cause: unknown) => cause,
      );
      assert.ok(error instanceof BriosaTransportError, inspect(error));
      assert.equal(error.diagnosticCode, 'transport-internal');
      // Discovery is never repeated after an invalid reply.
      assert.deepEqual(peer.rpcs(), ['GetServerInfo']);
    } finally {
      await client.stop();
    }
  });
}

const malformedLifecycleFailures: readonly (readonly [string, Bytes])[] = [
  [
    'an incident that runs past its state into the trailer',
    [
      ...str(1, 'ConnectToSpatialAnalyzer'),
      ...num(2, 16),
      ...str(3, 'sdk-connection-failed'),
      ...ld(4, sdkA, sdkB, [0x4a, incidentA.length]),
      ...incidentA,
      ...num(5, 6),
    ],
  ],
  [
    'a state longer than its occurrence',
    sdkError(16, ld(4, sdkA, [0x52, 9]), ld(4, utf8('sdk-ready'))),
  ],
];
for (const [shape, trailer] of malformedLifecycleFailures) {
  void test(`an SDK lifecycle failure with ${shape} is malformed`, async () => {
    await withClient(async (client) => {
      await knownSdk(client);
      const outcome = await outcomeOf(
        'ConnectToSpatialAnalyzer',
        failure(sdkErrorTrailer, trailer),
        () => client.connectToSpatialAnalyzer(),
        num(1, 7),
      );
      assert.ok(
        outcome.error instanceof BriosaProtocolError,
        inspect(outcome.error),
      );
      assert.equal(outcome.error.diagnosticCode, 'typed-error-malformed');
    });
  });
}

void test('an application lifecycle failure with a state longer than its occurrence is malformed', async () => {
  await withClient(async (client) => {
    const outcome = await outcomeOf(
      'LaunchSpatialAnalyzer',
      failure(
        applicationErrorTrailer,
        applicationError(
          ld(4, appA, [0x2a, applicationText.length]),
          ld(4, applicationText),
        ),
      ),
      () => client.launchSpatialAnalyzer({ startMinimized: true }),
      num(3, 1),
    );
    assert.ok(
      outcome.error instanceof BriosaProtocolError,
      inspect(outcome.error),
    );
    assert.equal(outcome.error.diagnosticCode, 'typed-error-malformed');
  });
});

const malformedOperationErrors: readonly (readonly [string, Bytes])[] = [
  [
    'a denial that runs past its occurrence into the trailer',
    [
      ...deniedHeadFields,
      ...deniedTail,
      ...ld(11, denialA, [0x22, profileText.length]),
      ...profileText,
    ],
  ],
  [
    'a denial longer than its occurrence',
    [
      ...deniedHeadFields,
      ...ld(11, denialA, [0x22, profileText.length]),
      ...deniedTail,
      ...ld(11, profileText),
    ],
  ],
];
for (const [shape, trailer] of malformedOperationErrors) {
  void test(`a typed MP failure with ${shape} is malformed and never replayed`, async () => {
    await withClient(async (client) => {
      await knownSdk(client);
      const outcome = await outcomeOf(
        'GetWorkingDirectory',
        failure(operationErrorTrailer, trailer),
        () => getWorkingDirectory(client),
      );
      assert.ok(
        outcome.error instanceof BriosaTransportError,
        inspect(outcome.error),
      );
      assert.equal(outcome.error.diagnosticCode, 'typed-error-malformed');
    });
  });
}

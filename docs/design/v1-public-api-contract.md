# Briosa JavaScript/TypeScript v1 public API contract

- Status: Accepted design target
- Last reviewed: 2026-08-12
- Scope: The target-specific Briosa Node.js packages
- Implementation status: Lifecycle foundation conforming; MP surface expanding

## Authority and scope

This document records only the language-specific decisions for the Briosa
JavaScript/TypeScript v1 API. It is normative for the package's handwritten
TypeScript facade, but it is not a second copy of Briosa's shared behavior.

All first-party clients must follow the
[shared client behavioral contract](https://github.com/spatialanalyzer/briosa/blob/main/docs/architecture/client-library-behavioral-contract.md).
That contract owns common lifecycle, readiness, compatibility, capability,
presence, default, failure, cancellation, recovery, replay, ownership, and
conformance behavior. The public protocol and server remain authoritative for
MP command semantics. If either source is ambiguous, resolve the ambiguity in
`spatialanalyzer/briosa`; do not invent JavaScript-only shared policy here.

The language split was established in
[Discussion #6](https://github.com/orgs/spatialanalyzer/discussions/6). The
[JavaScript/TypeScript review](https://github.com/orgs/spatialanalyzer/discussions/6#discussioncomment-17926469)
accepted the choices below after reviewing all 26 rules in the original .NET
proposal.

The current `0.1.1` package remains pre-v1. Its lifecycle foundation now follows
this contract, while the MP command surface will expand through subsequent
vertical slices.

The initial exact-target package is
`@spatialanalyzer/briosa-2026.1.0529.7`. Future SA targets use distinct package
names while retaining release-neutral exported Briosa names. npm aliases can
give several targets distinct local import specifiers when one application
needs them in the same dependency graph.

## Accepted JavaScript/TypeScript rules

### Public command surface

Every MP command is one named, module-level function exported from the package
root. Its first argument is an explicit, long-lived `BriosaClient` handle:

```ts
await getWorkingDirectory(client);
await getWorkingFrameProperties(client, { signal });
```

MP categories may organize source and documentation, but they do not appear in
the ordinary call path. `BriosaClient` owns lifecycle and generation state; it
does not duplicate MP commands as methods.

The public facade, domain values, command inputs, results, discovery values,
and errors are handwritten. Standard protobuf and gRPC generation supplies the
private transport implementation only. The package has no supported raw
generated export path.

### Construction and lifecycle expression

The only supported construction path is a synchronous factory returning an
opaque public interface:

```ts
const client = createBriosaClient(options);
```

The concrete implementation is private and cannot be directly constructed or
subclassed. There is no package-global default client. Configuration is
effectively immutable after construction, and the handle is not promised to be
structured-cloneable or transferable between Node.js worker threads.

Shared startup and cleanup behavior is expressed as lifecycle methods on the
handle:

```ts
const client = createBriosaClient(options);
await client.start();

try {
  await getWorkingDirectory(client);
} finally {
  await client.stop();
}
```

`stop()` is asynchronous and leaves the long-lived handle reusable for a later
`start()`. `Symbol.asyncDispose` delegates to the same stop behavior as a
JavaScript resource-management convenience; it does not introduce another MP
command surface.

The handle supports overlapping asynchronous calls within one JavaScript realm.
It promises neither implicit call ordering nor SpatialAnalyzer parallelism.
Callers that depend on order await commands sequentially.

An explicit `executablePath` pin always has `portable` scope, even inside a
store. Include `portable` in `allowedScopes` for a path pin. To select a store
installation with its registered scope, pin its `installationId`.

If the owned server exits during startup, code 2 reports
`server-configuration-invalid` and code 3 reports `server-endpoint-bind-failed`.
Other early exits report `server-process-exited`. Older servers may use this
fallback for bind failures. A single logging size override is checked by the
server against its other effective limit.

### Startup and lifecycle time budgets

`BriosaStartOptions.startupTimeoutMs` is one overall budget for the whole
`start()`, whichever phases are selected. When the caller sets it, that value is
the budget, including an explicit 120000. When the caller omits it, the budget
is 120000 (two minutes), and with Server 0.10.1 and later Client 0.5.1 sizes it
from the server's published startup allowance, as described below. When it
expires, `start()` rejects with `BriosaStartupError` and diagnostic
`startup-timeout`, whichever phase it interrupts, including an RPC in flight.
Aborting the `signal` passed to `start()` only stops that caller from waiting and
rejects with `BriosaCallAbortedError`; the start continues until it completes or
its budget expires.

The default follows the server's default lifecycle bounds
([spatialanalyzer/briosa#298](https://github.com/spatialanalyzer/briosa/pull/298),
[#315](https://github.com/spatialanalyzer/briosa/pull/315)) for the ordinary
start:

| Startup phase                                  | Server bound (default)                                                                                                                                                                                            | Worst case until the server answers         |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Launch the owned server and wait for discovery | none; server host startup                                                                                                                                                                                         | a few seconds                               |
| Start the SDK                                  | `Briosa:Worker:StartupTimeout` (10 s), then 5 s cleanup on failure                                                                                                                                                | 10 s (15 s on failure)                      |
| Launch SpatialAnalyzer                         | `Briosa:SpatialAnalyzer:ApplicationStartupTimeout` (30 s)                                                                                                                                                         | 30 s                                        |
| Connect and prove readiness                    | ConnectEx and the application association, each under `Briosa:Worker:StartupTimeout` (10 s); the readiness probe under `Briosa:Worker:ReadinessProbeTimeout` (30 s); a 5 s liveness check; 5 s cleanup on failure | 55 s (60 s on failure)                      |
| Total                                          |                                                                                                                                                                                                                   | 95 s to readiness, 100 s to a typed failure |

Two minutes leaves 20 seconds for server host startup, process observation,
installation discovery, and round trips. Attaching to a running SpatialAnalyzer
skips the 30-second launch. A heavily loaded machine can slow process
observation further until
[spatialanalyzer/briosa#317](https://github.com/spatialanalyzer/briosa/issues/317)
lands.

Every server that Client 0.5.x works with (Server 0.10.0, 0.10.1, 0.10.2,
0.11.0, 0.12.0, and 0.13.0) contains these bounds.

#### Budget sized from published lifecycle bounds

Server 0.10.1 and later publish the server side of the sizing rule below,
computed from their effective settings, in the server snapshot's
`lifecycleBounds`. When the caller omits `startupTimeoutMs`, Client 0.5.1 and
later follow the shared
[startup budget rule](https://github.com/spatialanalyzer/briosa/blob/main/docs/architecture/client-library-behavioral-contract.md#startup-budget-from-published-lifecycle-bounds):

1. The client reads one monotonic start instant, `t0`, when `start()` begins,
   before it launches the server, and arms the deadline at `t0 + 120 s`.
2. Once, when the first server snapshot passes the identity checks, it picks
   the allowance for the selected phases: `startupWithLaunchMs` for Start SDK,
   Launch, and Connect; `startupWithoutLaunchMs` for Start SDK and Connect;
   `startSdkMs + launchSpatialAnalyzerMs` for Start SDK and Launch;
   `startSdkMs` or `launchSpatialAnalyzerMs` for either alone. With no server
   phase, or when any allowance the selection needs is unavailable, the
   deadline stays; a partial budget is never summed.
3. The new deadline is `t0 + max(120 s, allowance + 20 s)`, so time already
   spent counts and the budget never shrinks. If the startup has already
   reached its deadline, it is not extended, no further phase starts, and
   `start()` rejects with `startup-timeout`. If the remaining delay is longer
   than a Node.js timer can arm (2,147,483,647 ms), the deadline stays.
   Whenever the server published lifecycle bounds, whether or not an allowance
   was adopted and including an explicit budget, the client also reads the
   clock immediately before it submits each later startup request, after the
   request is built, including between the two discovery requests of the
   post-Connect snapshot, and before it publishes readiness. A startup at or
   past its deadline then ends with `startup-timeout` and submits nothing more,
   even if the timer has not run yet. A step that fails at or past the deadline
   is reported as `startup-timeout`, with its own failure as the `cause`; one
   that fails earlier keeps its own error. The generation admits MP commands
   only once the startup has published readiness, so a startup that timed out
   never admits them; stop the client before starting again.
4. The client replaces only the timer of the startup's one abort signal; it
   never restarts the startup. The post-Connect snapshot never changes the
   budget, the caller's `signal` stays independent, and individual lifecycle
   calls still carry no deadline.

Against Server 0.10.0, which publishes no lifecycle bounds, an omitted budget
stays at the fixed two minutes, as in Client 0.5.0.

When the lifecycle bounds of a Server 0.10.0 are raised, or when a caller sets
its own budget, size the client budget to at
least three times `StartupTimeout`, plus `ReadinessProbeTimeout`, plus
`ApplicationStartupTimeout` when launching, plus 10 s, plus a margin. For
example, a server `StartupTimeout` of 30 s and `ReadinessProbeTimeout` of 60 s
with the default 30 s application startup need at least 90 + 60 + 30 + 10 =
190 s, or 210 s (3.5 minutes) with the 20-second margin.

Lifecycle methods take only an optional `signal`. The client adds no per-call
lifecycle deadline, and `commandTimeoutMs` applies only to MP commands.

When a caller stops waiting during an SDK start, connection, reconnection, or
recovery, or during a SpatialAnalyzer launch, the server finishes an exchange it
has already accepted under its own bounds
([spatialanalyzer/briosa#315](https://github.com/spatialanalyzer/briosa/pull/315),
[#356](https://github.com/spatialanalyzer/briosa/pull/356)), whether the caller
stopped waiting through the startup budget or an aborted signal. A request the
server had not accepted yet changes nothing. Either way, the caller sees only its
own `BriosaCallAbortedError` and no invented outcome, and the client never
retries. A startup the client abandoned may still produce a running or ready
generation, so refresh SDK or application state before deciding what to do next.

While the accepted exchange runs, another lifecycle call fails with
`BriosaSpatialAnalyzerSdkError` (or `BriosaSpatialAnalyzerError` for the
application), kind `stateConflict`, diagnostic
`sdk-lifecycle-transition-in-progress` (or
`application-lifecycle-transition-in-progress`), and guidance `refreshState`:
refresh state and retry later. Stop a generation you own only after the
transition has ended. The `lifecycle-cancellation` conformance scenario checks
this sequence for Connect. A lifecycle failure detail that reports the caller's
own interruption carries the kind `callerCancelled` or `callerDeadlineExceeded`,
never `stateConflict`; a remote caller rarely receives one, because gRPC
delivers no response after a cancellation or deadline.

A per-call deadline, such as `AbortSignal.timeout(...)`, shorter than the
server's worst case for that call can stop the caller waiting before the
server's typed failure, lifecycle state, and recovery guidance arrive. Under the
default server configuration, use at least the deadlines below. Each is the
server's worst case to a typed answer, failure cleanup included, plus 5 s for
scheduling, transport, and an idle process observation. Allow more on a heavily
loaded machine.

| Call                            | Server worst case to a typed answer                                                                                                                                              | Minimum per-call deadline |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| Start the SDK                   | 15 s: the 10 s startup bound, then up to 5 s of worker cleanup on failure                                                                                                        | 20 s                      |
| Connect or reconnect            | 60 s: ConnectEx 10 s, readiness probe 30 s, application association 10 s, and liveness check 5 s, then up to 5 s of worker cleanup on failure; a process observation comes first | 65 s                      |
| Recover the SDK                 | 25 s: heartbeat drain 5 s, cleanup of the faulted worker 5 s, and replacement start 10 s, then up to 5 s of worker cleanup on failure                                            | 30 s                      |
| Launch SpatialAnalyzer          | 30 s: the application startup bound, after a process observation                                                                                                                 | 35 s                      |
| Close the owned SpatialAnalyzer | 30 s: the application shutdown bound, with up to two process observations                                                                                                        | 35 s                      |
| Stop the SDK                    | the execution budget of any in-flight MP command, then 15 s: heartbeat drain 5 s, stop exchange 5 s, and forced cleanup 5 s                                                      | that budget + 20 s        |

When the server's bounds are raised, add the increase: `StartupTimeout` counts
once for Start and Recover and twice for Connect, `ReadinessProbeTimeout` once
for Connect, and the application startup and shutdown bounds once for Launch and
Close.

### Denial detail, request options, and lifecycle bounds

Client 0.5.1 exposes, as handwritten values, what Server 0.10.1 and later add
to failures and discovery. Server 0.10.0 sends none of it; the values then
report "not available" and the client behaves as Client 0.5.0 does.

- `BriosaOperationError.policyDenial` is a `PolicyDenialDetails`: the denying
  `rule`, the `deniedFlag` as an `OperationRiskFlag`, the `admissionProfile`,
  and the `requestOptionField` the server attributed the denial to. It is
  present only on a `policyDenied` failure: null for every other kind, and when
  the server sent none. One helper maps the wire flag name to the risk
  flag, with `unknown` for a name the client does not know, at every site.
- Each `BriosaOperationCapability` carries the same `policyDenial` for a
  denied row, and `requestOptions`: null when the server did not describe
  options, `[]` when none apply, and otherwise each option's field name,
  effect, condition, enabling enum value names, omission, and its single-option
  admission and denial detail.
- `BriosaServerSnapshot.lifecycleBounds` gives each allowance in milliseconds,
  or null when it is absent or zero, and `hostGracefulShutdown` as
  `unavailable`, `finite`, or `unbounded`, read from the published case and
  never inferred from absence. `configuredSpatialAnalyzerInteractionMode` is
  the server's configuration, never SpatialAnalyzer's live mode, and `unknown`
  for an unreported or unrecognized value.

An unknown rule, effect, condition, omission, admission, or mode is unknown
metadata: it never fails discovery and never grants permission. When the
enclosing message decodes, absent, inconsistent, or unrecognized denial detail
never changes a failure's kind, disposition, or guidance, or a capability's
admission; an undecodable error trailer is still `typed-error-malformed`. The
client never checks a request against discovery. New members of existing
interfaces are optional in their types, so values written for Client 0.5.0
still type-check, and the client always sets them.

### Command and input names

Public command names are derived mechanically from exact MP names:

- preserve every word in order, including articles and prepositions;
- remove punctuation using one documented normalization algorithm;
- retain MP abbreviations;
- use conventional `lowerCamelCase`; and
- omit an `Async` suffix.

For example:

```text
Construct a Point in Working Coordinates
    -> constructAPointInWorkingCoordinates

Set (or construct) default collection
    -> setOrConstructDefaultCollection

Get i-th Collection Name
    -> getIthCollectionName
```

TSDoc records the exact MP command name. Reserved identifiers and real
normalization collisions receive the smallest deterministic, MP-recognizable
clarification and are covered by inventory tests.

Input property names preserve MP labels, order, and abbreviations as closely as
TypeScript permits, converted deterministically to `lowerCamelCase`. TSDoc
records the exact MP label for every property.

### Command inputs and caller controls

A command with MP inputs receives one handwritten readonly
`CommandNameInput` object containing all required and optional MP inputs:

```ts
export interface SetPointNotesInput {
  readonly pointName: CollectionObjectName;
  readonly notes: string;

  /** @defaultValue `true` */
  readonly append?: boolean;
}

await setPointNotes(client, { pointName, notes, append: true }, { signal });
```

A zero-input command omits the input object. Generated request messages never
appear in the consumer API.

Transport and asynchronous controls use a separate optional final
`BriosaCallOptions` argument:

```ts
export interface BriosaCallOptions {
  readonly signal?: AbortSignal;
  readonly onMpCompletion?: (completion: MpCompletion) => void;
}
```

`onMpCompletion` is a per-call control like the signal, not a callback form of
the operation. Starting with Client 0.5.0 and Server 0.10.0, the client checks
the MP completion of every successful call, whether or not a callback is
passed: the success must carry execution details with `succeeded` and MP code
2, or `partialSuccess` and MP code 4, and anything else rejects the call with
`BriosaProtocolError`
(`mp-completion-missing` or `mp-completion-invalid`). The callback is then
called once with the completion, `{ state: 'succeeded' | 'partialSuccess',
mpResultCode }`, before the outputs are mapped, so it reports the completion
even if output mapping fails. A partial success (MP code 4) did its work, so the
operation is never retried, and it resolves with its outputs when the server
retrieves all of them. Otherwise the call rejects with `BriosaOperationError`,
and the callback isn't called. The kind is `outputRetrievalFailure` when a
getter returned no usable value or the worker couldn't deliver the outputs, and
`sdkCallFaulted` when a getter threw; either way, `mpExecution` keeps
`partialSuccess` and MP code 4. If `onMpCompletion` throws, the call rejects
with the exact value it threw, including a service error or a non-Error value.
The MP command has already completed. The client never retries it and the
caller receives no mapped outputs.

The primary command surface does not expose gRPC metadata, channel
credentials, channel options, call handles, generated call options, or other
`@grpc/grpc-js` values. A client-wide `commandTimeoutMs?: number | null` may
configure an additional command deadline; omission and `null` mean no
additional client-imposed command deadline. A one-off caller deadline uses
`AbortSignal.timeout(...)` or an equivalent composed signal.

Every command failure, including local input validation and a pre-aborted
signal, is delivered as a Promise rejection rather than a synchronous throw.
Synchronous domain factories may still throw during ordinary value
construction.

### Public domain values

Use JavaScript built-ins only when they preserve an MP value exactly and
losslessly. Other values use handwritten readonly structural interfaces.
Selective branded scalars distinguish primitive values whose accidental
interchange is a material risk; branding is not required for every scalar.

```ts
export interface Vector {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export type CollectionObjectName = string & {
  readonly __collectionObjectNameBrand: unique symbol;
};
```

Public enums use a frozen runtime constant object plus a literal-union type,
not TypeScript numeric enums or generated protobuf enums:

```ts
export const ExampleMode = Object.freeze({
  first: 'first',
  second: 'second',
} as const);

export type ExampleMode = (typeof ExampleMode)[keyof typeof ExampleMode];
```

Protobuf 64-bit integers map to `bigint`, never `number`. Local representation
validation uses normal `TypeError` for missing or wrong JavaScript value kinds
and `RangeError` for numeric ranges and reviewed domain invariants.

### Results, presence, and collections

Starting with Client 0.8.0, use `CollectionItemName` for the migrated inputs
and the result of `constructTcpFixture`. The client sends only the item
field. For a single returned object or item, including `focusedItem` in
a successful trapping status read, it checks the collection, name, type
and retrieval rows. A stored variable can contain an explicit `any`.
A concrete reporting frame cannot. Invalid results raise
`BriosaProtocolError` after `onMpCompletion` runs. No call is repeated.
Request selectors and list entries retain their own presence rules.

JavaScript expresses the shared MP output-cardinality rule as:

- no MP output: `Promise<void>`;
- one MP output: `Promise<T>`; and
- multiple MP outputs: `Promise<TNamedResult>`.

A multiple-output result is a detached readonly plain object. Prefer a domain
concept name; use `CommandNameResult` only when no clearer domain name exists.
Do not use tuples, transport response envelopes, or runtime result classes.
Readonly is the TypeScript contract; ordinary result objects need not be frozen
at runtime.

An optional output uses `T | undefined`. A known slot in a multiple-output
result remains a stable property, such as
`readonly optionalValue: T | undefined`, rather than an optional property.
`null` is reserved for a distinct domain state defined by the shared contract.

Collection inputs use finite synchronous `Iterable<T>`. The implementation
rejects bare strings as collections, materializes the iterable exactly once
before starting the RPC, and preserves order and duplicates. Collection outputs
are fresh detached arrays typed as `readonly T[]`; a required present empty
collection is `[]`.

### Reviewed defaults

A reviewed fixed scalar default is an optional property on the command input
and is documented with `@defaultValue`. Omission or explicit `undefined`
selects the reviewed value; `null` does not. The mapping computes and sends the
effective value explicitly.

A required MP input has no implicit default, and the client never sends an
empty value, 0, or false for an input the caller left unset. Where a deliberate
choice has a name, such as a relationship without limits, the caller passes a
named value such as `ToleranceVectorOptions.noLimits` explicitly.

A fixed structured default uses a named, deeply immutable runtime value of the
same handwritten domain type. A TypeScript interface and same-name frozen
constant namespace may provide the idiom:

```ts
export interface ProjectionOptions {
  readonly exampleSetting: number;
}

export const ProjectionOptions = Object.freeze({
  default: Object.freeze<ProjectionOptions>({ exampleSetting: 1 }),
});
```

Callers derive deliberate modifications with object spread. A command-specific
default receives a command-specific name.

### Async and error expression

Every remote MP operation returns a native Promise. V1 has no callback or
synchronous wrappers, and command names carry no `Async` suffix.

The handwritten public error boundary uses these JavaScript classes:

- `BriosaOperationError` for a valid typed Briosa operation failure;
- `BriosaTransportError` when no valid typed operation detail is available;
- `BriosaCallAbortedError` for caller cancellation, with
  `name === 'AbortError'` and the original signal reason retained; and
- focused handwritten lifecycle, startup, and compatibility errors before MP
  submission.

Raw `@grpc/grpc-js` errors do not escape through public error values, including
through `Error.cause`. Public operation failures expose handwritten
JavaScript values for the shared execution disposition, recovery guidance,
replay guidance, and replay-safety dimensions. Every `OperationFailureKind` is
its own member, including `sdkCallFaulted`, whose phase is read from the
execution disposition alone. `BriosaOperationError.mpExecution` carries the
server's value-free MP execution details, in which `partialSuccess` stays a
distinct state, or `null` when the server sent none. Its `outputRetrievals`
holds the per-output states that the server reports. They don't always identify
the getter that failed: when the worker can't deliver the outputs, every output
can be marked `failed`.

## Deferred design decisions

The accepted public shape constrains, but intentionally does not settle:

- the exact `BriosaClientOptions`, startup options, stop options, and endpoint
  selection types;
- the detailed lifecycle state machine, runtime ownership modes, artifact
  discovery, launch behavior, and partial-startup cleanup, which remain owned
  by [central issue #147](https://github.com/spatialanalyzer/briosa/issues/147);
- the exact lifecycle error hierarchy and handwritten transport-status shape;
- detailed application, SDK-engine, server, generation, and recovery state
  models and notifications;
- exact domain factories, branding choices, command mapping layout, and
  mechanically checked naming/capability inventories;
- the shared test-host artifact, scenario protocol, and thin JavaScript fixture
  API, which remain owned by
  [central issue #148](https://github.com/spatialanalyzer/briosa/issues/148).

Resolve these points through focused issues. An implementation issue may make a
reversible local choice only when it stays inside the shared contract and its
accepted scope.

## Implemented Lifecycle Foundation

The package now uses the synchronous factory and opaque client interface,
dormant construction, explicit reusable asynchronous lifecycle, private
generated transport, handwritten public states and errors, `AbortSignal`
cancellation, exact-target compatibility checks, and detached MP results
required by this contract. Subsequent implementation slices add handwritten MP
functions without changing this lifecycle foundation.

## V1 non-goals

All non-goals in the shared client behavioral contract apply. Their
JavaScript/TypeScript-specific consequences include:

- no generated public facade, request envelopes, results, or domain model;
- no supported raw generated export subpath;
- no MP command methods on `BriosaClient` and no parallel class/function
  command surfaces;
- no TypeScript overload matrix, singleton alternatives, aliases, rest forms,
  callback forms, or synchronous MP wrappers;
- no raw gRPC metadata, call options, channel objects, or transport escape hatch
  in the primary public API;
- no hidden startup, global default client, or first-command initialization;
- no structured-clone or worker-thread transfer guarantee for a live handle;
- no direct COM integration in the core package; and
- no independently maintained JavaScript fake MP implementation.

## Repository alignment and enforcement

This contract is the design input to
[the JavaScript/TypeScript v1 client epic](https://github.com/spatialanalyzer/briosa-js/issues/3).
The epic's target-specific package model, handwritten public facade, explicit
lifecycle, generated-code boundary, replay safety, and shared conformance goals
are consistent with this document. This repository's `AGENTS.md` enforces the
same authority split and generated-code boundary.

Implementation work should add public API-surface tests that detect generated
or gRPC type leakage, naming-inventory tests for deterministic mappings, local
mapping and validation tests, protocol drift verification, and the shared
target-specific conformance suite in proportion to each change.

Changing common behavior starts in `spatialanalyzer/briosa` and updates the
shared contract first. This document changes only when the JavaScript/TypeScript
expression changes or an accepted central change requires a corresponding
language update.

The default consumer dependency alias is `briosa`, while registry package names
include the exact SA target. See the target README for the installation command.

## Implemented targets

Independent SA `2024.1.0508.5` and `2026.1.0529.7` products live under
`targets/`. See the [repository guide](../../README.md) for package selection;
the target README records signature differences and validation limits.

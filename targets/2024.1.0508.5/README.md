# Briosa JavaScript/TypeScript Client

`@spatialanalyzer/briosa-2024.1.0508.5` is the asynchronous Node.js client for the open-source
[Briosa](https://github.com/spatialanalyzer/briosa) SpatialAnalyzer bridge. It
provides idiomatic lifecycle and MP APIs while keeping generated protobuf and
gRPC types private.

The package does not include SpatialAnalyzer, the SA SDK, or a license. It
targets SpatialAnalyzer `2024.1.0508.5` exactly. The complete protocol identity
is pinned in [`protocol.lock.json`](protocol.lock.json).

## Client 0.8.0 and Server 0.14.0

Client 0.8.0 targets Server 0.14.0 for the same exact
SpatialAnalyzer release. It requires compatibility major 4, revision 1 or
later, both at installation selection and at live discovery. It rejects
Server `0.14.0-dev.2` and Server 0.13.1 and earlier. Its Node.js and module
loading requirements match Clients 0.6.0 and 0.7.0.

- Client 0.8.0 types 95 inputs in 90 functions and methods as
  `CollectionItemName`. `constructTcpFixture` also returns one. See
  [Item references after Client 0.7.0](#item-references-after-client-070).
- The functions, methods and their argument names stay the same. Check the
  fields inside each reference, including any you construct in JavaScript.
- `getRelationshipAssociatedData` and
  `getRelationshipAssociatedDataWithOutputs` keep a leading U+FEFF in a
  returned point name.

To upgrade from Client 0.7.0, follow these steps.

1. Use a server that reports major 4 and revision 1 or later. For testing, use
   `0.14.0-dev.4`. Avoid `0.14.0-dev.3`. It also reports revision 1 and
   passes both checks, and its protocol lacks 91 of these inputs.
2. Install Client 0.8.0 with the command under
   [Package Identity](#package-identity).
3. In each migrated input, replace `objectName` with
   `itemName` and `objectType` with `itemType`. Use the names in `ItemType`.
4. Pass the item that `constructTcpFixture` returns to the later TCP fixture
   calls.

To try Client 0.8.0 first, install it by its exact version. Select the server
by its full version, such as `0.14.0-dev.4`, with `allowPrerelease: true` in
`serverSelection`. After the trial, reinstall the client version and the
server you used before.

Published Client 0.7.0 keeps its object signatures and its revision 0 minimum.
If you return to it with a server that reports revision 1, read
[TCP fixtures](#tcp-fixtures) before you construct a fixture. Keep the
published Client 0.6.0 for Servers 0.10.0 through 0.13.1.

## Client 0.7.0 and Server 0.14.0

Use this pairing to keep the object signatures of published Client 0.7.0.
Client 0.7.0 requires compatibility major 4, revision 0 or later, both at
installation selection and at live discovery. It rejects Server 0.13.1 and
earlier. Keep the published Client 0.6.0 for Servers 0.10.0 through 0.13.1.
Both client versions have the same Node.js and module loading requirements.
Client 0.7.0 can select Server `0.14.0-dev.2` with `allowPrerelease: true`
in `serverSelection`. Client 0.8.0 rejects that build even with a pin.

- Give each machine a `collectionName` and `machineId`. Missing,
  `undefined` and `null` members now cause a local `TypeError`, including
  in plain JavaScript. Supply the instrument collection and `instrumentId`
  too. The server requires a nonblank collection for both kinds of ID.
- Supply all three vector coordinates, including the segment center of
  gravity, the six distances, three modes and two flags in
  `FilterProximitySettings`, and `WorldTransform.scaleFactor`.
  Use `1` for unit scale. Keep an intentional `0` or `false` explicit.
- `getRelationshipAssociatedData` still requires all outputs.
  `getRelationshipAssociatedDataWithOutputs` accepts an explicit
  `allowPartialResults: true` for one call. Inspect the output retrievals
  before using its lists. A refused getter leaves a list `undefined`.
  A successfully retrieved empty list is `[]`.
- A later call refused with `sdk-recovery-required` and `notStarted`
  can report `workerReplacement` and `mayReplay`. Read the SDK state
  and use the observed generation for explicit recovery. Respect
  `operatorInterventionRequired`. Check the effect of any earlier
  `startedOutcomeUnknown` call before considering a replay. The client
  neither recovers the SDK nor retries a call automatically.

## Runtime requirements

Clients 0.6.0 through 0.8.0 support Node.js
`^20.19.0 || ^22.13.0 || >=23.5.0 <27`. ES module imports and CommonJS
`require('briosa')` load the same build. Client 0.5.x supports Node.js 20.19
or later with ES module imports only. Read
[Changes in Client 0.6.0](#changes-in-client-060) before you upgrade. Public
enum values are available as frozen objects, such as `FrameAxis.x` and
`BriosaLogLevel.debug`.

## Package Identity

The package is named `@spatialanalyzer/briosa-2024.1.0508.5`, while its
exported Briosa types and functions remain release-neutral. For typed item
references with Server 0.14.0, check that npm lists Client 0.8.0 for this
target before installing it with an exact version and a local alias.

```powershell
npm install --save-exact briosa@npm:@spatialanalyzer/briosa-2024.1.0508.5@0.8.0
```

For the object signatures of published Client 0.7.0, use `@0.7.0` at the end
of the command. For Server 0.13.1, use `@0.6.0`. If your Node.js
version requires Client 0.5.3, use `@0.5.3` with Server 0.13.1 and ES modules.

Each exact SpatialAnalyzer target has an independent package. Install the chosen
package under the local dependency name `briosa` so application imports stay short.
To change targets, change this dependency; command differences may also require
application code changes. Applications that need both targets can choose distinct
npm aliases. There is no universal runtime target selector.

## Usage

```ts
import { createBriosaClient, getWorkingDirectory } from 'briosa';

await using briosa = createBriosaClient();
await briosa.start();

const workingDirectory = await getWorkingDirectory(briosa);
```

Construction is dormant. By default, `start()`:

1. Locates and launches the matching local Briosa server on an owned loopback
   endpoint.
2. Starts a disconnected SA SDK generation.
3. Launches a fresh SpatialAnalyzer application.
4. Connects the SDK and verifies exact identity and MP readiness.

`BriosaStartOptions` can select a control-plane-only startup or connect to an
eligible application that is already running. The application and SDK also
have distinct state, launch, connect, stop, and recovery methods. `stop()` and
`Symbol.asyncDispose` stop the owned server and SDK but never close
SpatialAnalyzer.

Use `createBriosaClient({ commandTimeoutMs: 30_000 })` to give each MP command
a 30-second deadline. Omit `commandTimeoutMs` or set it to `null` for no client
deadline. The value must be positive and at most 350,000,000,000,000 ms.
This leaves room for clock corrections when gRPC formats the timeout.
An out-of-range value throws `RangeError` when you create the client.

`BriosaStartOptions.startupTimeoutMs` bounds the whole `start()`. A value you
set is always the budget, including 120000. When you omit it, the budget is
120000 (two minutes), which covers the server's default worst case of about 100
seconds for a start that launches SpatialAnalyzer, with a 20-second margin.

With Server 0.10.1 and later, an omitted budget follows the server's own
configuration. When the client first reads the server's identity, it takes the
startup allowance that the server publishes for the phases you selected and
moves the deadline to the larger of two minutes and that allowance plus 20
seconds, counted from the start of `start()`. A server whose lifecycle bounds
were raised therefore needs no client change. The budget never drops below two
minutes and is never extended once it has run out. With these servers the
client also reads the clock immediately before it sends each later startup
request, including when you set the budget, so a startup past its deadline
sends nothing more. A step that fails at or past the deadline is reported as
`startup-timeout`, with the step's own failure as the error's `cause`, and a
startup that times out never admits MP commands: call `stop()` before you start
again.

Against Server 0.10.0, which publishes no allowance, an omitted budget stays at
two minutes, as in Client 0.5.0. If you raise that server's
`Briosa:Worker:StartupTimeout`, `Briosa:Worker:ReadinessProbeTimeout`, or
`Briosa:SpatialAnalyzer:ApplicationStartupTimeout`, raise the client budget too;
the [public API contract](https://github.com/spatialanalyzer/briosa-js/blob/v0.6.0/docs/design/v1-public-api-contract.md#startup-and-lifecycle-time-budgets)
shows how to size it. Lifecycle methods add no deadline of their own. If the
budget expires while the server is starting or connecting the SDK, read the SDK
state before retrying: the server finishes a step it has accepted
([spatialanalyzer/briosa#315](https://github.com/spatialanalyzer/briosa/pull/315)),
so the generation may still become ready. A `startupTimeoutMs` of
2,147,483,648 (about 24.9 days) or more is longer than a Node.js timer can
wait; Node.js then fires the timer after 1 ms, so `start()` times out almost at
once, as in Client 0.5.0.

The client retains lifecycle generations and supplies RPC guards automatically.
Typed lifecycle failures, compatibility failures, caller cancellation,
ambiguous MP completion, and replay guidance remain distinct. The client never
automatically replays an MP operation.

## Changes in Client 0.6.0

Client 0.6.0 follows Client 0.5.3 and keeps every 0.5.3 fix. It pins the
same protocol artifact and works with the same servers, listed under
[Server selection](#server-selection). Client 0.5.x keeps its published
behavior, which is described below where the two differ.

| Area                                              | Client 0.5.3                               | Client 0.6.0                         |
| ------------------------------------------------- | ------------------------------------------ | ------------------------------------ |
| Node.js                                           | 20.19 or later                             | A narrower range, listed below       |
| `import` and `await import('briosa')`             | Supported                                  | Supported, unchanged                 |
| `require('briosa')`                               | Fails with `ERR_PACKAGE_PATH_NOT_EXPORTED` | Supported                            |
| `saReportTemplate` in `makeNewSaReport`           | Required                                   | Optional                             |
| The four lists in `setRelationshipAssociatedData` | All required                               | Each optional, at least one supplied |

To upgrade to Client 0.6.0 on Server 0.13.1, check your Node.js version
and run the following command. Then review [Optional inputs](#optional-inputs).

```powershell
npm install --save-exact briosa@npm:@spatialanalyzer/briosa-2024.1.0508.5@0.6.0
```

### Node.js versions and CommonJS

Client 0.6.0 sets `engines.node` to `^20.19.0 || ^22.13.0 || >=23.5.0 <27`:

- 20.19 or later in 20.x
- 22.13 or later in 22.x
- 23.5 or later in 23.x
- 24.x, 25.x, and 26.x

On each of these versions, a CommonJS module can load the client
synchronously, and Node.js prints no warning:

```js
const { createBriosaClient } = require('briosa');
```

`require`, `import`, and `await import('briosa')` load the same ES module
build, so one process holds one copy of every class and enum.

In a CommonJS file, TypeScript 6.0.3 supports synchronous, typed loading
with `module` set to `NodeNext` or `CommonJS`, even with
`verbatimModuleSyntax` on. Use `import briosa = require('briosa');` and
call `briosa.createBriosaClient()`. With `verbatimModuleSyntax` off, the
same compiler can also turn a static value import such as
`import { createBriosaClient } from 'briosa';` into `require`. With it on,
that ES import fails in CommonJS files. The `Node16` and `Node18` modes
also reject a static value import from this ES module.

With TypeScript 5.6.3 and `NodeNext`, use `await import('briosa')` inside
an async function. This compiler rejects the synchronous import above in
`NodeNext`. For a type-only import, use
`import type { BriosaClient } from 'briosa' with { 'resolution-mode': 'import' };`.
The `@bufbuild/protobuf` 2.13.0 declarations use generic typed arrays.
Upgrade to TypeScript 6.0.3 to check those declarations directly. If you
stay on 5.6.3, set `skipLibCheck` to `true`. This skips type checking of
all declaration files.

In an ES module file, TypeScript code keeps
`import { createBriosaClient } from 'briosa';` as with Client 0.5.x.

Client 0.5.x accepts Node.js 20.19 or later and supports ES module imports
only. From a CommonJS application, it needs `await import('briosa')` inside an
async function. Its `require('briosa')` fails with
`ERR_PACKAGE_PATH_NOT_EXPORTED`, even if TypeScript accepts the import.

**Migrating from 0.5.x.** Code that uses `import` or `await import('briosa')`
needs no change. Check your Node.js version first. Client 0.6.0 leaves out
Node.js 21.x, 22.0 through 22.12, 23.0 through 23.4, and 27 or later, all of
which Client 0.5.x accepts. For example, in checks with this package,
Node.js 21.0.0 and 22.0.0 rejected `require('briosa')`. Node.js 22.12.0 and
23.0.0 loaded it with an experimental warning.

On a Node.js version outside the range, `npm install` prints an
`EBADENGINE` warning and still installs Client 0.6.0. With npm's
`engine-strict` setting turned on, the same install stops with an
`EBADENGINE` error. An install that passed with Client 0.5.3 can therefore
fail after the upgrade. Stay on Client 0.5.3 until you can move to a
supported Node.js version.

### Optional inputs

Clients 0.7.0 and 0.8.0 with Server 0.14.0 let you omit the inputs below. Use
Client 0.6.0 with the earlier servers listed in the table. Client 0.5.x
requires each input.

| Input you leave out                                              | Servers that accept the request |
| ---------------------------------------------------------------- | ------------------------------- |
| `saReportTemplate` in `makeNewSaReport`                          | 0.10.0 through 0.14.0           |
| Up to three of the four lists in `setRelationshipAssociatedData` | 0.13.1 and 0.14.0               |

To request a report without a template, use
`await makeNewSaReport(briosa, { newSaReportName })`. A supplied
`saReportTemplate` still selects that template.

Servers 0.13.1 and 0.14.0 accept a `setRelationshipAssociatedData` request with
a relationship name and one or more nonempty lists drawn from
`individualPoints`, `pointGroups`, `pointClouds` and `objects`. To send only
point groups, use
`await setRelationshipAssociatedData(briosa, { relationshipName, pointGroups: [group] })`.
The server sets only the lists you supply. Briosa has not established whether
SpatialAnalyzer keeps or clears the existing entries of a list you leave out,
so check the relationship afterward when that matters. The server rejects a
call that supplies none of the four lists.

Servers 0.10.0 through 0.13.0 require all four lists, each with at least one
entry. Even when the server accepts the lists, SpatialAnalyzer can reject
the update. In licensed checks on a plane-fit relationship on this target,
individual points, point groups and point clouds each succeeded alone
(MP code 2). Objects alone, point groups with objects and all four lists
together returned MP code 3.

The SpatialAnalyzer 2026.1.0529.7 package also makes `boundingPoints`
optional in `extractGeometryFromPointClouds`. This target has no such
operation, so nothing changes here.

The client distinguishes omitted properties, null values and empty lists.

| What you pass                         | What the client does                         |
| ------------------------------------- | -------------------------------------------- |
| The property is absent or `undefined` | Leaves the field out of the request          |
| `null`                                | Raises a local `TypeError` and sends nothing |
| An empty list such as `[]`            | Sends the list as present and empty          |

Every server from 0.10.0 through 0.14.0 rejects a present, empty list for
these inputs, even when `ignoreEmptyArguments` is `true` (the default). To
leave a list out, omit the property.

**Migrating from 0.5.x.** Calls that supply all these arguments keep
sending the same values. TypeScript code that reads these
properties must check for `undefined` before use. Wrappers and test doubles
that implement the public functions must also accept the wider inputs. See the
[shared client behavior](https://github.com/spatialanalyzer/briosa/blob/main/docs/architecture/client-library-behavioral-contract.md#reviewed-fixed-defaults)
for the rules on required inputs.

## Reading relationship data in Client 0.7.0

Client 0.7.0 adds the opt-in reader. Client 0.6.0 supports only the strict read.

Server 0.14.0 reports `fixturePending` in `validationStatus` for this operation
while the opt-in case awaits licensed validation. A filter that keeps only
operations with no recorded gap omits the strict read too. The status does
not change admission.

`getRelationshipAssociatedData` stays strict. Omit `allowPartialResults` or
pass `false` in the request to require all five outputs. If you can use
the type and points alone, opt in for one call on Server 0.14.0.

```ts
import { getRelationshipAssociatedDataWithOutputs } from 'briosa';

const data = await getRelationshipAssociatedDataWithOutputs(briosa, {
  relationshipName: {
    collectionName: 'C',
    itemName: 'Plane Fit',
    itemType: 'relationship',
  },
  allowPartialResults: true,
});
if (data.pointGroups === undefined) {
  for (const row of data.outputRetrievals) {
    if (row.state === 'failed') console.warn(row.fieldName, row.diagnosticCode);
  }
} else {
  console.log(data.pointGroups.length);
}
```

In the [reviewed MP code 2 case](https://github.com/spatialanalyzer/briosa/blob/52fa80ae90d438445c5a9d9b1d7e988d4055ec97/docs/architecture/client-library-behavioral-contract.md#opting-in-to-incomplete-relationship-data),
the relationship type is nonblank and at least one point was retrieved.
Each point has a nonblank target name. All three list getters must report
refusal together for this exception. `pointGroups`, `pointClouds` and
`objects` are then all `undefined`. A retrieved empty list is `[]`. The result keeps all five
output rows in order. MP code 4 still requires complete outputs and reports
`partialSuccess` to `onMpCompletion`. On the same three refusals, a strict
read fails with a `BriosaOperationError` of kind
`outputRetrievalFailure`. The client never retries or makes a fallback read.

Client 0.8.0 keeps both readers. Each keeps a leading U+FEFF in a returned
point name. The strict read of published Client 0.7.0 drops it.

## Client 0.5 and Server 0.10.x

Clients 0.5.0 through 0.6.0 work with Briosa
Server 0.10.0, 0.10.1, 0.10.2, 0.11.0, 0.12.0, 0.13.0, and 0.13.1 for this
exact SA target. Client 0.5.0 was tested with Server 0.10.0. The
[Client 0.5 migration guide](https://github.com/spatialanalyzer/briosa-js/blob/main/docs/client-0.5-migration.md)
lists every breaking change from Client 0.4.x: the request defaults and argument
rules that changed, the nine removed operations, and the admission profiles that
the server applies.

- **Partial success.** An MP that returns code 4 (PARTIAL SUCCESS) did its work,
  so the call is never retried, and it resolves with its outputs when the server
  retrieves all of them. The client checks every success's MP completion,
  observed or not, and each call can observe its own:

  ```ts
  const directory = await getWorkingDirectory(briosa, {
    onMpCompletion: ({ state, mpResultCode }) => {
      // state is 'succeeded' or 'partialSuccess'
    },
  });
  ```

  If `onMpCompletion` throws, the call rejects with the same thrown value.
  SpatialAnalyzer has already completed the command. The client never retries
  it and the caller receives no return value.

  If an output can't be retrieved after code 4, the call rejects with
  `BriosaOperationError` instead, and `onMpCompletion` isn't called. The error's
  kind is `outputRetrievalFailure` when a getter returned no usable value or the
  worker couldn't deliver the outputs, and `sdkCallFaulted` when a getter threw.
  Either way, its `mpExecution` keeps the state `partialSuccess` and MP code 4.

  `constructPointFromSurveyTargetCenter`, `openSaFile`, `openTemplateFile`, and
  `setReportOptionsForObject` report code 4 as an ordinary `mpFailure`. For
  `constructPointFromSurveyTargetCenter` and `setReportOptionsForObject`, the SA
  2024 documentation says code 4 leaves the work undone. It lists no code 4 for
  `openSaFile` and `openTemplateFile`, which report it as a failure anyway,
  because reporting a discarded open job as a success would be worse than a
  false failure.

- **Typed failures.** `BriosaOperationError` adds the kind `sdkCallFaulted`, whose
  phase is its `executionDisposition`, and `mpExecution`, the server's MP
  execution details, in which `partialSuccess` stays distinct.
  `mpExecution.outputRetrievals` holds the per-output states that the server
  reports. They don't always identify the getter that failed: when the worker
  can't deliver the outputs, every output can be marked `failed`. A
  SpatialAnalyzer modal dialog surfaces as `workerWatchdogTimeout` with the
  diagnostic `sa-modal-dialog-open` and the guidance
  `operatorInterventionRequired`; an operator must dismiss it.
- **Discovery.** The server snapshot reports the `admissionProfile` and an opaque
  `policyFingerprint`, and each capability its reviewed `riskFlags`,
  `durationClass`, `validationStatus`, and `admission`.
  `listCapabilities({ includeDenied: true })` also lists the denied operations
  with their denial reasons, without making them callable.
- **Lifecycle.** After a lifecycle call whose `signal` aborted, refresh the SDK
  or application state before acting: the server finishes a transition it has
  accepted. Treat `sdk-lifecycle-transition-in-progress` as "refresh and retry
  later". The lifecycle failure kinds add `callerCancelled` and
  `callerDeadlineExceeded`.

### Additions in Client 0.5.1

Client 0.5.1 needs no application changes. It reads what Server 0.10.1 and
later add, and against Server 0.10.0, which sends none of it, it behaves as
Client 0.5.0 does: it selects and starts Server 0.10.0 installations, and every
new value below reports "not available".

- **Why a call was denied.** A `BriosaOperationError` of kind `policyDenied`
  carries `policyDenial`: the policy step that denied it (`rule`), the risk
  flag set to deny (`deniedFlag`, an `OperationRiskFlag`), the admission
  profile, and the request option field the server attributed the denial to.
  It is null for every other kind, and with Server 0.10.0. It describes the
  denial and never changes the error's kind, disposition, or guidance.

  ```ts
  import { BriosaOperationError } from 'briosa';

  try {
    await getWorkingDirectory(briosa);
  } catch (error) {
    if (
      error instanceof BriosaOperationError &&
      error.kind === 'policyDenied'
    ) {
      const denial = error.policyDenial; // null with Server 0.10.0
      if (denial?.rule === 'flag') {
        // denial.deniedFlag is the risk flag set to deny, such as 'filesystemWrite'.
      }
    }
  }
  ```

  With Server 0.14.0, Client 0.7.0 also identifies denials
  caused by a caller restriction. Check `policyDenial.callerRule` for
  `'callerProfile'` with `callerAdmissionProfile` or `'callerFlag'` with
  `callerDeniedFlag`. The latter uses the same risk flag names as `deniedFlag`,
  including `'unknown'` for unfamiliar names. For these denials, `rule` stays
  `'unknown'` for compatibility. The server's `admissionProfile` and `deniedFlag`
  remain separate, and `requestOptionField` still identifies any triggering
  option. The client reads these details without sending a restriction.

- **Discovery.** A denied capability in
  `listCapabilities({ includeDenied: true })` carries the same `policyDenial`.
  Each capability's `requestOptions` lists the request fields that turn on
  operator UI or leave work running, each with its effect, condition, omission,
  and what the policy decides for that option alone. It is `[]` when no option
  applies, and null with Server 0.10.0, which does not describe options. The
  server still decides every request; the client never checks a request
  against these descriptions. A value this client doesn't know is `unknown`,
  never a permission.
- **Lifecycle bounds.** The server snapshot's `lifecycleBounds` gives each of
  the server's lifecycle wait allowances in milliseconds, or null when the
  server publishes none, as with Server 0.10.0. Its `hostGracefulShutdown` is
  `finite`, `unbounded`, or `unavailable`.
  `configuredSpatialAnalyzerInteractionMode` is the interaction mode the server
  is configured to set after each Connect: the server's configuration, never
  SpatialAnalyzer's current mode, and `unknown` with Server 0.10.0.
- **Startup budget.** An omitted `startupTimeoutMs` follows the server's
  published startup allowance, as described under [Usage](#usage).
- **Large results.** Server 0.10.1 returns MP results up to its 1 MiB worker
  response limit, where Server 0.10.0 stopped at 64 KiB. The conformance suite
  checks that this client receives a result at that limit whole.

See the [Briosa documentation](https://briosa.dev/api/javascript)
for the client API overview. The target-specific source and locked protocol define
this package's exact API.

### Changes in Client 0.5.3

Client 0.5.3 keeps the Node.js 20.19 minimum and the same package entry
points. In a CommonJS project, make sure the compiled JavaScript still uses
dynamic `import()`. TypeScript's `module: "CommonJS"` can rewrite it to
`require()`. Use `NodeNext` for both `module` and `moduleResolution` to
preserve the dynamic import.

- The client exports frozen runtime objects for 65 more enums. Existing
  type imports still work.
- The startup budget now covers Windows discovery. A changed installation
  and an installation excluded by a protection check have distinct diagnostics.
  An explicit `executablePath` requires the `portable` scope.
- The client checks scalar types, 32-bit integer ranges and sparse covariance
  rows before sending the request. A command timeout too large to represent
  raises a `RangeError`. Omit the command timeout or use `null` for no
  client deadline.
- Cancelling a call while it waits for admission prevents dispatch.
  If `onMpCompletion` throws, the caller receives that error unchanged.
  The operation has completed and the client neither returns the outputs
  nor retries the call.

Client 0.5.3 required `saReportTemplate` in `makeNewSaReport` and all four
lists in `setRelationshipAssociatedData`.

### Changes in Client 0.5.2

Client 0.5.2 needs no application changes, has the same API as Client 0.5.1,
and works with the same servers.

With Clients 0.5.0 and 0.5.1, a call following a large response on the same
connection could occasionally receive no reply. The investigation observed this
symptom with Briosa Server 0.10.0 and a 0.10.1 development build. A default
`start()` reads the capability listing twice. If the startup budget expired
while waiting, `start()` reported `startup-timeout`. Outside startup, a call
with a deadline could time out. A call without a deadline could remain pending
until cancellation or disconnection.
<https://github.com/spatialanalyzer/briosa/issues/450>

The observations are consistent with a defect in ASP.NET Core 10.0.15, which
both tested servers include. When a response waits for HTTP/2 credit, the
server can omit a later response on that connection.
<https://github.com/dotnet/aspnetcore/issues/70124>

Client 0.5.2 raises the HTTP/2 receive window from 65,535 bytes to 16 MiB on
each stream and on the shared connection. With one unary call at a time, this
leaves room for the largest response the client accepts, including its
five-byte gRPC prefix. Concurrent responses share connection credit and can
still have to wait. The server needs a patched ASP.NET Core runtime to fix the
underlying defect. <https://github.com/dotnet/aspnetcore/pull/70100>

## Item references after Client 0.7.0

In addition to the four TCP fixture inputs, Client 0.8.0 changes 91 inputs
to `CollectionItemName`.
They name relationships, reports, report templates, charts, events, dimensions,
scale bars and calibration appliance nodes. Method names and the names
of their arguments stay the same.

```typescript
import { makeNewSaReport } from 'briosa';

await makeNewSaReport(briosa, {
  newSaReportName: {
    collectionName: 'Inspection',
    itemName: 'Final',
    itemType: 'saReport',
  },
});
```

Set `itemType`. If you leave it out, the server uses `Any`. An object reference
raises a local `TypeError` before any call, also in plain JavaScript and for a
single object in a list. See
[Migrating item references](https://github.com/spatialanalyzer/briosa-js/blob/main/docs/item-reference-migration.md)
for every input that changes.

### TCP fixtures

Client 0.8.0 types a TCP fixture as a `CollectionItemName`.
`constructTcpFixture` takes and returns one. `addNominalPointToTcpFixture`,
`calculateTcpFixtureUncertainties` and
`getLastSolvedTcpFixtureUncertaintyCovarianceMatrix` take one. The methods and their
argument names stay the same.

```typescript
const tcpFixture = await briosa.instrumentOperations.constructTcpFixture({
  requestedTcpFixture: {
    collectionName: 'Fixtures',
    itemName: 'Tool',
    itemType: 'tcpFixture',
  },
  pointMatchThreshold: 0.25,
});
await briosa.instrumentOperations.addNominalPointToTcpFixture({
  tcpFixture,
  nominalPointName: 'P1',
  nominalPointLocation: { x: 0, y: 0, z: 100 },
});
```

An object reference raises a local `TypeError` in plain JavaScript as well.

The fixture may already exist after either outcome below. Inspect the job and
do not repeat the construction. The client never repeats it. Other failures
keep their own disposition and replay guidance.

- **Malformed reply after completion.** The server reports a valid MP
  completion, and the client calls `onMpCompletion` once. If the reply then
  lacks one complete item with one clean retrieval row, the client raises a
  `BriosaProtocolError`.
- **Server failure after completion.** The client raises a
  `BriosaOperationError` with `executionDisposition` `'completed'` and
  `replayGuidance` `'doNotReplay'`. It does not call `onMpCompletion`. This
  happens when Client 0.8.0 asks for an item and SpatialAnalyzer returns the
  fixture without its type. It also happens when Client 0.7.0 asks for an
  object from a server that reports revision 1 and SpatialAnalyzer returns the
  item type TCP Fixture, which has no object type. This includes a return to
  Client 0.7.0 after a trial of Client 0.8.0.

See
[Migrating TCP fixture references](https://github.com/spatialanalyzer/briosa-js/blob/main/docs/tcp-fixture-item-migration.md).

## Server selection

Applications select a server independently of their protocol generation pin.
On Windows x64, discovery reads Registry64 installation hints, committed
canonical stores, explicit search roots, and supported local layouts. It validates
receipts and manifests, filters by exact SA target and server compatibility,
and selects the highest compatible stable release. No internet access is needed.

Client 0.8.0 uses the `0.14.0-dev.4` protocol checkpoint and targets Server
0.14.0. The client requires compatibility major 4 at
revision 1 or later. It rejects Server `0.14.0-dev.2` and Server 0.13.1 and
earlier before launch. Live discovery checks compatibility again. Server
`0.14.0-dev.3` reports revision 1 and passes both checks. Its protocol lacks
91 of the item inputs, so test with `0.14.0-dev.4`.

Published Client 0.7.0 uses the `0.14.0-dev.2` protocol checkpoint. Server
0.14.0 is the matching release. The client requires compatibility major 4 at
revision 0 or later. It rejects Server 0.13.1 and earlier before launch.
Live discovery checks compatibility again.

A version pin requires an exact match. A path pin considers only the installation
at that path. Both must pass the same target, package and compatibility
checks. For a development version such as `0.14.0-dev.4`, include the
suffix in the version pin and set `allowPrerelease: true`.

Published clients 0.5.0 through 0.6.0 choose Server 0.13.1 when it is
the newest eligible installation for this target. They reject Server
0.14.0. Client 0.4.x works with Server 0.9.x.

No client release accompanies Server 0.11.0, Server 0.12.0, or Server 0.13.0,
and no client package changed. Server 0.13.0 (published 2026-12-08) leaves the
public protocol unchanged from Server 0.12.0. Server 0.13.0 adds
`Briosa.Cli.exe` to the SpatialAnalyzer 2024.1.0508.5 Windows package. Tests of
the 2024 CLI used both a fake server and the packaged Briosa Server with a fake
worker and a simulated SpatialAnalyzer application. Licensed CLI testing on that
target is still pending. On both targets, Server 0.13.0 builds its
protocol descriptors at start-up; this took about one second longer in an
unsigned SA 2026.1.0529.7 before-and-after measurement on one machine (with
signed-package start-up medians of about two seconds recorded for each target
separately in the release notes), well within the clients' default start-up
limit of 120 s. Client 0.5.3 retains the larger HTTP/2 receive window
introduced in 0.5.2. It reduces the risk of a call getting no reply after a
large response. The underlying [issue #450](https://github.com/spatialanalyzer/briosa/issues/450)
remains open with Server 0.13.0. The
[Server 0.13.0 release notes](https://github.com/spatialanalyzer/briosa/releases/tag/v0.13.0)
record the checks of the published clients against it.

Server 0.13.1 is a patch release on the 0.13 line and keeps working with
Clients 0.5.0 through 0.5.3. It accepts `setRelationshipAssociatedData`
with one or more of the four lists. It also exits with code 2 for any
invalid configuration and with code 3 when it cannot bind its endpoint.
Client 0.6.0 adds the optional inputs that use the server change, described
under [Optional inputs](#optional-inputs), and keeps the larger HTTP/2
receive window introduced in 0.5.2. See the
[Server 0.13.1 release notes](https://github.com/spatialanalyzer/briosa/releases/tag/v0.13.1).

Starting with Server 0.12.0 (published 2026-12-04), on both targets the server
reads the connected SpatialAnalyzer version after establishing that the
activated SDK matches the target. If the reading matches, you can leave the
connected SpatialAnalyzer fields in Control Center **Connection setup** empty.
If the server reads a different release, it refuses Connect even when a
matching value was saved. If it cannot recognize the version text, it requires
an independently verified matching version and an evidence reference. Server
0.10.x and 0.11.x require that connected-version evidence before reporting
ready.

Starting with Server 0.10.1, a server patch release changes the third number
and keeps working with clients that supported the preceding release on that
server line. A server minor
release changes the second number. It can add features while keeping the same
clients, as Server 0.11.0, Server 0.12.0, and Server 0.13.0 do, or it can
require a client upgrade. Each release's notes state which client versions work
with it; see the
[server versioning and compatibility guide](https://github.com/spatialanalyzer/briosa/blob/main/docs/versioning.md).

Protocol and source pins remain exact build inputs; startup verifies the
running server against its selected installation. It compares them once, when
it first reads the server's identity, and a mismatch fails startup; later
snapshots, including the one after Connect, are checked for compatibility only,
as in Client 0.5.0.

The three robot methods Get Robot Machine Parameter, Start Robot Machine
Interface, and Stop Robot Machine Interface now take a collection/instrument
identity for the MP argument named Machine ID. Supply an instrument ID rather
than a machine ID; other robot methods retain their existing types.

A full server queue returns an overload error with NotStarted, no recovery
action, and MayReplay guidance. The client preserves these separate facts and
never retries automatically. The 64 KiB inbound limit may also produce a
transport size error without typed detail. See the
[authoritative migration guide](https://github.com/spatialanalyzer/briosa/blob/main/docs/development/runtime-redesign-migration.md).

A missing or incompatible explicit choice fails without selecting another
installation. The choice is fixed for the session, including worker recovery.
Prereleases require explicit opt-in. Conflicting manifests for the same release
precedence produce an ambiguity error; identical copies prefer machine, user,
then portable scope and a stable path order. Elevated automatic discovery admits
only protected machine installations.

The optional selection settings include an executable path or installation ID,
an exact version, minimum version (inclusive), maximum version (exclusive),
excluded versions, search roots, allowed scopes, and an SA executable path.
Search roots name package stores with a committed `products` directory.
Read-only discovery returns candidates, the selected identity, and rejection codes
without starting Briosa, the SDK, or SA. Detailed paths belong to explicitly
requested diagnostics; installer **Verify/Repair** provides full payload checks.

`BRIOSA_SERVER_PATH` is ignored by default in client 0.2. Use a direct selection
option in new applications. Existing scripts can opt in to the legacy environment
override; an invalid override fails without fallback. Direct selectors take
precedence. Published 0.1.0/0.1.1 packages retain their original behavior.

Custom stores can be registered through the Installer's **Register existing
installations** action or `packages register` command. Alternatively provide a
search root or executable path per application. No machine-wide active server is
selected. Installing several SA releases does not establish concurrent execution:
the server still verifies the activated SDK and connected SA independently.

The [shared selection contract](https://github.com/spatialanalyzer/briosa/blob/main/docs/architecture/installation-selection-and-compatibility.md)
owns these rules and the [compatibility matrix](https://github.com/spatialanalyzer/briosa/blob/main/compatibility/matrix.json)
distinguishes tested pairs from declared forward compatibility.

This example selects the stable Server 0.14.0 release. For a prerelease
server, use its full version and set `allowPrerelease: true`.

```ts
import { discoverInstallations } from 'briosa';

const selection = { version: '0.14.0' };
const report = await discoverInstallations(selection); // no process launch
await briosa.start({ serverSelection: selection });
```

Use `executablePath`, `installationId`, `minimumVersion`, `maximumVersionExclusive`,
`excludedVersions`, `searchRoots`, `allowedScopes`, `allowPrerelease`,
`spatialAnalyzerExecutablePath`, and `useLegacyEnvironmentOverride` as needed.
Pin a store installation by `installationId`. An explicit `executablePath`
always has `portable` scope, even in a store directory. If you restrict
`allowedScopes`, include `portable` to allow an executable path pin.
The Node Registry adapter uses a bounded hidden PowerShell subprocess with
profiles disabled. Paths are passed as data, not shell expressions.

## Build and Test

Run these commands from `targets/2024.1.0508.5/`; each target builds and
packages independently.

```powershell
npm ci
npm run build
npm test
./eng/Test-Conformance.ps1 `
  -ArtifactPath C:\path\to\briosa-client-conformance-0.9.2-sa-2024.1.0508.5-win-x64.zip `
  -ExpectIncompatible `
  -NodeExecutable node
./eng/Test-Conformance.ps1 `
  -ArtifactPath C:\path\to\briosa-client-conformance-0.13.1-sa-2024.1.0508.5-win-x64.zip `
  -LockPath previous-conformance.lock.json -ExpectIncompatible -NodeExecutable node
./eng/Test-CurrentServerConformance.ps1 -SourceTarget C:\path\to\briosa\targets\2024.1.0508.5
npm run lint
npm run format:check
npm run pack:check
npm run package:consumer
```

Unit tests use fake server/transport boundaries. The shared conformance suite
runs the real client and server against a portable fake SDK/application host.
Neither path requires SpatialAnalyzer nor a license.

## Protocol Regeneration

```powershell
node ./eng/import-protocol-artifact.mjs `
  --artifact C:\path\to\briosa-protocol-0.14.0-dev.4-sa-2024.1.0508.5.zip `
  --update `
  --source-channel source_commit_bootstrap

node ./eng/import-protocol-artifact.mjs `
  --artifact C:\path\to\briosa-protocol-0.14.0-dev.4-sa-2024.1.0508.5.zip
```

Never edit `src/generated` or `protocol.lock.json` by hand.

## Server Logging

Pass optional typed `logging` settings to `start`:

```typescript
await briosa.start({
  logging: {
    minimumLevel: 'Debug',
    consoleEnabled: false,
    maxFileSizeMiB: 20,
    retainedFileCount: 10,
  },
});
```

`BriosaLoggingOptions` also exposes `categoryLevels`, `fileEnabled`,
`fileDirectory`, `maxAgeDays`, and `maxTotalSizeMiB`. Omitted settings preserve
server configuration. The total size must be at least the per-file size.
When you specify only one size, the server compares it with the other
effective limit at startup. Custom directories must be absolute Windows paths.
Hidden launches retain server-owned JSONL logs.

An early server exit with code 2 reports `server-configuration-invalid`.
Code 3 reports `server-endpoint-bind-failed`. Other early exits report
`server-process-exited`. Servers 0.10.0 through 0.13.0 use code 2 only for
invalid observability settings. A busy port can still give
`server-process-exited` on those versions. Server 0.13.1 uses code 2 for
any malformed or out-of-range setting and for a configuration file it cannot
read. It uses code 3 when it cannot listen on its endpoint.
See the [shared startup contract](https://github.com/spatialanalyzer/briosa/blob/main/docs/architecture/client-library-behavioral-contract.md#server-logging-startup-controls)
and [server observability guide](https://github.com/spatialanalyzer/briosa/blob/main/targets/2024.1.0508.5/docs/operations/server-observability.md).

## Compatibility and validation

The two rejection checks use different server locks. The current-server
check builds the exact revision pinned in `protocol.lock.json`. On the
matching server, runtime identity, capabilities and readiness still gate
MP calls.

Portable conformance covers lifecycle, identity mismatch, denied capabilities
with the admission profile and denial reasons, typed MP and output failure, SDK
call faults, MP partial success, deadlines, cancellation, a lifecycle Connect
whose caller stopped waiting, watchdog recovery, SDK loss, owned-process
cleanup, and, against the server built from the pinned `0.14.0-dev.4` protocol
source, a result at the 1 MiB worker response limit that must arrive whole. Its harness disables Control Center auto-launch and
restores the prior setting afterward. These checks use a fake SDK, without a
SpatialAnalyzer installation or license.

For the relationship arguments that changed in 0.8.0, see the
[item migration guide](https://github.com/spatialanalyzer/briosa-js/blob/main/docs/item-reference-migration.md).
In Client 0.8.0, `getPipeRelationshipWeights` takes a `CollectionItemName`
for `relationshipName`. The same argument in `setPipeRelationshipWeights`
still takes a `CollectionObjectName`.

Broader licensed runtime coverage and protected runtime CI remain outstanding.
Enterprise Artifactory integration is also unverified. This package remains v0.x;
portable results do not imply v1.0 readiness or validation on physical instruments.

### SA 2024 differences

The facade implements the reviewed 987-operation SA 2024 surface. It omits later
commands and the three scan operations whose SDK bindings are unavailable in
this release. See the authoritative [compatibility record](https://github.com/spatialanalyzer/briosa/blob/v0.6.1/targets/2024.1.0508.5/docs/development/sa2024-compatibility.md)
for the complete command and field differences.

- Run Crib Sheet, Project Objects, and Stop Projection are available. Their
  instrument-dependent runtime validation remains outstanding.
- Surface-face construction takes seven explicit Boolean selectors (planes,
  cylinders, spheres, cones, lines, points, circles).
- Direct CAD Access requires an explicit surface compatibility mode; both QDAS
  operations require the caller's date/time stamp.
- General relationship statistics return Max Deviation without an inferred
  absolute-value guarantee. Cone properties omit cut length; points-to-objects
  statistics omit average deviation; feature-check reporting omits the later
  failed-vectors-only option.
- Enhanced Cloud and the three later system-string choices are absent. Reserved
  wire values stay reserved; remaining choices retain their original numbers.
- Instrument names retain the exact value supplied by the caller. The server
  validates against the 185 reviewed 2024 literals, including `PMT Arm 4m 7 dof`.

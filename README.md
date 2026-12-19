# Briosa JavaScript/TypeScript clients

[Documentation](https://briosa.dev/) | [API Reference](https://briosa.dev/api/javascript) | [First MP Command](https://briosa.dev/docs/getting-started/first-request)

Independent exact-target clients for the [Briosa SpatialAnalyzer bridge](https://github.com/spatialanalyzer/briosa).

Before installing Client 0.8.0, check that npm lists it for your exact target.

| SpatialAnalyzer target | Product guide | Client for Server 0.14.0 | Client for Server 0.13.1 |
| --- | --- | --- | --- |
| 2024.1.0508.5 | [SA 2024](targets/2024.1.0508.5/README.md) | 0.8.0 or 0.7.0 | 0.6.0 |
| 2026.1.0529.7 | [SA 2026](targets/2026.1.0529.7/README.md) | 0.8.0 or 0.7.0 | 0.6.0 |

## Client 0.8.0 and Server 0.14.0

Client 0.8.0 targets
[Server 0.14.0](https://github.com/spatialanalyzer/briosa/releases/tag/v0.14.0)
for the same SpatialAnalyzer release. That stable server reports revision 1.
The client requires compatibility major 4, revision 1 or later, both at
installation selection and at live discovery. It rejects Server `0.14.0-dev.2`
and Server 0.13.1 and earlier. For source tests, use `0.14.0-dev.4`. Avoid
`0.14.0-dev.3`, which also reports revision 1 and lacks most item inputs.
Node.js and module loading requirements match Client 0.7.0.

- 95 inputs in 90 functions and methods change from `CollectionObjectName` to
  `CollectionItemName`. They name relationships, reports, report templates,
  charts, events, dimensions, scale bars, calibration appliance nodes and TCP
  fixtures.
- `constructTcpFixture` returns a `CollectionItemName`.
- The functions, methods and their argument names stay the same. Check the
  fields inside each reference, including any you construct in JavaScript.
- The strict `getRelationshipAssociatedData` keeps a leading U+FEFF in a
  returned point name, as `getRelationshipAssociatedDataWithOutputs` does.

See [Migrating item references](docs/item-reference-migration.md) and
[Migrating TCP fixture references](docs/tcp-fixture-item-migration.md).
Published Client 0.7.0 keeps its object signatures and its revision 0 minimum.

## Client 0.7.0 and Server 0.14.0

Use this pairing to keep the object signatures of published Client 0.7.0.
Client 0.7.0 requires compatibility major 4, revision 0 or later, both at
installation selection and at live discovery. It rejects Server 0.13.1 and
earlier. Keep the published Client 0.6.0 for Servers 0.10.0 through 0.13.1.
Both client versions have the same Node.js and module loading requirements.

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

## Choosing a client version

Match your server version and exact SA release. Check your Node.js
version against the table below first, and read
[Changes in Client 0.6.0](#changes-in-client-060) before you upgrade from
Client 0.5.x.

| Client | Node.js | Module loading | Briosa Server |
| --- | --- | --- | --- |
| 0.8.0 | 20.19 or later in 20.x, 22.13 or later in 22.x, 23.5 or later in 23.x, and 24.x through 26.x | `import`, `await import('briosa')`, and `require('briosa')` | 0.14.0 |
| 0.7.0 | 20.19 or later in 20.x, 22.13 or later in 22.x, 23.5 or later in 23.x, and 24.x through 26.x | `import`, `await import('briosa')`, and `require('briosa')` | 0.14.0 |
| 0.6.0 | 20.19 or later in 20.x, 22.13 or later in 22.x, 23.5 or later in 23.x, and 24.x through 26.x | `import`, `await import('briosa')`, and `require('briosa')` | 0.10.0 through 0.13.1 |
| 0.5.0 through 0.5.3 | 20.19 or later | `import` and `await import('briosa')` | 0.10.0 through 0.13.1 |

Clients 0.5.0 through 0.6.0 work with Briosa Server 0.10.0, 0.10.1, 0.10.2,
0.11.0, 0.12.0, 0.13.0, and 0.13.1 for the same exact SA release and do not
work with Server 0.9.x or earlier. Client 0.4.x works with Server 0.9.x, and
clients 0.4.x and earlier do not work with Server 0.10.0 or later; published
Client 0.4.0 rejects Server 0.13.0 before launch.

Client 0.5.0 was tested with Server 0.10.0. Client 0.5.1 also
reads what Server 0.10.1 adds, and works with Server 0.10.0 as Client 0.5.0
does. Client 0.5.2 works with the same servers as Client 0.5.1 and has the same
API.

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
Clients 0.5.0 through 0.5.3. On both targets it accepts
`SetRelationshipAssociatedData` with one or more of its four lists. On SA
2026.1.0529.7 it accepts `ExtractGeometryFromPointClouds` without bounding
points. Client 0.6.0 makes those inputs optional, so use Server 0.13.1 when
you leave one of them out. Server 0.13.1 also exits with code 2 for any
invalid configuration and with code 3 when it cannot bind its endpoint. See the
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
server line. A server minor release changes the second number. It can add
features while keeping the same clients, as Server 0.11.0, Server 0.12.0, and
Server 0.13.0 do, or it can require a client upgrade. Each release's notes
state which client versions work with it; see the
[server versioning and compatibility guide](https://github.com/spatialanalyzer/briosa/blob/main/docs/versioning.md).

Each 0.8.0 package pins the `0.14.0-dev.4` protocol for its target. CI checks that it
rejects Server 0.9.2 and Server 0.13.1 before launch. Each published 0.7.0
package pins the `0.14.0-dev.2` protocol. Client package versions are
independent of the Briosa server version. See [Releasing](RELEASING.md) for
registry publishing and validation.

Package names include the SA target; application namespaces/imports remain stable.
See each product guide for installation and examples. Run development commands
from the chosen `targets/<exact-sa-release>/` directory. CI validates both products.

SpatialAnalyzer, its SDK, and a license are required separately for real work.
Portable checks do not establish licensed runtime validation. Broader licensed
runtime CI and enterprise Artifactory verification remain outstanding before v1.0
promotion.

## Changes in Client 0.6.0

Client 0.6.0 follows Client 0.5.3 on both targets and keeps every 0.5.3 fix.
It pins the same protocol artifact and works with the same servers. Each
product guide has the full upgrade notes.

- **Node.js.** Client 0.6.0 sets `engines.node` to
  `^20.19.0 || ^22.13.0 || >=23.5.0 <27`. It leaves out Node.js 21.x, 22.0
  through 22.12, 23.0 through 23.4, and 27 or later, all of which Client
  0.5.x accepts. On one of those versions `npm install` prints an
  `EBADENGINE` warning. With npm's `engine-strict` setting turned on, the
  install stops with an `EBADENGINE` error. Stay on Client 0.5.3 until you
  can move to a supported version.
- **Module loading.** Synchronous `require('briosa')` now loads the same ES
  module build as `import` and `await import('briosa')`. Existing ES module
  imports need no change. In a CommonJS TypeScript file, TypeScript 6.0.3
  accepts `import briosa = require('briosa');` with `module` set to
  `NodeNext` or `CommonJS`. With TypeScript 5.6.3 and `NodeNext`, keep
  `await import('briosa')` and add `with { 'resolution-mode': 'import' }` to
  type-only imports. With `@bufbuild/protobuf` 2.13.0, upgrade to
  TypeScript 6.0.3 or set `skipLibCheck` to `true` on 5.6.3.
- **Optional inputs.** You can leave out `saReportTemplate` in
  `makeNewSaReport` with every server from 0.10.0 through 0.13.1. With
  Server 0.13.1 you can leave out up to three of the four lists in
  `setRelationshipAssociatedData` and, on SA 2026.1.0529.7 only,
  `boundingPoints` in `extractGeometryFromPointClouds`. Servers 0.10.0
  through 0.13.0 still require all four lists and the bounding points.
  SpatialAnalyzer can reject a combination the server accepts. In licensed
  checks on a plane-fit relationship on each target, sending only
  `objects` returned MP code 3.
- **Absent, null and empty values.** An absent or `undefined` property
  leaves the field out of the request. `null` raises a local `TypeError`.
  An empty list is sent as present and empty, and every server from 0.10.0
  through 0.13.1 rejects it for these inputs.

## Changes in Client 0.5.3

Use Node.js 20.19 or later. Existing ES module imports keep working.
CommonJS applications can use `await import('briosa')` inside an async
function. Synchronous `require('briosa')` remains unsupported in 0.5.x.

- The client now exports frozen objects for 65 more enums. For example, you
  can use `FrameAxis.x` at runtime as well as `FrameAxis` as a type.
- Startup timeouts cover Windows discovery. Startup errors distinguish an
  installation that changed after selection from a protection check failure.
- The client checks scalar types and 32-bit integer ranges before dispatch.
  It rejects command timeouts that exceed the supported range. If
  `onMpCompletion` throws after the operation completes, the caller receives
  the same error and the client does not retry the call.

## Stable imports

Select the exact SpatialAnalyzer package through an npm alias. This command
installs Client 0.7.0 with object signatures for Server 0.14.0.

```sh
npm install --save-exact briosa@npm:@spatialanalyzer/briosa-2024.1.0508.5@0.7.0
```

For typed item references, change the final version to `@0.8.0` once npm lists
that release for your target. Use Server 0.14.0, which reports compatibility
4.1.

```ts
import { createBriosaClient, getWorkingDirectory } from 'briosa';
```

For SA 2026, replace only the target in the installation command with
`2026.1.0529.7`. The published distribution keeps its target-qualified name.

Upgrading from Client 0.4.0 to Client 0.5.0 requires application changes; use
Briosa Server 0.10.0, 0.10.1, 0.10.2, 0.11.0, 0.12.0, 0.13.0, or 0.13.1 with
the new client. The
breaking changes, including the request
defaults and argument rules that changed, the removed operations, partial
success, and the new discovery fields, are described in the
[Client 0.5 migration guide](docs/client-0.5-migration.md). The 0.3.0 API naming
changes are described in the
[MP argument migration guide](docs/mp-argument-name-migration.md).

Upgrading from Client 0.5.0 to Client 0.5.1 needs no application changes. With
Server 0.10.1 and later, Client 0.5.1 reports why the server denied a call
(`BriosaOperationError.policyDenial`), describes each operation's request
options and denial in discovery, exposes the server's lifecycle bounds and
configured interaction mode on the server snapshot, and sizes an omitted
startup budget from the server's published startup allowance. With Server
0.10.0 these values report "not available" and behavior is unchanged. Each
product guide describes the additions.

Upgrading from Client 0.5.1 to Client 0.5.2 needs no application changes. With
Clients 0.5.0 and 0.5.1, a call following a large response on the same
connection could occasionally receive no reply. The investigation observed this
symptom with Briosa Server 0.10.0 and a 0.10.1 development build.
<https://github.com/spatialanalyzer/briosa/issues/450>

Client 0.5.2 raises the HTTP/2 receive window from 65,535 bytes to 16 MiB on
each stream and on the shared connection. With one unary call at a time, this
leaves room for the largest response the client accepts, including its
five-byte gRPC prefix. Concurrent responses share connection credit and can
still have to wait. The server needs a patched ASP.NET Core runtime to fix the
underlying defect. <https://github.com/dotnet/aspnetcore/pull/70100> Each product guide describes the change.

Upgrading from Client 0.5.3 to Client 0.6.0 starts with the Node.js check
under [Changes in Client 0.6.0](#changes-in-client-060). Code that uses
`import` or `await import('briosa')` needs no change, and calls that already
supply every input keep sending the same values. TypeScript code that reads the newly
optional input properties must check for `undefined`. Wrappers and test
doubles that implement the public functions must accept the wider inputs.

Upgrading from Client 0.7.0 to Client 0.8.0 starts with Server 0.14.0, which
reports revision 1. Install Client 0.8.0 by its exact version, then follow the
two migration guides for the affected calls. To try it first, pin Server
`0.14.0`. For a source test, select `0.14.0-dev.4` by its full version with
`allowPrerelease: true`. After the trial, reinstall the client version and the
server you used before.

The default `startupTimeoutMs` is 120000 (two minutes) instead of 30000 in both
products. It is sized from the server's default lifecycle bounds; see
[startup and lifecycle time budgets](docs/design/v1-public-api-contract.md#startup-and-lifecycle-time-budgets).
With Server 0.10.1 and later, Client 0.5.1 lengthens an omitted budget to fit
the startup allowance that the server publishes, never below two minutes; a
value you set always wins.

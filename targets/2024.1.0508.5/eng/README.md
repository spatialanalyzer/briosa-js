# Engineering Workflows

`import-protocol-artifact.mjs` verifies one schema-3 Briosa protocol ZIP and its
adjacent checksum. `--update` regenerates the private grpc-js TypeScript
transport and records the exact artifact, source, schema, descriptor, package,
generation-contract, and SA-target identities. Verification mode regenerates
in a temporary directory and fails on identity, toolchain, file-list, or
generated-byte drift.

```powershell
node ./eng/import-protocol-artifact.mjs `
  --artifact C:\path\to\briosa-protocol-0.14.0-dev.4-sa-2024.1.0508.5.zip `
  --update `
  --source-channel source_commit_bootstrap
```

Generated transport modules are private implementation details. Handwritten
public interfaces, lifecycle orchestration, mappings, and errors live outside
`src/generated` and never expose generated or grpc-js values.

`Test-Conformance.ps1` verifies the immutable package named by
`conformance.lock.json`, then runs the shared Briosa scenario runner against the
public-API-only `tools/conformance.ts` fixture. When the runner has
`-OptionalScenario` and its contract lists the optional `large-result`
scenario, the script requests it, except on the `-ExpectIncompatible` path,
and records the requested optional scenarios in the evidence. In that scenario
the fixture reports the UTF-8 length and lowercase SHA-256 of the working
directory the client returned, never the value. The fixture uses only public
API that Client 0.5.0 already has, so the server's retained-client gate can run
it against the published 0.5.0 package. The package supplies the real
Briosa server plus a portable fake SDK/application host, so lifecycle,
compatibility, capability, failure, interruption, worker-loss, recovery, and
cleanup behavior can run in ordinary Windows CI without SpatialAnalyzer or a
license.

Run all commands from this exact-target directory. `Test-Conformance.ps1` runs
headlessly with `Briosa__Desktop__Mode=Disabled` for its child processes and restores
the caller's prior value. The package consumer check installs the actual local
package and validates the stable public namespace/import without launching SA.
It installs with `engine-strict`, checks the installed entry points and
`engines.node`, and runs a plain `require('briosa')`, CommonJS compiled by
TypeScript under `NodeNext` and `CommonJS`, a dynamic import, and an ES module
import. Each must run without a warning, and `require` must return the same
exports as `import`. CI repeats the check on the lowest supported Node.js
version of each release line.
It also type-checks `tests/compat/structural-0.5.0.ts`, a program written
against the Client 0.5.0 declarations, against the packed declarations, with
and without `exactOptionalPropertyTypes`; `npm test` checks it against the
source in both modes. `tests/compat/relationship-lists.ts` gets the same
checks. It supplies and omits the inputs that Client 0.6 made optional.
`tests/compat/tcp-fixtures.ts` checks that each TCP fixture signature takes or
returns an item reference and refuses an object reference.
`tests/compat/item-references.ts` checks the other 91 inputs that became item
references, and that the report template is the only optional one.

CI compares the packed declarations with four published packages. Run
`npm run package:declarations` for 0.5.0. Add `-- --release <version>`
to check 0.5.2, 0.6.0 or 0.7.0.
Each public type must accept the published values and fit existing code. Each
value must be usable where its published counterpart was. For both 0.5.x packages, the `widenedIn060` list
in the script names the input properties that Client 0.6 made optional. Such a
type must match the published one once those properties are supplied, and each
listed property must have been required and now be optional. For 0.6.0 and
0.7.0 the comparison allows no further widening.
The `retyped` map names the 95 input properties that changed from object to item
references, by input type. `constructTcpFixture` also changed its result. The
script rewrites only those in its copy of the published declarations, then
compares everything as before. It then restores the published text and fails
unless the comparison rejects exactly the 90 input types in the map. The check downloads
the selected tarball from npm and verifies its SHA-256. For an offline check,
use `npm run package:declarations -- --release <version> --baseline <tarball>`
with a cached copy of that release.

The importer also copies the server-owned installation selection fixtures.
Runtime compatibility is independent of the generation artifact build.
`Test-Conformance.ps1 -LockPath <lock> -EvidencePath <new-report.json>` runs
another exact, hash-verified server fixture and retains portable evidence.
Use `-ExpectIncompatible` with the default lock (Server 0.9.2) and
`previous-conformance.lock.json` (Server 0.13.1). Client 0.8.0 must reject
each installation before launch.

`Test-CurrentServerConformance.ps1` builds the exact `0.14.0-dev.4` generation
source that `protocol.lock.json` pins and writes its own conformance lock.
The current runner keeps a rejected scenario's server log digest, fixture
output, and server log files in the folder that
`BRIOSA_CONFORMANCE_DIAGNOSTICS_DIRECTORY` names; CI sets one per conformance
step and uploads them when a job fails. The frozen 0.9.2 runner ignores that
variable, and its only scenario rejects the installation before any server
starts.
`Test-PackageCompatibility.ps1` exercises the actual packed client against both
rejected versions and the matching server.

The server's retained-client checks call `Test-PublishedClientConformance.ps1`.
Pass `-RequiredContractMajor` from the tested package's inventory entry.
For example, use `3` for a published 0.5.x package even when running it
from this checkout. `Test-PackageCompatibility.ps1` supplies `4` for the new
local package. The published-client script verifies the package digest and
identity, creates an isolated consumer, and runs the public-API fixture without
referencing client runtime source. JSON evidence identifies local versus public
package origin and records fake-SDK validation separately from licensed SA work.

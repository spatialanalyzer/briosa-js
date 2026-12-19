# Releasing npm clients

Client `0.8.0` targets
[Server `0.14.0`](https://github.com/spatialanalyzer/briosa/releases/tag/v0.14.0)
for both SA releases. It requires compatibility major 4, revision 1 or later.
Published Client `0.7.0` targets Server `0.14.0` with revision 0 or later.
Upgrade client and server together. Client `0.6.0` supports Servers `0.10.0`
through `0.13.1`. Clients `0.7.0` and `0.8.0` reject those versions and Server
`0.9.2` before launch.

The published 0.7.0 packages use the `0.14.0-dev.2` protocol checkpoint.
The 0.8.0 packages use `0.14.0-dev.4` and the
[item reference migration](docs/item-reference-migration.md). Check both
packages against the server revision pinned in each `protocol.lock.json`.
Do not check them against `0.14.0-dev.3`. That checkpoint reports revision 1
and lacks most item inputs.

This procedure does not establish licensed runtime or enterprise Artifactory
validation, which remain outstanding before v1.0 promotion.

| Item | Client 0.8.0 | Client 0.7.0 |
| --- | --- | --- |
| Package version | `0.8.0` for both targets | `0.7.0` for both targets |
| Previous release | `0.7.0` | `0.6.0` |
| Node.js | 20.19 or later in 20.x, 22.13 or later in 22.x, 23.5 or later in 23.x, and 24.x through 26.x | The same |
| Module loading | `import`, `await import('briosa')`, and `require('briosa')` | The same |
| Protocol checkpoint | `0.14.0-dev.4` | `0.14.0-dev.2` |
| Briosa Server | `0.14.0` on compatibility major 4, revision 1 or later | `0.14.0` on compatibility major 4 |
| Rejection fixtures | `0.9.2` and `0.13.1` | `0.9.2` and `0.13.1` |

## Registry setup

For each package, configure a trusted publisher for GitHub organization
`spatialanalyzer`, repository `briosa-js`, workflow `release.yml`, environment
`npm`, with direct `npm publish` allowed. The workflow uses Node 24.21.0 and its
bundled npm, which support OIDC and provenance.

For the first release only, npm requires the packages to exist before adding
trusted publishers. Download the archives from a successful dry run on `main`
(step 2 below), log in locally with `npm login`, and publish those exact archives
with `npm publish <archive.tgz> --access public --ignore-scripts`. Complete the npm
2FA prompt, then add each trusted publisher. Do not publish placeholder packages.
The initial local upload has no GitHub OIDC provenance; subsequent workflow
publishes use provenance. Do not rerun publication of that same immutable version.

Create the GitHub environment `npm`. Restrict its deployments to the branch
`main` (no tags), require the maintainer as reviewer, and turn off administrator
bypass. Trusted-publisher repository, workflow, and environment names must match
exactly and stay unchanged. Only the publishing job receives `id-token: write`, and
only the draft-release job receives `contents: write`; builds have read-only
permissions and never receive publishing credentials.

## Release procedure

Releases are published by dispatching `release.yml` on `main`, so only reviewed
code is published. The `v<version>` tag is created last, when the maintainer
publishes the draft GitHub release.

1. Update both targets' package versions together, review the PR, and merge with
   all CI checks passing. Keep target-specific package names and stable imports.
   In the same PR, check both target READMEs, written for a published package
   rather than a development checkout:
   - the compatibility paragraph under "Server selection" describes the
     release: its version, the behavioral contract it requires, and the
     servers it rejects;
   - the "Package Identity" install command installs the release version from
     the registry with no local file path and saves the exact version using
     `npm install --save-exact briosa@npm:@spatialanalyzer/briosa-<target>@<version>`.
   - when `engines.node` changes, each target README states the new range,
     the Node.js versions it leaves out, and what an `engine-strict` install
     does on those versions. The table above carries the new range.

   Each target README is that package's npm README, so it ships as written;
   0.4.0 and 0.5.0 both shipped development-checkout wording.

2. Optional dry run: dispatch `release.yml` on `main`, or on a branch, with
   `version=<version>` and `publish=false`. It runs the release checks and the
   complete CI matrix (protocol drift, conformance, tests, formatting, packaging,
   and installed-package smoke checks) and publishes nothing. Download the
   `packages-<SA target>` artifacts when needed for inspection.
3. Dispatch `release.yml` on `main` with `version=<version>` (without `v`) and
   `publish=true`. The workflow rejects tag refs, branches other than `main`, a
   version that differs from either target's package version, wrong target
   identities, and an existing `v<version>` tag at another commit. It rebuilds and
   validates both targets, then creates a draft GitHub release for `v<version>` at
   the run's commit with generated notes, before any registry write. The draft
   step fails if that tag's release is already published or a draft for it
   belongs to another commit; a draft for the same commit is reused. The run
   then waits for the `npm` deployment approval.
4. The maintainer approves the deployment. Publishing downloads only artifacts from
   its own successful workflow run. No source build runs in the publishing job.
5. Verify installation from the actual registry in a clean consumer environment
   for each target. Check package version, exact SA target, and the stable public
   namespace/import. Use a Node.js version that the release's `engines.node`
   accepts, and load the package with both `import` and `require` when the
   release supports both. These checks must not start SpatialAnalyzer.
6. Complete the draft: link both registry packages and record the publishing run
   and clean-consumer verification results. Publishing the draft creates the
   `v<version>` tag at the release commit.

Agents never approve environment deployments or publish draft releases; the
maintainer does both.

## Partial failures

Registry versions are immutable. Publication is not atomic across the two
products. Inspect registry state after any failed or interrupted run before
retrying. Rerun only failed jobs when one target succeeded; a rerun of failed jobs
reuses the same commit, version, and draft release, and needs the deployment
approval again. Do not overwrite, delete, or silently skip an existing release. If
a published artifact needs a change, review and publish a new patch version. A
draft left by a run that published nothing can be deleted before dispatching again.

## Workflow action pins

Every remote action is pinned to a full commit SHA with a version comment.
GitHub's Actions setting "Require actions to be pinned to a full-length commit
SHA" is on, so a workflow that references a tag or branch fails to start.
Dependabot proposes grouped pin updates weekly, once a release is a week old.
Before merging one, check that each new SHA is the upstream tag's commit. Don't merge one while a release run is
in progress: it changes workflow files on `main`, which can make GitHub refuse the
draft release.

## If the draft release is refused

GitHub does not let the workflow token create a release whose commit has workflow
files that differ from `main`, for example when a workflow change merges while the
run waits. The draft step then fails before anything is published, and its job
summary repeats these steps. To release the approved commit unchanged:

1. Push the tag at the run's commit with your own credentials over SSH:
   `git push git@github.com:spatialanalyzer/briosa-js.git <commit>:refs/tags/v<version>`.
   The release tag ruleset lets organization owners create it.
2. Use **Re-run failed jobs** on the same run. With the tag in place GitHub creates
   no tag, so the draft and publishing continue from the same commit and packages.
3. If the draft is still refused, create it on the Releases page from the existing
   tag, save it as a draft, and use **Re-run failed jobs** again. The draft step
   reuses a draft whose tag points at the run's commit.

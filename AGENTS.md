# Briosa JavaScript client agent guide

This repository contains a thin generated client. Public protocol and command semantics belong to `spatialanalyzer/briosa`, not here.

- Consume only an exact, verified Briosa protocol artifact recorded in `protocol.lock.json`.
- Never hand-edit `src/generated`; update it through `eng/import-protocol-artifact.mjs`.
- Keep hand-written code limited to idiomatic Node.js transport adapters, packaging, deadlines/cancellation, presence handling, 64-bit semantics, and typed errors.
- Do not add hand-maintained per-command transports or duplicate shared protocol policy.
- Do not parse gRPC status text. Decode the value-free `briosa-operation-error-bin` trailer.
- Never automatically replay an ambiguously completed operation. Preserve execution disposition, recovery guidance, replay guidance, and replay safety separately.
- Ordinary builds and tests must not require SpatialAnalyzer, a license, proprietary SDK binaries, or vendor documentation.
- Run locked install, build, tests, linting, formatting, package creation, protocol drift verification, and shared conformance in proportion to the change.

GitHub issues and the organization roadmap are the planning source of truth. Keep changes scoped to the active client issue and link a PR with `Closes #<number>` only when all acceptance criteria are met.

## Exact-target products

- Work in `targets/<exact-sa-release>/`; each product owns its source, locks, tests, tooling, and package metadata.
- Run build, regeneration, conformance, and packaging from that target directory.
- Do not reference another target's runtime source or generated transport.
- CI must cover both supported targets explicitly. Package versions are independent of server versions.

## Verification

Follow Briosa's [software verification strategy](https://github.com/spatialanalyzer/briosa/blob/main/docs/architecture/verification-strategy.md); do not duplicate shared verification policy here. JavaScript/TypeScript client delta:

- Ordinary CI stays fake-server and conformance-only.
- Behavioral PRs state the 3-line acceptance expectation and undergo a fresh-context post-test verification audit.
- Pre-release validation plugs into Briosa's local licensed real-client holdout check.

---
doc_type: runbook
project: workspace
status: active
truth_mode: maintained
created: 2026-10-06
verified: 2026-12-23
verified_by: manual
verification_scope: Candidate identity and release contract; publication and active-session loading require separate acceptance
---

# Release maintenance

Applies only to chenhaoxiang/pi-subagents. The community project remains [nicobailon/pi-subagents](https://github.com/nicobailon/pi-subagents).

## Branch and version contract

- `main` integrates our fixes and is the GitHub default/release branch. Topic branches use pull requests and regular merges.
- `upstream-main` mirrors only the community `main` exactly; never add documentation, version bumps, merge commits, or fork fixes to that mirror. Existing historical branches are retained.
- The `upstream` remote fetches only `refs/heads/main` and has push URL `DISABLED`. Refresh the mirror with a normal fast-forward push; if it has diverged, stop and preserve both tips rather than force-pushing.
- Package version: `<community-base-version>-fork.<N>`; release tag: `v<package-version>`. N starts at 1 and increments for each fork release on the same community base. Never reuse tags or replace published assets.
- `-fork.N` identifies a maintained fork; GitHub Releases are marked stable/latest, not experimental prereleases. This does not change SemVer ordering in npm.

## Baseline for this release

Candidate `0.91.0-fork.3` integrates community `main` through `5d9cde8a` — official `v0.91.0` (`ada4dc14`, including Pi 1.10 MCP server namespace readiness, settings-based `worktreeSetupHook`, file-lease/capacity/claim race hardening, delivery durability, explicit `subagent_resume` option validation, and `pi-rust` binary host recognition) plus 2 post-tag commits (Windows background process survival `#3565` and Windows timeout test margin `#3567`) — while retaining the maintained fork's heterogeneous-model fallback, activity-based `idleTimeoutMs`, runner/host compatibility, UNKNOWN reconciliation, MCP readiness probe hardening, and fail-closed recovery behavior. It does not migrate live sessions, wait stores or missions during source synchronization.

Previous release **0.91.0-fork.2** (`c0e6288c47c30cef8c7ac63d512c62a038b3bcd7`) remains unchanged for rollback. Continue to enforce wait-record v2 and mission schema 2 coexistence boundaries. Do not delete retained fork copies or replay UNKNOWN work.

## Publish every version

1. Fetch origin/main and create an isolated worktree from the latest remote integration branch. Keep all pre-existing dirty work untouched.
2. Merge only reviewed community changes when needed; resolve conflicts without discarding fork fixes. Update package version, lockfile metadata (when present), and both README files.
3. Run lint, typecheck, `npm run build:pkg`, and targeted fork/package/peer-loader/background-wait regressions. Required GitHub CI must pass: Linux/Windows unit/integration shards, official standalone, Bun workflow, nested-wait, loader capability and clean installs. Distinguish those results from any unrun full local macOS suite; do not claim all local platform tests passed. Review the exact diff and required CI.
4. Merge the PR normally, then verify the remote main contains the validated head.
5. At that exact main commit, run `npm run build:pkg` then `npm pack ./dist-pkg --ignore-scripts --pack-destination tmp/release`. Package only compiled dist-pkg; the source manifest remains private. Inspect/extract the tarball and smoke-load it in an isolated Pi agent directory without model requests.
6. Write `release-manifest.json` using `schemaVersion: 1`, the actual package GitHub `repository`, exact package `version`, `tag: "v<version>"`, the exact 40/64-hex `sourceCommit`, and top-level 64-hex `packageSha256` for the tarball bytes. A top-level `packageFilename` may name the asset. Keep community base and mirror tip. An existing nested `package` object may remain, but `package.sha256` must equal `packageSha256` and its filename/size must describe those same bytes; never substitute the manifest hash or a source archive hash. This keeps new assets directly consumable by existing release-provenance readers. Generate `SHA256SUMS` for both the tarball and manifest. Never rewrite older immutable manifests/assets to retrofit this contract.
7. Create a GitHub Release with `gh release create v<version> --target <exact-main-sha> --latest`, attaching the tarball, manifest and checksums. Never run `npm publish` against the upstream author's package.
8. Download the published assets afresh, verify `shasum -a 256 -c SHA256SUMS`, and smoke-load the downloaded package. Record the PR, tests and installation limitations in release notes.

## Installation

See [the 0.91.0-fork.3 maintenance record](maintenance/2026-12-23-community-0.91.0-fork.3.md) for this candidate's exact source, validation and release/install boundaries.

Prefer the pinned git command in README. For offline/artifact installs, download the three release assets into a temporary directory, verify the checksums, then extract the package into a permanent user-owned package directory and run `pi install /absolute/path/to/package`. Do not leave an active install under a temporary release directory. Restart Pi after this upgrade; disk updates do not replace code already loaded by an active session. Let active work finish before restarting.

Keep the previous release/source available for rollback. Never force-stop unrelated active children or silently replace a custom experimental installed package.

## 中文摘要

`main` 是保留我们修复的维护主线，`upstream-main` 只镜像社区主分支。版本使用社区基线加 `-fork.N`，每次通过测试的版本都发布固定 tag、GitHub Release、可安装包、来源清单和 SHA-256 校验文件。社区镜像领先不代表该新功能已进入本次发布；不能用纯社区树覆盖我们的修复。安装后需重启或 reload，已有会话不会自动切换。

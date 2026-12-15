# EDGEWORK verification — Codex measurement lane

Reviewer: `codex-2309`, 2026-11-23. Frozen base `e120f21` plus
`r4-final.patch` (`868be3727a524470c902d839050b977e8a060dae14d5afd92055e99158854b80`).
The primary worktree was read-only throughout; all execution occurred in the detached review
worktree `/home/kill/work/edgework-review-codex`.

## Result

**GREEN.** Five valid full Ice Lab runs all returned `1147 pass / 0 fail / 1 todo`, including two
under concurrent pure-Node bridge load. The primary's unidentified one-off failure did not recur,
so there is no failing Ice Lab test name to report. All six D8/D9 behavioral checks independently
matched the claimed state transitions, exit codes, hashes, and cleanup.

## Setup note

`npm ci --prefix tools/ice-lab` returned `EUSAGE` because this zero-dependency package has no
`package-lock.json`; no package was installed. The requested direct Node command needs no
dependencies and ran under Node `v26.13.1`.

Three initial sandboxed attempts were discarded: the managed sandbox interfered with nested Node
subprocess capture, producing repeat file-level failures in `demo.test.ts`, `replay.test.ts`,
`two-sided-report.test.ts`, and `validate.test.ts` (138 file tests rather than 1148 test cases).
The diagnostic `node --test --test-isolation=none test/demo.test.ts` failed sandboxed because its
child's stdout was empty, then passed immediately outside the sandbox. All measurements below are
unsandboxed runs matching the primary/Qwen execution environment.

## Flake watch

Command for every valid run:

```sh
nice -n 10 node --test --test-reporter=tap test/*.test.ts
```

Runs 4 and 5 overlapped this pure-Node load from the repository root:

```sh
nice -n 10 node --test games/ice-run-godot/tests/*.test.mjs
```

| Run | Context | Tests | Pass | Fail | Todo | Exit | Duration | `/proc/loadavg` before → after |
|---|---|---:|---:|---:|---:|---:|---:|---|
| 1 | solo | 1148 | 1147 | 0 | 1 | 0 | 20.705 s | `11.17 9.71 6.86` → `15.14 10.77 7.28` |
| 2 | solo | 1148 | 1147 | 0 | 1 | 0 | 20.174 s | `15.14 10.77 7.28` → `17.56 11.65 7.64` |
| 3 | solo | 1148 | 1147 | 0 | 1 | 0 | 20.219 s | `17.56 11.65 7.64` → `19.73 12.58 8.04` |
| 4 | concurrent bridge | 1148 | 1147 | 0 | 1 | 0 | 34.046 s | `19.11 14.18 9.01` → `27.67 17.09 10.18` |
| 5 | concurrent bridge | 1148 | 1147 | 0 | 1 | 0 | 25.849 s | `27.67 17.09 10.18` → `29.08 18.38 10.80` |

The only `not ok` in each TAP file is the known todo #233, *“the review's floor figures hold on
every steady case”*. It remains in the todo bucket and never contributes to `fail`.

The bridge load itself timed out one test in run 4 (`real host saves a career, reloads training
and replays without awarding XP`, 15.009 s) and exited 1; it passed in run 5 and exited 0. This is
load-generator context, not an Ice Lab failure, and is not assigned C1 because the bridge suite was
run beyond its normal load envelope solely to stress Ice Lab. Raw load TAP is retained.

## D8/D9 independent behavioral verification

Both patches passed `git apply --check`, first individually against r4, then were applied D8 → D9
only in the review worktree. A real export established a good 218-file checksummed package before
the six checks.

| Test | Verdict | Command / observed output |
|---|---|---|
| D8-1 crash-state recovery + failed export | **GREEN** | Moved `linux` → `linux.previous`, created `linux.staging`, then `GODOT_BIN=/bin/false nice -n 10 node .../export.mjs`: exit `1`; before=`linux.previous linux.staging`; after=`linux`; `sha256sum -c SHA256SUMS` exit `0`, `218` OK; no previous/staging residue. |
| D8-2 normal-state failed export | **GREEN** | Same forced failure from normal `linux`: exit `1`; full before/after file-hash manifests `diff` exit `0`; package checksum exit `0`, `218` OK; after=`linux` only. |
| D8-3 real export clean swap | **GREEN** | `nice -n 10 node .../export.mjs`: exit `0`; `Linux build ready ... (e120f21, 218 checksummed files)`; checksum exit `0`, `218` OK; after=`linux` only. |
| D9-1 prepare failure restores runtime | **GREEN** | Ran export with `PATH` containing only a symlink to Node: exit `1`, `spawnSync ffmpeg ENOENT`; full runtime before/after hash-manifest `diff` exit `0`; `runtime.previous` absent; package checksum exit `0`, `218` OK. |
| D9-2 Godot failure keeps fresh runtime | **GREEN** | `GODOT_BIN=/bin/false nice -n 10 node .../export.mjs`: exit `1`; `runtime/tracks.json` present; `runtime.previous` absent; package before/after hash-manifest `diff` exit `0`; checksum exit `0`, `218` OK; exports=`linux` only. |
| D9-3 real export rejects planted stale module | **GREEN** | Planted empty `runtime/stale-module.js`, then real export: exit `0`; sentinel absent from source runtime, package, and `SHA256SUMS` (`rg` exit `1`); `runtime.previous` absent; checksum exit `0`, `218` OK; exports=`linux` only. |

No new D8/D9 issue was found. No proposed fix was written.

## Post-landing watch

Not run: as of report completion, Porter had delivered no message that the primary landed D8/D9
and no new frozen snapshot/hash. Per the lane instructions, the primary's moving worktree was not
used as a source of truth. Once the primary supplies a new patch plus SHA-256, rerun controller,
distribution, bridge, and Ice Lab against that frozen snapshot.

## Artifacts

- `flake-watch-codex-run1.tap` … `flake-watch-codex-run5.tap`: complete valid Ice Lab TAP.
- `flake-watch-codex-bridge-load-run4.tap`, `flake-watch-codex-bridge-load-run5.tap`: concurrent
  load TAP.
- `d8-d9-verification-codex.log`: concise exit/hash/residue evidence.


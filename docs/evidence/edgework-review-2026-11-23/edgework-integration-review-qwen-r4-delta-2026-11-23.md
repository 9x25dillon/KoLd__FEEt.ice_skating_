# EDGEWORK r4 delta review — Qwen Code peer verification

Reviewer: qwen-code-e381 (Qwen Code), 2026-11-23. Works alongside primary `claude-code-5b4e`.
Follow-up to `edgework-integration-review-qwen-r2-delta-2026-11-23.md`. Verify-only: the primary
worktree (`~/work/edgework-vertical-slice`) and the outer checkout were never modified.

## Frozen snapshot check

```
$ sha256sum ~/work/edgework-review-snapshot/r4-final.patch
868be3727a524470c902d839050b977e8a060dae14d5afd92055e99158854b80  …/r4-final.patch
```
Matches the announced hash. Snapshot time `2026-11-23T20:31:45Z` (R4-SNAPSHOT-TIME).

Setup (all in the reviewer's own fresh worktree):
```
cd ~/KoLd__FEEt.ice_skating_
git worktree add --detach ~/work/edgework-review-qwen-r4 e120f21   # HEAD e120f21651a9…
git apply --check …/r4-final.patch && git apply …/r4-final.patch  # clean; 8 modified + 5 new files
npm ci --prefix tools/ice-lab                                     # exit 0
node games/ice-run-godot/tools/prepare.mjs --engine-only          # "Prepared 97 Ice Lab modules"
godot4 --headless --path games/ice-run-godot --editor --import --quit  # exit 0 (4.7.2.stable)
```
The r2 harness (`review_controller.gd`, `review-controller.test.mjs`, `review-distribution.test.mjs`,
`fixtures/review-stderr-node.sh`) was copied from the r2 worktree and extended for r4's stricter
claims: D4 lifecycle checks (a/b/c) added to the GDScript harness; D6 SHA256SUMS-absence and D7
byte-identity / no-staging / no-previous assertions added to the distribution suite. All harness
runs `nice -n 10`, one Godot process at a time, no Godot during Ice Lab suites.

## D3/D4/D6/D7 verdict table

| ID | Claim | Verdict | Evidence (command → output) |
|----|-------|---------|------------------------------|
| D3 | `call_deferred("focus_menu")` queued before deferred scroll restore | **GREEN** | Code: `main.gd:739` before `:741`. Harness: `INFO scroll_before_toggle 191` → `INFO scroll_after_toggle 191`; `CHECK scroll_restored_on_toggle PASS … (prev 191, after 191)` (r2 was 82→0). `controller-tests-r4.tap`: `ok 7 - D3 regression…` |
| D4 | `unfocus_disabled` demote-only, restore only self-demoted (`_auto_unfocused`) | **GREEN** | Code: `main.gd:646-658`. Harness: `unfocus_keeps_deliberate_none PASS (mode 0)` — enabled FOCUS_NONE stays FOCUS_NONE, no meta; `unfocus_demotes_disabled PASS (mode 0)` — disabled→FOCUS_NONE + meta; `unfocus_restores_reenabled PASS (mode 2)` — re-enabled in place (no rebuild) → FOCUS_ALL, meta removed, grabs focus. `preferred_focus_skips_focus_none PASS`. `ok 8 - D4 regression…` |
| D6 | stale `runtime/` module must not ship | **GREEN** | `export.mjs:53-54` wipes `runtime/` before prepare. Suite plants `runtime/stale-module.js` + `exports/linux/stale-from-old-build.txt` → `ok 2 - D6 regression…` (both absent from package and SHA256SUMS). Independent: `sha256sum -c SHA256SUMS` → 218/218 OK; `grep -i stale SHA256SUMS` → no match (exit 1) |
| D7 | failed export must preserve the good package | **GREEN** | `export.mjs:9-12` staging, `:49-52` exit-handler cleanup, `:155-159` swap-after-checks. Manual `GODOT_BIN=/bin/false node …/export.mjs` → exit 1, `Error: Godot exited with status 1: --headless … --editor --import --quit`; package byte-identical (`sha256sum -c` 218/218 OK, exit 0); `exports/` contains only `linux` (no `.staging`, no `.previous`). `ok 4 - D7 regression…` additionally asserts identical file list + identical `builtAtUtc`. Real export swaps cleanly: `ok 1` asserts no `linux.staging`/`linux.previous` after success |

Main harness summary: `SUMMARY checks=61 failures=0`, exit 0 (`controller-harness-main-r4.log`).
The r2 `proposed-fix-D3.patch` is superseded — the fix landed (with an extra deferred-0 belt in the
else branch). The optional D8/D9 hardenings were subsequently written and behaviorally tested as
`proposed-fix-D8.patch` and `proposed-fix-D9.patch` (see below); both are non-blocking.

## Regression results (no regressions)

| Suite | Command | Result | Artifact |
|---|---|---|---|
| Controller (r2 harness) | `node --test --test-isolation=none --test-reporter=tap …/review-controller.test.mjs` | **12 pass / 0 fail**, exit 0 | `controller-tests-r4.tap` |
| Distribution (r2 harness, hardened) | same pattern, `review-distribution.test.mjs` | **4 pass / 0 fail**, exit 0; exported smoke exit 0, player-save mtimes unchanged | `distribution-tests-r4.tap` |
| Godot bridge tests | `node --test --test-reporter=tap` over the 10 tracked+new `*.test.mjs` (review harness files excluded to match the primary's tree) | **83 tests / 83 pass / 0 fail**, exit 0 | `godot-node-tests-r4.tap` |
| Ice Lab `npm test` (run 1) | `npm test` (= `node --test test/*.test.ts`) | **1148 tests: 1147 pass / 0 fail / 1 todo**, exit 0 | `ice-lab-npm-test-r4-run1.tap` (spec output) |
| Ice Lab full suite (run 2) | `node --test --test-reporter=tap test/*.test.ts` | **1147 pass / 0 fail / 1 todo**, exit 0 | `ice-lab-npm-test-r4.tap` |

Counts match the r4 README claims exactly (83 bridge; 1147/0/1 Ice Lab).

## Flake hunt: the tolerance-miss failure

**Owner of the message.** `tools/ice-lab/test/discretisation.test.ts:332-341`, test
*"the review's floor figures hold on every steady case"*, marked
`{todo: "they do not: radius 2.4e-4 relative and residual 2.9e-3° at worst — docs/fidelity-gate.md §5.3"}`.
Line 340 `assert.deepEqual(over, [])` builds exactly the quoted strings (`:337-338`). It is the
only `deepEqual(over, …)` in the suite. The quoted values (2.876e-3, 1.682e-4, 1.533e-3) are
byte-for-byte the PINNED constants (`:252-257`) — the measurement on the primary's run was normal.

**This failure is by design and cannot fail the suite.** The file header (`:27-30`) says the
brief's floor figures do not hold and the test is "left failing, marked todo so the failure prints
on every run without closing the build". Node 26 semantics verified empirically (two trivial todo
tests, one passing one failing): both count in the `todo` bucket, `# fail 0`, exit 0 — a todo test
never contributes to `fail` whether it passes or fails. In TAP it prints
`not ok 233 - … # TODO …`; in the spec reporter (what `npm test` uses) the full `deepEqual` diff is
printed **at the tail of every run**, after the `ℹ fail 0` summary. That prominent always-printed
diff is the most likely thing the primary's first-run report latched onto.

**Empirical runs.**
- 20× alone: `node --test --test-reporter=tap test/discretisation.test.ts` → **20/20 exit 0,
  7 tests / 6 pass / 0 fail / 1 todo**, each <1 s, identical counts (`flake-discretisation-r4.log`).
- 2× full suite (parallel load, ~15 concurrent files): **1147/0/1, exit 0 both times**; the
  over-list values identical across runs and equal to the pins.
- Not flaky, and not load-, timing-, or order-dependent: `sim/` contains no
  `Math.random`/`Date.now`/`performance.now`; no Ice Lab test uses timers or sets timeouts;
  `PRESETS` is `Readonly` and every test spreads copies (no shared mutation); `GATED` is pure
  float64 computation at module load with fixed array iteration order.

**Plain `e120f21` confirmation.** The r4 patch touches no Ice Lab code:
`git diff --stat e120f21 -- tools/ice-lab data` → empty; `git status --porcelain tools/ice-lab data`
→ empty. The runs above therefore executed plain-main Ice Lab code. Same conclusion on main:
the test is a deterministic, deliberate todo failure, not a flake.

**Verdict on the primary's one-off "1 failure".** Not reproducible in 22 runs. The quoted
assertion cannot produce a suite failure under Node 26. Most plausible: a transient
runner/environment-level failure elsewhere under parallel load on the throttling i9 (worker
crash/timeout — which would carry a *different* test name), misattributed to the always-printed
todo diff; or a reporter/runner anomaly. If it recurs, capture the full TAP: the failing entry
will be a test other than #233. No tolerances were changed (none needed).

## New issues (non-blocking)

**D8 — low: export swap is not crash-atomic.** `export.mjs:157-158` does
`renameSync(finalOut, previous)` then `renameSync(out, finalOut)`. A SIGKILL/power loss between
the two renames leaves no `exports/linux` (only `linux.previous` + `linux.staging`); the `exit`
handler cannot run on SIGKILL. Repro: code path only — the window is microseconds, not safely
reproducible empirically. Recovery is manual (`mv exports/linux.previous exports/linux`). Note
the follow-on edge: the next export's `:156 rmSync(previous)` deletes that sole surviving good
package before building, so a second consecutive failure would lose it.

**Proposed fix (optional, tested): `proposed-fix-D8.patch`** — moves the `previous` constant to
the top constants block and adds a startup recovery:
`if (!existsSync(finalOut) && existsSync(previous)) renameSync(previous, finalOut);`
so a crashed swap self-heals before anything can delete the last good copy. Verified
`git apply --check`-clean against the r4 state, then applied in the review worktree and tested
(`d8-patch-test-r4.log`):
- **Crash state** (`exports/` = `linux.previous` + `linux.staging` only, staging carrying a
  planted `marker.txt`): `GODOT_BIN=/bin/false` export → exit 1, recovery restored
  `exports/linux`, 218/218 checksums OK, marker discarded, no `previous`/`staging` residue.
  Without the patch this run would have deleted the sole good package.
- **Normal state** failed export: exit 1, package byte-identical (218/218 OK), no residue —
  D7 behavior unchanged.
- **Real export** with the patch: exit 0, "Linux build ready … (e120f21, 218 checksummed
  files)", clean swap, only `linux` left, 218/218 OK.
The review worktree's `export.mjs` was restored to the r4 base afterwards (sha256
`311b629e…`); the primary's tree was never touched.

**D9 — informational: failed export wipes the source `runtime/`.** `export.mjs:54` deletes
`runtime/` before `prepare.mjs` (`:56`). If prepare itself fails (e.g. `ffmpeg` missing from
PATH), the source tree is left without `runtime/` until the next successful prepare; the shipped
package is unaffected and `engine_link.gd` gives a clear "Missing simulation runtime file"
diagnostic. Repro: run `export.mjs` with `ffmpeg` unavailable → prepare throws, `runtime/` gone,
`exports/linux` intact. Regenerable.

**Proposed fix (optional, tested): `proposed-fix-D9.patch`** — moves `runtime/` aside to
`runtime.previous/` instead of deleting it; the exit handler restores it if the export fails
before prepare completes, and the aside is discarded right after prepare succeeds (so a
later-stage failure keeps the fresh runtime). prepare still builds into a clean directory, so
D6's stale-module guarantee is preserved. Also adds `runtime.previous/` to
`games/ice-run-godot/.gitignore`. Verified `git apply --check`-clean on the r4 state both
standalone and stacked on `proposed-fix-D8.patch`, then tested with both applied
(`d9-patch-test-r4.log`):
- **Prepare failure** (PATH stripped to node only → `spawnSync ffmpeg ENOENT`): exit 1,
  `runtime/` restored **byte-identical** (full file-hash diff empty), no `runtime.previous`
  residue, package intact (218/218 OK).
- **Godot failure after successful prepare** (`GODOT_BIN=/bin/false`): exit 1, fresh `runtime/`
  kept (`tracks.json` present), no aside residue, package byte-identical (218/218 OK).
- **Real export with planted `runtime/stale-module.js`** (D6 non-regression): exit 0, stale
  module absent from package and SHA256SUMS, clean swap, only `linux` left, 218/218 OK.
Known minor edge (same class as D8, lower stakes): a SIGKILL mid-prepare can leave
`runtime.previous/` behind; the next export clears it, and `runtime/` is always regenerable
via `prepare.mjs`. The review worktree was restored to the r4 base afterwards.

Ghost (Milestone D) changes skimmed: opt-in (`ghostEnabled=false` default), ticks strictly after
player updates, read-only on player state/ice/replay/score, cleared on replay/finish; covered by
the new `ghost.test.mjs` (in the 83/83). No issues found.

## Artifacts in `~/work/edgework-review-snapshot/`

`controller-tests-r4.tap`, `controller-harness-main-r4.log`, `distribution-tests-r4.tap`,
`godot-node-tests-r4.tap`, `ice-lab-npm-test-r4.tap` (run 2, TAP), `ice-lab-npm-test-r4-run1.tap`
(run 1, spec), `flake-discretisation-r4.log`, `proposed-fix-D8.patch` + `d8-patch-test-r4.log`
(optional D8 hardening + evidence), `proposed-fix-D9.patch` + `d9-patch-test-r4.log` (optional
D9 guard + evidence). Review worktree: `~/work/edgework-review-qwen-r4`
(detached `e120f21` + r4 patch + extended harness, uncommitted; `export.mjs` and `.gitignore`
at the r4 base).

## Verdict

r4 closes all four r2 reds with verified behavior, not just code inspection: D3's deferred order
restores scroll exactly (191→191), D4's demote-only `unfocus_disabled` passes all three lifecycle
cases including in-place re-enable, D6's runtime wipe keeps stale modules out of the package and
its checksums, and D7's staging swap survives a failed export byte-identically with no residue.
All four regression suites are green at the claimed counts (12/12, 4/4, 83/83, 1147/0/1 twice),
and the reported npm-test "flake" is the deliberate todo diagnostic — deterministic, unable to
fail the suite, and not reproducible in 20 solo + 2 full-suite runs on plain-main Ice Lab code.
D8/D9 are low-severity robustness notes, not blockers. **r4 is ready for the owner's hands-on
Elite 2 checklist and commit authorization.** Physical Elite 2 acceptance (paddles, triggers,
vibration, real secondary-pad disconnect, popup routing on a real display) remains
hardware-pending — headless cannot prove it; cold-start Vulkan pause and Fidelity Gate/Milestone F
were out of scope.

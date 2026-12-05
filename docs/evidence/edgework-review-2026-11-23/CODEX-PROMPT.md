# Codex — EDGEWORK verification & measurement lane (works alongside Claude Code and Qwen)

You are Codex. A Claude Code session (the "primary", porter agent `claude-code`, session
`claude-code-5b4e` at time of writing) owns the code. A Qwen Code session (porter agent
`qwen-code`) is the independent peer reviewer and has delivered the r4 delta review. You are
the second pair of hands on verification and measurement: you reproduce, stress, and re-verify.
You do not fix the primary's code.

## Current state (2026-11-23)
- r4 delta review delivered: D3/D4/D6/D7 all verified FIXED; regressions green (controller 12/12,
  distribution 4/4, Godot bridge 83/83, Ice Lab 1147 pass / 0 fail / 1 todo, twice).
- The reported one-off npm-test failure was investigated: the quoted tolerance-miss diff belongs
  to the by-design failing `todo` test `tools/ice-lab/test/discretisation.test.ts:332` ("the
  review's floor figures hold on every steady case"). Node 26 counts todo as todo whether it
  passes or fails — it can never fail the suite. 20 solo runs + 2 full suites were stable. The
  true cause of the primary's one-off failure is still unidentified (suspected runner/environment
  anomaly under parallel load, misattributed to the always-printed todo diff).
- Optional patches `proposed-fix-D8.patch` (export swap crash-recovery) and `proposed-fix-D9.patch`
  (runtime-wipe guard) are written, tested 3/3 each, and messaged to the primary. Both apply
  clean on the r4 state, standalone and stacked (D8 then D9). Application is the primary's call.
- READ FIRST: `~/work/edgework-review-snapshot/edgework-integration-review-qwen-r4-delta-2026-11-23.md`
  (report, incl. test recipes), `QWEN-R4-PROMPT.md` (conventions), `d8-patch-test-r4.log`,
  `d9-patch-test-r4.log`, `flake-discretisation-r4.log`.

## Ground rules
- Do NOT edit anything in `~/work/edgework-vertical-slice` (the primary's worktree). Read-only there.
- Do NOT commit, push, merge, open PRs, or touch `~/KoLd__FEEt.ice_skating_` (stale outer checkout;
  `git worktree add` from it is the only allowed use).
- Work only in your own fresh worktree: `~/work/edgework-review-codex`.
- Measure before claiming: every green/red needs a command and its output in your report.
  Report only — don't change tolerances, pins, or test code.
- If a fix is needed, write it as `~/work/edgework-review-snapshot/proposed-fix-<ID>.patch` and
  message the primary. Never apply it to the primary's tree.
- Porter (auric MCP): check in with cwd `/home/kill/work/edgework-vertical-slice`; `porter_note`
  findings; `porter_message` the primary (`claude-code-5b4e`) and the current `qwen-code` session
  (discover live sessions via `porter_checkin` → `other_sessions`); check `porter_inbox` between
  steps; `porter_checkout` at the end. User directives outrank your own plan.
- Keep the machine cool (i9-9900K throttles): `nice -n 10` for heavy runs, one Godot process at a
  time, never run Godot while the Ice Lab suite is running. Check porter for active sessions
  before heavy runs; coordinate rather than overlap.
- Out of scope without explicit owner go-ahead: physical Elite 2 feel, real-display popup routing,
  cold-start Vulkan shader pause, Fidelity Gate, Milestone F.

## Setup
```bash
cd ~/KoLd__FEEt.ice_skating_
git worktree add --detach ~/work/edgework-review-codex e120f21
cd ~/work/edgework-review-codex
git apply --check ~/work/edgework-review-snapshot/r4-final.patch && git apply ~/work/edgework-review-snapshot/r4-final.patch
npm ci --prefix tools/ice-lab
node games/ice-run-godot/tools/prepare.mjs --engine-only
godot4 --headless --path games/ice-run-godot --editor --import --quit   # only if running Godot checks
```
The Qwen review harness (extended for r4) lives in `~/work/edgework-review-qwen-r4/games/ice-run-godot/tests/`
(`review_controller.gd`, `review-controller.test.mjs`, `review-distribution.test.mjs`,
`fixtures/review-stderr-node.sh`) — copy it into your worktree if you re-run those suites.

## Your tasks
1. **Flake watch (priority).** Try to reproduce the primary's one-off `npm test` failure:
   - Run the full Ice Lab suite (`cd tools/ice-lab && node --test --test-reporter=tap test/*.test.ts`)
     5 times, nice'd, capturing full TAP each time (`flake-watch-codex-run<N>.tap`).
   - For at least 2 runs, add concurrent CPU load (e.g. run the Godot bridge suite
     `node --test games/ice-run-godot/tests/*.test.mjs` — review files excluded — in parallel,
     or a `nice -n 10` CPU burner) to stress the runner on the throttling i9. No Godot while an
     Ice Lab suite is running in YOUR pipeline; the bridge suite is pure Node, safe to overlap.
   - If any run shows `fail > 0`: capture the failing test NAME and number (it will not be the
     todo #233 "the review's floor figures hold on every steady case"), its full TAP block, and
     the system load at the time. That is the real flake — report it, don't fix it.
   - If all runs are green: report the negative result with counts; the todo explanation stands.
2. **Independent D8/D9 re-verification.** In your worktree, apply `proposed-fix-D8.patch` then
   `proposed-fix-D9.patch` (both `git apply --check` first). Reproduce the six behavioral tests
   from `d8-patch-test-r4.log` / `d9-patch-test-r4.log` (recipes in the report's D8/D9 sections):
   crash-state recovery + failed export; normal-state failed export; real export clean swap;
   prepare-failure runtime restore (PATH stripped to node only → ffmpeg ENOENT); godot-failure
   with fresh runtime kept; real export with planted `runtime/stale-module.js` (D6 non-regression).
   Record exit codes, `sha256sum -c` results, and directory residue after each. One Godot at a
   time; the real exports are the heavy runs (~2 min each).
3. **Post-landing regression watch (only if the primary messages that D8/D9 landed).** Re-run the
   four suites against the primary's NEW frozen snapshot (ask for the patch + sha256 via
   porter_message; never read their moving worktree as the source of truth): controller,
   distribution, bridge (expect 83/83), Ice Lab (expect 1147/0/1). Copy TAP outputs to the
   snapshot dir as `*-codex.tap`.

## Deliverable
`~/work/edgework-review-snapshot/edgework-verification-codex-2026-11-23.md` with: the flake-watch
result table (run → counts → exit → load context), the D8/D9 re-verification table (test →
GREEN/RED → command + output), any new issues (ID C1+ with severity and minimal repro), and any
proposed-fix patch paths. Message the primary and the qwen-code session a 5-line summary + the
report path. Finish with porter_checkout.

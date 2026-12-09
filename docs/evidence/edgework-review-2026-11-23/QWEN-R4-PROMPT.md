# Qwen Code — EDGEWORK r4 delta review (works alongside Claude)

You are the peer reviewer for the Kold Feet / EDGEWORK vertical slice. A Claude Code session
(the "primary", Porter session `claude-code-5b4e`) owns the code. You verify; you do not fix.

## Ground rules
- Do NOT edit anything in `~/work/edgework-vertical-slice` (the primary's worktree). Read-only there.
- Do NOT commit, push, merge, open PRs, or touch `~/KoLd__FEEt.ice_skating_` (stale outer checkout).
- Work only in your own fresh worktree: `~/work/edgework-review-qwen-r4`.
- Measure before claiming. Every green/red needs a command and its output in your report.
- If a fix is needed, write it as a patch file in `~/work/edgework-review-snapshot/proposed-fix-<ID>.patch`
  and message the primary. Don't apply it to the primary's tree.
- Porter (auric MCP), if you have it: check in with cwd `/home/kill/work/edgework-vertical-slice`, use
  `porter_note` for findings and `porter_message` to `claude-code-5b4e`, and `porter_checkout` at the end.
  If you don't, put everything in the report file below and the user will relay it.
- Keep the machine cool (i9-9900K throttles): prefix heavy runs with `nice -n 10`, run one Godot process at
  a time, and don't run Godot while the Ice Lab suite is running.

## Frozen snapshot
- Patch: `~/work/edgework-review-snapshot/r4-final.patch`
- sha256: `868be3727a524470c902d839050b977e8a060dae14d5afd92055e99158854b80`
- Base: `e120f21` (origin/main). 13 files (8 modified, 5 new docs/tests).
- First, check the hash. If it doesn't match, stop and report.

## Setup
```bash
cd ~/KoLd__FEEt.ice_skating_
git worktree add --detach ~/work/edgework-review-qwen-r4 e120f21
cd ~/work/edgework-review-qwen-r4
git apply --check ~/work/edgework-review-snapshot/r4-final.patch && git apply ~/work/edgework-review-snapshot/r4-final.patch
npm ci --prefix tools/ice-lab   # if node_modules is missing
```

## What to verify (the previous r2 reds, per the primary's r4 claims)
1. **D3 (scroll reset order):** in `games/ice-run-godot/scripts/main.gd` `show_page`, `call_deferred("focus_menu")`
   must be queued *before* `menu_scroll.set_deferred("scroll_vertical", prev_scroll)`. Re-run your r2 harness.
2. **D4 (FOCUS_NONE promotion):** `unfocus_disabled` must never promote a button to FOCUS_ALL unless it
   demoted that same button itself (tracked by meta `_auto_unfocused`). Test all three:
   (a) a deliberate FOCUS_NONE enabled button stays FOCUS_NONE after `focus_menu`;
   (b) a disabled button becomes FOCUS_NONE;
   (c) that button, re-enabled in place without a menu rebuild, becomes focusable again on the next `focus_menu`.
3. **D6 (stale runtime/):** plant a stale module in `games/ice-run-godot/runtime/` and run the export. It must
   not appear in the package or in `SHA256SUMS`.
4. **D7 (failed export destroys good package):** with a good `exports/linux` present, run
   `GODOT_BIN=/bin/false node games/ice-run-godot/tools/export.mjs`. It must exit non-zero, leave
   `exports/linux` byte-identical (`sha256sum -c SHA256SUMS` passes) and leave no `exports/linux.staging` behind.
   Also check a real export swaps cleanly and leaves no `exports/linux.previous`.
5. **No regressions:** your r2 controller and distribution suites (`controller-tests-r2.tap`,
   `distribution-tests-r2.tap`), `node --test games/ice-run-godot/tests/` (expect 83/83) and `npm test`
   (expect 1147 pass / 0 fail / 1 todo).

## Extra task: hunt the flake
The primary's first `npm test` run on r4 had one failure that passed on rerun. The assertion compared a
list of tolerance misses to `[]`:
`'4/20 residual 2.876e-3° ≥ 0.001°', '6/20 radius 1.682e-4 ≥ 0.0001', '6/20 residual 1.533e-3° ≥ 0.001°', …`
Find which test in `tools/ice-lab/test/` owns that message (grep for `residual` and `radius`), run it alone
about 20 times, and report: is it flaky, how often does it fail, and is it related to load, timing, or iteration order?
r4 touches no Ice Lab code, so it's probably flaky on main too. Confirm that on a plain `e120f21` checkout.
Report only. Don't change tolerances.

## Out of scope
- Real-display popup routing and physical Elite 2 feel (the owner does these by hand)
- Cold-start Vulkan shader pause
- Fidelity Gate and Milestone F

## Deliverable
`~/work/edgework-review-snapshot/edgework-integration-review-qwen-r4-delta-2026-11-23.md` with:
the hash check, a D3/D4/D6/D7 table (GREEN/RED + evidence), regression results, the flake finding,
any new issues (ID D8+ with severity and a minimal repro), and any proposed-fix patch paths.
Copy your TAP outputs to the snapshot dir as `*-r4.tap`. Finish with a one-paragraph verdict:
is r4 ready for the owner's hands-on Elite 2 checklist and commit authorization?

---
## Addendum (2026-11-23, later): review r5 instead of r4
The primary added more work after r4. Review **`~/work/edgework-review-snapshot/r5-final.patch`**
(sha256 `d1e64ad713f46752441d5a01ccd05754d4275af7c29930e208ee614ea6fbc7f2`, base `e120f21`), which contains everything in r4 plus:
1. **Boot cover screen:** `games/ice-run-godot/scenes/boot.tscn` and `scripts/boot.gd` (now `run/main_scene`), the
   `--startup-probe` flag in `main.gd`, and the marker `user://pipelines-warm.txt`. Check that:
   - headless smoke still passes, run from the repo root: `godot4 --headless --path games/ice-run-godot -- --smoke-test` (6 `_PASS` markers);
   - the cover swallows input until it is freed;
   - nothing else depends on `main.tscn` being the root scene (`get_tree().current_scene`, the tools, `PadMap.relaunch_for_paddles`).
   Measurements and method are in `docs/performance-visual-review.md` §4a. To reproduce a cold start, point `XDG_DATA_HOME`
   at an empty temp dir. Never clear the real user dir.
2. **Career weeks softlock fix:** `CareerState.outOfWeeks` and `PRACTICE_WEEKS` in `tools/ice-lab/game/career.ts`, the coach line in
   `game/story.ts`, and `outOfWeeks` passed in `bridge/engine.mjs`. Tests: `test/career-weeks-lock.test.ts`. Try to farm it:
   can a player who is NOT stuck earn practice weeks, or bank more than they need?
Expected: Ice Lab 1151 pass / 0 fail / 1 todo; bridge 83/83. Use worktree `~/work/edgework-review-qwen-r5`.

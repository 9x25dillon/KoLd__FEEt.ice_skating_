# r2 delta re-verification — EDGEWORK integration review follow-up

Reviewer: qwen-code-ec15 (Qwen Code), 2026-11-23. Follow-up to
`edgework-integration-review-qwen-2026-11-23.md` (snapshot `7ccce325`, base `e120f21`).

## r2 snapshot (reproducible)

- No formal freeze message was posted. `/tmp/edgework-phase1-diff.patch` was static for
  64+ minutes (mtime 2026-11-22 17:06:47 PST) while the primary worktree moved on to
  Milestone D (ghost files), so the file was treated as the de facto frozen Phase 1
  snapshot and recorded as `/home/kill/work/edgework-review-snapshot/r2-phase1.patch`,
  sha256 `b7a717ed3008a9b6a25808576afd7814f9467e8bd66ca86bd86e311173395fa0` (55,417 B;
  engine.mjs, engine_link.gd, main.gd, export.mjs).
- Fresh detached worktree `/home/kill/work/edgework-review-qwen-r2` at `e120f21`; patch
  applied; resulting `git diff` hash identical (`b7a717ed…`). Primary worktree untouched.
- Untracked docs: `controller-acceptance-checklist.md` unchanged (`68748e9b…`);
  `distribution-linux.md` updated (`1cafc204…`) — troubleshooting symptom strings now
  match the real Linux exec-failure behavior (review note addressed), plus a ghost
  toggle mention ahead of Milestone D.
- Harness adapted to r2 semantics: live-session checks now set `session_active = true`
  (the flag `on_engine` start sets); added `can_resume_stale_frame_no_session`;
  `FakeLink` gained `faulted`. The adapted harness lives in the r2 worktree; the
  original worktree keeps the as-first-reviewed versions.

## Results

```sh
cd /home/kill/work/edgework-review-qwen-r2
node games/ice-run-godot/tools/prepare.mjs --engine-only
godot4 --headless --path games/ice-run-godot --editor --import --quit
node --test --test-isolation=none games/ice-run-godot/tests/review-controller.test.mjs
node --test --test-isolation=none games/ice-run-godot/tests/review-distribution.test.mjs
```

- Controller: 12 tests — **10 pass, 2 red** (was 8/4). TAP:
  `edgework-review-snapshot/controller-tests-r2.tap`.
- Distribution: 4 tests — **2 pass, 2 red** (was 3/1; one red is a new finding, one is
  the D6 residual; the old failure-mode characterization was replaced). TAP:
  `edgework-review-snapshot/distribution-tests-r2.tap`.
- Exported r2 binary smoke: exit 0, player save mtimes unchanged. Manifest, checksum
  coverage, required adjacent files (now incl. `runtime/tracks.json`): all accurate.

## Finding status against r2

| Finding | Status | Evidence |
|---|---|---|
| D0 parse error | FIXED | r2 parses; harness loads main.gd; export's new script-error abort guard also catches this class |
| D1 secondary-disconnect pause | FIXED in code (hardware pending) | `active_joy` tracking + remaining-pad fallback notice; keyboard-play edge noted below |
| D2 intro/warmup tick-0 resume trap | **FIXED, verified** | `session_active` flag; `can_resume_intro_tick0`, `can_resume_warmup_tick0`, `resume_intro_stranded` now PASS; stale frame without session correctly blocked |
| D3 scroll reset on toggle | **OPEN** | deferred order unchanged (main.gd:614-615); `scroll_restored_on_toggle` still 82→0. Verified swap patch `proposed-fix-D3.patch` still `git apply --check`-clean against r2 |
| D4 hidden/FOCUS_NONE focus | **PARTIAL** | visibility guards work (`first_focusable_skips_hidden`, `preferred_focus_skips_hidden` PASS); `preferred_focus_skips_focus_none` still FAILS — see mechanism below |
| D5 diggate cruise parity | **FIXED, verified** | engine.mjs configure forces cruise off for diggate; parity test PASS |
| D6 stale artifacts | **PARTIAL** | `rmSync(out)` cleans exports/linux (stale-txt assertion PASS); `runtime/` still never cleaned — planted `runtime/stale-module.js` was copied into the package and checksummed (assertion FAIL) |
| D7 failed export destroys last good package | **NEW (low–medium)** | clean-first `rmSync(out)` at export.mjs:46 runs before prepare/import/export; with `GODOT_BIN=/bin/false` the export fails and the previous package is gone (manifest ENOENT). Staging (build aside, swap on success) preserves it |

## D4 residual mechanism (precise)

`focus_menu` calls `unfocus_disabled(menu)` first, which sets
`focus_mode = FOCUS_ALL` on EVERY enabled BaseButton — clobbering any intentional
`FOCUS_NONE` — and only then checks `preferred_focus.focus_mode != FOCUS_NONE`. The
guard is defeated by the promotion. Latent today (no menu page sets FOCUS_NONE
deliberately; the HUD buttons live outside `menu`). Minimal fix: make
`unfocus_disabled` demote only disabled buttons (`if child is BaseButton and
child.disabled: child.focus_mode = FOCUS_NONE`); page controls are rebuilt fresh each
show, so the promotion is unnecessary.

## D1 residual edge (minor)

During pure keyboard play `active_joy == -1`, so any pad disconnect (or `remaining < 0`)
still pauses with a pad-centric notice. Consider gating the pause on `active_joy >= 0`
or wording the notice for keyboard players.

## Confirmed improvements in r2 (beyond the findings)

- `runGodot` aborts the export on `SCRIPT ERROR:`/`Parse Error:`/`Failed to load script`
  in Godot stderr — a D0-class error can no longer ship.
- Required-file list now includes `runtime/tracks.json`.
- Distribution doc troubleshooting strings match observed Linux behavior.
- Reconnect keeps Elite preference without ownership steal from a reconnecting
  secondary; fallback notice names the remaining pad.

## Still pending (unchanged from the first review)

- Physical Elite 2 acceptance (paddles, triggers, vibration, real disconnect/reconnect
  incl. the secondary-pad case) and real-display popup input routing — headless cannot
  prove these.
- Milestone C GPU benchmark: primary's lane.
- Remaining reds to close: D3 (swap patch), D4 (unfocus_disabled one-liner), D6
  (clean `runtime/` in prepare.mjs or export.mjs), D7 (staging).

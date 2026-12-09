# Visual/audio polish pass — 8 Dec 2026 (qwen-code-8f19)

Worktree `.delivery/visual-audio-polish`, branch `feat/visual-audio-polish`, base `origin/main` `8b86eee`.
Owner chose this lane over fidelity intake / parity / cleanup. Presentation-only boundary respected:
no `tools/ice-lab/sim/**`, scoring, career rules or replay contract touched. `main.gd` left byte-identical
to base (temporary instrumentation added and removed). `skater.gd` untouched (Unreal parity, sibling lane).

## Delivered fixes (3, all verified in re-captured stills)

1. **Pad overlay text clipping** — `games/ice-run-godot/scripts/pad_overlay.gd:42` (`_wrap`), `:93` (doing),
   `:125` (legend). `draw_string` clips at the width; long hand descriptions ("…lean both sticks into the
   curv") and legends now wrap to two lines. Doing lines at y52/72 clear the trigger labels (y86);
   legend grows upward from y=h-22. Verified: `/tmp/polish-fix-stills/edgework-godot-card-jump.png`.
2. **LAST SPIN plate contrast** — `games/ice-run-godot/scripts/broadcast.gd:299-302`. Pale gold on white
   ice was unreadable from the high camera; the line now sits on the same INK plate as the rest of the
   HUD (measured width + 32 px, 26 px tall, 2 px above the left plate). Verified: same jump-card still.
3. **Championship fascia occlusion** — `games/ice-run-godot/scripts/arena.gd:315`. Fascia sign moved
   42.78 → 42.70, in front of the columns' ice-side face (42.75); the centre column no longer hides the
   middle of "THE NATIONALS · CHAMPIONSHIP". Verified: `/tmp/polish-fix-stills/championship-high-new.png`.
   All 12 `docs/presentation/venues/*-{high,ice}.png` re-captured with the fix (evidence update, as #152 did).
   `championship-judges.png` comes from a different harness and was NOT re-captured; it still shows the old
   occlusion until its owner re-runs it.

Antigravity audit finding 2's "lesson text over crowd with no scrim" is **stale**: `main.gd:488-491` already
gives coach labels a 7 px dark outline; readable in current stills. No change made.

## Measured negative results (do not retry without new information)

- **Ice specular re-enable is a perf loss with no visual gain.** Paired solo 60 s showcase benches at
  1920×1080 (`games/ice-run-godot/tools/polish_bench.gd`, new, outside every test glob):
  | shader | dt p50 | dt p95 | dt p99 | gpu p99 | frames >16.7 ms |
  |---|---|---|---|---|---|
  | base (`specular_disabled`) | 11.27 | 12.00 | 13.27 | 12.87 | 17 |
  | specular on + roughness .115→.26 | 11.23 | 11.66 | 17.32 | 17.08 | 44 |
  Overhead fixtures never mirror at broadcast elevations, and the mirror cap (.44) only binds below ~10°;
  graze and broadcast stills show no visible difference. Mirror-cap .75 + blur .0028 variants likewise
  invisible at captured angles. **All ice.gdshader experiments reverted; shader byte-identical to base.**
  Both runs show one isolated ~428 ms stall (warm-up class), unchanged by the shader.
- **Audio hard clamp is not a distortion source.** Temporary per-sample counter in `fill_audio`:
  1 clamp engagement of 933,887 samples (0.0001%) over 60 s of showcase incl. landings and cheers.
  No DSP change justified. Counter removed.

## Verification (commands run, counts)

- `node --test --test-reporter=tap test/*.test.ts` (tools/ice-lab): **1242 tests, 1241 pass, 0 fail, 1 todo** — matches README.
- `PATH=/usr/bin:/bin GODOT_BIN=/nonexistent node --test tests/*.test.mjs` (godot bridge): **115 tests, 106 pass, 0 fail, 9 skipped** — matches README.
- `node app/build.mjs` OK; `node replay/verify.ts test/fixtures/replay-v1.json` → `{"verified":true,"ticks":240}`.
- `node validate.mjs --report ../../docs/fidelity-report.md` → 11 pass / 0 fail / 25 unsourced / 2 unmodelled, gate not met (unchanged); `git diff --exit-code docs/fidelity-report.md` clean.
- Captures: `-- --capture`, `-- --capture --capture-telemetry`, `-- --capture --capture-venues` all `GODOT_CAPTURE_PASS`, no script errors.
- Not run: Unreal contract tests (no Unreal change), python video lanes (no change), opt-in `test:review`
  (menu/export harness; diff touches only HUD draw code and one sign depth).

## Traps found (also in Porter notes #1929, #1941)

- `/tmp/edgework-godot-*.png` are shared fixed names; a concurrent capture from another tree overwrote
  several of my stills mid-run and produced phantom defects (tofu glyphs, overlapping paragraph, empty
  upper deck — none exist in this tree). Sanity-mark schema (Bodice rows, 9-row stands) before reviewing.
- `--capture-telemetry` / `--capture-venues` do nothing without plain `--capture` (gate at `main.gd:227`);
  used alone they idle in the menu forever.
- Pad relaunch (`pad_map.gd`) spawns a detached child that outlives the parent exit; stray idle captures
  must be killed by pid (two of mine were), never by broad process kill.

## State / next

- Uncommitted per owner rules. Diff: 3 scripts (+32/−4), 12 venue PNGs, new `tools/polish_bench.gd`.
- Base is one PR behind (`#157` `50140a8` touched `main.gd`/`engine.mjs`); this diff touches neither, so rebase is clean.
- Owner: commit/PR authorization; physical Elite 2 feel and real-display review remain hardware-pending.
- Evidence: `/tmp/polish-clean/` (true baseline), `/tmp/polish-after/`, `/tmp/polish-graze-{before,after}/`,
  `/tmp/polish-fix-stills/`, logs `/tmp/polish-bench-{before,before2,after,after2}.log`, `/tmp/polish-cap-*.log`.
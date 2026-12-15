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
  (The "~428 ms stall" originally reported here was NOT the game: see the 9 Dec correction below.)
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

## Follow-up, 9 Dec: frame-pacing record corrected (branch feat/aaa-polish-next)

The paired benches' isolated ~428/441 ms frames landed at exactly samples 2000 and 3000 — the frames
where the bench's graze extension called `get_viewport().get_texture().get_image()`: a 1080p GPU→CPU
readback plus PNG encode on the main thread (~400 ms). Milestone C's review captured stills in a separate
post-measurement phase for exactly this reason; the graze extension had violated that. **There is no
recurring gameplay stall.** `polish_bench.gd` now saves graze stills only after the 3600-sample measured
window, and logs per-frame context (tick/move/jump phase/track/card/visible traces/jumbotron-changed)
plus every >16.7 ms frame for correlation.

Clean solo 60 s showcase bench at 1920×1080 on the merged main (6ea93ca):
**dt p50 10.99 / p95 11.67 / p99 12.12 / max 17.77 ms; 1 frame >16.7 ms; 0 frames >33.3 ms; gpu p99 11.71 ms.**
The 60 FPS acceptance budget (p99 ≤16.7 ms, no recurring >33.3 ms stalls) holds. A mild 15–18 ms cluster
coincides with element-card/jumbotron headline updates (4 Label3D faces re-rasterised at ≤4 Hz); it stays
inside budget, so no change was made — chasing it would be scope creep against a passing acceptance check.

## Follow-up 2, 9 Dec: photo mode (player-facing, same branch)

The project's broadcast stills become a player feature: pause menu → "Photo mode" holds the sim and
hands over a free orbit camera with the HUD hidden. `main.gd:821` (menu entry), `:2320` enter,
`:2355` exit, `:2364` save, `:2374` orbit step. Controls: left stick / arrows orbit, LT/RT / -/+ zoom
(2–14 m, pitch 0.05–1.2 rad), A or F12 saves a 1080p PNG to `user://photos/`, B / Menu / Esc returns to
the pause menu. Enter is guarded (needs a resumable run; blocked during replay, podium, kiss-and-cry);
ghost skater and label hide for clean frames; a toast carries the controls and save confirmations.
HUD visibility stays owned by the menu/resume flow — exit only drops photo state and re-pauses.
The ~400 ms framebuffer readback happens only on an explicit save, never per frame.

Verified with `tools/polish_photo.gd` (outside every test glob): enter hides overlay+broadcast, orbit
applies, save writes a 1920×1080 PNG, exit lands on the pause menu, resume restores HUD and play —
`PHOTO_PASS`. Controller review harness 12/12 wrappers (61 internal checks) unchanged by the new menu
button; bridge 116/107 pass/9 skipped; Ice Lab 1246/1245 pass/1 todo.

## Repair, 9 Dec: #160 shipped arena.gd unable to parse

`origin/main` after #160 (grand-prix-presentation) carried the rookie-gate presentation with two local
declarations lost in the merge: `set_course` appended `target_material` / `is_jump` that nothing defined,
so arena.gd failed to parse and every dependent script (kiss_cry, podium, main) fell over at runtime.
CI stayed green because it hides Godot; the opt-in review harness and any live launch catch it. This
branch restores the two locals (carve gates `9fc7d5`, jump gates `e5b06d`, as authored in the
grand-prix worktree) and the intended rookie update loop (active pulses, cleared gates stay dimly
visible as the route). Verified: headless smoke 6 markers, photo harness PHOTO_PASS, review-controller
12/12, bridge 116/107/0/9, Ice Lab 1246/1245/0/1todo. **Trap: a Godot-hidden CI cannot catch GDScript
parse errors — run the opt-in harness or a headless smoke before merging Godot script changes.**

## Follow-up 3, 9 Dec: photosensitivity option (uncommitted on this branch)

Crowd close-up first: at 3× the seated house shows per-person skin tones, four hair colours, leg/shoe
tones and head-tracking — the "white-dot faces" impression was a downscale artefact of full-frame
stills. No crowd change made (verified negative).

The real gap was accessibility: competition venues fire stadium flashbulbs (`crowd.gdshader` emission
×4) and landings/celebrations flash the screen rim (`speed_fx.gdshader`), with no way to reduce them.
Settings now has **"Flashes & flashbulbs: On/Off"** (`main.gd` settings row + `apply_flash_policy`),
persisted as prefs `flashes`. Off zeroes `arena.flash_policy`/`broadcast.flash_policy`: the venue's
authored flash base is kept in `arena.flash_base` so toggling mid-event restores exactly that venue's
lighting; speed lines, vignette and vibration are untouched. Default On — no behaviour change unless
chosen. Unreal has no equivalent yet; flagged to antigravity as an owner parity decision, not drift.

Verified: `tools/polish_flashes.gd` (outside test globs) — gala base 0.55, off → crowd/celebrate/impact
all 0, on → base restored and gate passes 1.0, settings row present: FLASH_PASS. The harness probes
`set_screen_fx` synchronously because the game drives it every frame. Controller review 12/12 with the
new settings row (scroll fold intact); bridge 116/107/0/9; Ice Lab 1246/1245/0/1todo; settings capture
shows the row and its explanation without overlap.

## Follow-up 4, 9 Dec: motion audit (Sept hand-off priority 2, closed with evidence)

`tools/polish_motion.gd` (outside test globs) captures the decisive moments of a showcase program from
the follow camera: takeoff (phase 1→2), apex (t>.22 s), landing (+2 ticks), spin entry+12, backward
glide (vel·heading < -.6), spiral/Ina Bauer. Five stills in `/tmp/polish-motion/`. Reviewed at full
frame and 3× on the landing: takeoff load, crossed-leg air position with wrapped arms, landing check
with free leg extended and arms opening, vertical spin axis with rotation-flared skirt, and backward
glide with no forward lean into the travel — all read as coherent skating; no joint breakdown, no
skirt/limb clipping at broadcast framing. The flowy pass (#145/#150) is now visually verified in motion
on current main, not just in constants.

The spin element card was suspected of a unit mislabel ("13.3 r/s") from a downscaled still; at 3× it
reads `SPEED mean 2.1 / peak 3.8 rev/s`, `CENTERING 0.08 m of travel` — correct units, misread corrected.
Trap reinforced: audit text and glyphs only at ≥3× crops, never from a downscaled full frame.

No code change from this audit. Finer motion quality (knee-depth timing, shoulder lag) needs a closer
camera and frame sequences, not stills; left as a future lane with the skater.gd↔IceSkater.cpp parity
coordination it would require.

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
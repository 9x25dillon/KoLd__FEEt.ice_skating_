# Cold-start boot-cover delta — review plan (Qwen reviewer lane)

Reviewer: qwen-code (porter). Prepared 2026-11-23 while the primary (`claude-code-5b4e`) builds
the cold-start boot cover. **This is a plan, not a verdict** — the primary's tree is moving; per
the established protocol a frozen snapshot (patch + sha256) is required before judging reds.
Read-only skim done against the primary worktree to scope the work; no files edited there.

## What the delta adds (read-only scope)
- `games/ice-run-godot/scenes/boot.tscn` — new **main scene** (`project.godot:19`
  `run/main_scene="res://scenes/boot.tscn"`), a 2D cover that draws before the 3D game exists.
- `games/ice-run-godot/scripts/boot.gd` (84 lines) — cover logic:
  - `warm_key()` = GPU name | API version | rendering method; `pipelines_cached()` compares the
    `user://pipelines-warm.txt` marker to that key; `mark_pipelines_warm()` writes it (skips
    headless / already-cached).
  - `_ready()` builds a CanvasLayer(120) cover (title + status), presents two boot frames, loads
    `main.tscn` beside the cover, sets it current_scene, waits (non-headless) until `game.frame`
    is non-empty (≤60 s) + two `frame_post_draw`, then `queue_free()`.
  - `_input()` swallows every non-mouse-motion event while the cover is up.
  - `--startup-probe` prints `BOOT_PROBE first_frame_ms=… first_launch=…` and saves
    `user://boot-probe.png` (non-headless only).
- `scripts/main.gd` — `probe_on` from `--startup-probe` (:191); `probe_menu_ms` timing (:1964-65);
  **unconditional** `mark_pipelines_warm.call_deferred()` on menu-up (:1967); smoke forces
  `ghost:false` (:1933, `boot_test`).
- `docs/performance-visual-review.md` §4a — measured cold ~11–12 s / warm ~3 s on RTX 2080 SUPER.

## Risks checked read-only and REFUTED (don't re-chase)
- **Null-cast at boot.gd:75** `(game.get("frame") as Dictionary).is_empty()` — safe:
  `main.gd:96 var frame: Dictionary = {}` (typed, never null).
- **Warm marker only written under probe?** — No: `mark_pipelines_warm` (:1967) is outside the
  `if probe_on` guard (:1964), so every normal menu-up writes it. Warm detection works in play.
- **Title font missing** — `assets/fonts/title.ttf` present (380 KB).

## Checks to run on the frozen snapshot
1. **Export + smoke regression (priority).** boot.tscn is now the main scene, so the exported
   binary boots through the cover. Re-run the distribution suite (`review-distribution.test.mjs`):
   export succeeds, `sha256sum -c` covers boot.tscn/boot.gd/title.ttf in the PCK, exported
   `--headless -- --smoke-test` exits 0, player saves untouched. Headless cover path:
   `_ready` awaits `process_frame`, loads game, skips the frame-wait, frees — confirm smoke not
   stalled by the cover.
2. **Controller harness unchanged.** `review_controller.gd` attaches `main.gd` to a Node3D
   directly (bypasses scenes), so the cover should not affect it — re-run to confirm 12/12 and
   harness 61/61 on the new snapshot.
3. **Warm vs cold cover behavior (headless-testable parts).** Static `warm_key()`/`pipelines_cached()`
   logic: marker absent → first_launch true; marker matching key → cached; marker for a different
   GPU/driver/renderer → first_launch again. `mark_pipelines_warm()` no-ops headless (by design).
   A small `review_boot.gd` harness can load boot.tscn headless and assert the cover frees and
   `current_scene` becomes main. (Full cold/warm timing + cover-on-screen needs a real display —
   owner lane, not headless.)
4. **Input swallowing.** While the cover node exists, `_input` marks non-mouse-motion events
   handled; after `queue_free`, input flows. Verify no input leak to the unseen menu and no
   permanent swallow after free.
5. **Engine-fault during boot (UX edge, low).** If the link faults before `frame` populates, the
   cover waits up to 60 s then frees anyway — the fault diagnostic may be hidden behind the cover
   for that window. Note severity; not a blocker unless it strands the player.
6. **Probe opt-in cleanliness.** Normal runs (no `--startup-probe`) write no `boot-probe.png` and
   print no `BOOT_PROBE`; `probe_on` false. Smoke determinism: `ghost:false` under `boot_test`.
7. **Bridge/Ice Lab counts.** Expect bridge 83/83 (or new count if ghost/boot tests added) and
   Ice Lab 1147/0/1 — re-measure, don't assume.

## Freeze request
Messaged the primary: please post a frozen snapshot (patch + sha256, base commit) when the
boot-cover work is settled, including boot.gd/boot.tscn/project.godot/main.gd/perf-doc changes.
D8/D9 patches still apply clean on the r4 state; if export.mjs is untouched by cold-start they
remain applicable, else rebase. On freeze I will run checks 1–7 and deliver a delta verdict.

## Out of scope (owner by hand)
Real-display cold/warm timing and cover appearance, physical Elite 2 feel, popup routing on a
real display. Headless cannot prove these.

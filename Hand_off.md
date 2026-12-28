# Hand-off — EDGEWORK (`KoLd__FEEt.ice_skating_`)

## Resume here
**Newest close:** 27 December 2026, 03:46 PST · Antigravity (`agy`) · session `8831` (single-writer wrap-up for `agy` + Claude Code + Codex)

**Where things stand:** `origin/main` is `c2a4b1f` (PR #271 hair on the podium **merged**; corrects the 25 Dec hand-off where #271 was still draft). Three clean **draft** PRs are open and pushed with **zero merges**: **#272** (`feat/forward-stride` → `main`), **#273** (`feat/crossovers` → `feat/forward-stride`, stacked), and **#275** (`feat/gfx-polish-rebased` → `main`, clean port superseding conflicting **#274**). Ice Lab physics (`tools/ice-lab/sim/`) is untouched. CPU suites (`1572/1573` Ice Lab, `204/204` Godot bridge, `pad-acceptance` `57/0/1 skip`) and 1080p vsync-off host-display frame-time benchmarks (`dt_p99` `14.11 → 14.03 ms`) are green.

**Decision needed:** Owner reviews and merges in order `#272` → `#273` → `#275` (and decides whether to close superseded `#274`, and which boot-collar fix path to take).

**Start with:**
1. `gh pr list --repo 9x25dillon/KoLd__FEEt.ice_skating_ --state open`: inspect #272, #273, #275 (and unrelated #267, superseded #274).
2. Read the PR #273 visual follow-up: `PUSH` shavings now fire (`code=10`), but look like evenly spaced round dots in close-ups (`skater.gd` `sprays[i]`).
3. Decide boot-collar seam: leave as-is, match tints in `skater.gd:920-944`, or approve a Blender `build_athlete.py` vertex-blend + GLB rebuild.

## Progress track (newest first)
| Date (PST) | Session | Shipped (hash / PR) | State after |
|---|---|---|---|
| 2026-12-27 | `agy` `8831` + Codex `d1c9` | draft **#275** `3be1ed0` | Clean port of 31-path gfx manifest onto `c2a4b1f` (preserves #270/#271 hair step); 70 shaders: 0 reversed `smoothstep`, 0 `sin` hashes. Supersedes conflicting #274. |
| 2026-12-27 | `agy` `8831` + Claude `6e52`/`cfa0` | draft **#273** `f472f9f` | Phase A: `code: b.code` in `stride_clip.mjs:82`, soft Gaussian `breath_vapor` plume (`skater.gd`), `SDL_GAMECONTROLLER_IGNORE_DEVICES_EXCEPT` (`pad_pilot.py`). `stride` 19/19, `routine` 6/6, `pad-acceptance` 57/0/1 skip. |
| 2026-12-26 | `agy` `8831` | draft **#273** `eb62894` | Pass 2: blade-driven inside-edge `PUSH` shavings (`skater.gd`), `sparkle_spray` supporting-foot guard, `code: b.code` in `pose_clip.mjs:40`. |
| 2026-12-26 | Claude `28550` | draft **#273** `1abc579` | Deep-curve crossovers (`stride.gd` +311, `borne_blade()` / `trace_borne`, 23 real-input scenes, `--marks`). Deep curves: crossings `0→16`, slip `459→0`, straight knees `134→0`, leg overlap `75→0`. |
| 2026-12-26 | Claude `a7eb` | draft **#272** `ccce590..f5bb683` | Forward stroking (`LOAD → PUSH → GLIDE → RECOVER`, `scripts/stride.gd`, `beat`/`kept` read-only bridge hooks, 24 hard-steering plays: slip `14,340→747`, through-ice `216→15`, >10 cm jumps `213→20`). |
| 2026-12-26 | Codex `3134`/`21e4`/`dd37` | draft **#274** `8c57ede` | Superseded by #275 (6 commits behind `main`, `CONFLICTING`). Original 31-path commit kept intact (no force-push). |
| 2026-12-25 | Claude `79022d2e` | **#271** `c2a4b1f` (merged) | Hair swings on podium, kiss-and-cry, warm-up. Prior hand-off archived at `docs/handoff-before-stroking-2026-12-27.md`. |
| 2026-12-25 | Claude `79022d2e` + Antigravity `f06e` | #266–#270, draft #267 | fx pack, video routines, hair bones, Cold Open menus. See `docs/handoff-before-stroking-2026-12-27.md`. |

## In flight
- **#272 `feat/forward-stride`** → `main` (pushed, draft, `MERGEABLE`): ready for owner review/merge gate.
- **#273 `feat/crossovers`** → `feat/forward-stride` (pushed, draft, `MERGEABLE`): Phase A + Pass 2 complete; 19 local untracked `.uid` files intentionally left uncommitted. Follow-up: turn dotty `PUSH` shavings into finer burst/fan particles.
- **#275 `feat/gfx-polish-rebased`** → `main` (pushed, draft, clean base `c2a4b1f`): ready to replace #274. Fresh worktree `ew-gfx-polish-rebased` lacks `runtime/` until `tools/prepare.mjs` runs.
- **#274 `feat/gfx-polish`** (pushed, draft, `CONFLICTING`): superseded by #275; owner decides when to close. Stale `Hand_off.md` + `docs/handoff-before-gfx-polish-2026-12-25.md` remain local-only in `ew-gfx-polish`.
- **#267 `feat/menu-title-story`** (pushed, draft, unrelated): still targets merged `feat/boost-breath-finish` and needs the photo-mode label restored per prior hand-off.
- **Pairs lifts** (not started) & **jumping body** (5/4,024 frames snap): carried over from 25 Dec hand-off.

## Decisions (why)
- 2026-12-26 **Gate 3 pick (owner):** #1 forward stroking (`ew-lateral-stroking`) + #2 ice/glare/scuff/crumb polish (`ew-gfx-polish`), with #3 contact/shavings folded as Pass 2. Sim physics is the sole source of truth for constants; reference clips are look-only.
- 2026-12-26 **Single-writer wrap-up:** Commit, push, and open draft PRs *first*; run `/hanoffed` *last* in one session only, preventing duplicate commits and overwritten `Hand_off.md`.
- 2026-12-27 **Clean port instead of force-push:** Ported PR #274's 31 paths onto `origin/main` `c2a4b1f` as draft PR #275 (`3be1ed0`), preserving #270/#271 hair steps (`routine_body.gd:155`, `routine_stage.gd:202`) and leaving #274 untouched.
- 2026-12-27 **Virtual pad isolation (owner):** `pad_pilot.py` sets `SDL_GAMECONTROLLER_IGNORE_DEVICES_EXCEPT` so attached physical pads cannot steal primary slot from virtual acceptance runs.
- **Earlier rules kept:** Openly licensed video motion only; breath is a soft cloud; draft PRs only; never merge without explicit owner word per PR.

## Dead ends (don't retry without new information)
- **Root-cause myth for stiff stroking:** It was NOT bind pose or IK joint limits — the solver kept `supportMode=2` with parallel contacts and no stride cycle was drawn.
- **Running `polish_bench.gd` without `-- --no-relaunch`:** `PadMap.relaunch_for_paddles()` (`main.gd:249`) relaunches the game and drops the benchmark script.
- **Timing inside `gamescope` or during PNG saves:** `gamescope` forces V-Sync Enabled; 1080p GPU readback stalls ~400 ms. Run `--disable-vsync` directly on the host display with no PNG saves in the measured window.
- **Parallel bridge suite:** `routine.test.mjs` flakes (`actual: []`) and `host.test.mjs` can cancel under contention. Run `routine.test.mjs`, `stride.test.mjs`, and the rest serially.
- **Reaching the boot-collar band via shaders:** Split across two `BaseMaterial3D` tints (28% leather vs 0%) per ring (`build_athlete.py:645-651`, `skater.gd:920-944`).

## Open questions (settle first)
1. **Boot-collar seam:** tint-match in `skater.gd` vs owner-approved `build_athlete.py` vertex-color blend + GLB rebuild?
2. **`PUSH` shavings dot spacing:** replace evenly spaced round dots seen in `push-after/00560.png` with varied sizes/drift/alpha?
3. **19 untracked `.uid` files** in `ew-lateral-stroking`: commit, `.gitignore`, or leave untracked?
4. **7 leaked Texture RIDs** logged on exit during `codex-dd37`'s fade-scene renders (minor cleanup).
5. **Combined `#273 + #275` runtime benchmark:** run after `ew-gfx-polish-rebased` gets `runtime/` or after merge.

## State & Project health (verified 01:58–03:46 PST)
- **`ew-lateral-stroking`** (`feat/crossovers` @ `f472f9f`, pushed, 0 behind / 10 ahead of `origin/main` `c2a4b1f`, 19 untracked `.uid` files).
  - Post-Phase-A serial checks: `stride.test.mjs` **19/19 pass**, `routine.test.mjs` **6/6 pass**, privacy/whitespace clean.
  - Baseline `eb62894` CPU checks: Ice Lab **1572/1573** (0 fail, 1 todo `discretisation.test.ts:340`), replay **240 ticks verified**, `validate.mjs` **17 pass / 0 fail / 25 unsourced / 2 unmodelled** (`gate: not met`), remaining Godot bridge **179/179** (total **204/204** excl. `pad-acceptance`).
  - `claude-code-cfa0` `#3520`: `pad-acceptance.test.mjs` **57 pass / 0 fail / 1 skip** (no wired Elite 2), relaunch **7/7** in 130 s.
- **`ew-gfx-polish-rebased`** (`feat/gfx-polish-rebased` @ `3be1ed0`, pushed, 0 behind / 1 ahead of `origin/main` `c2a4b1f`): 70 shaders linted (`0` reversed `smoothstep`, `0` `sin` hashes).
- **Host-display `--disable-vsync` 1080p Vulkan Forward+ benchmark** (`polish_bench.gd`, 3,600 frames, RTX 2080 SUPER, no PNG saves in window):
  - `origin/main` baseline (`ew-video-routine`): `dt_p50=12.73`, `dt_p95=13.62`, **`dt_p99=14.11`**, `dt_max=18.21`, `>16.7=10`, `>33.3=0`, `gpu_p99=13.53`, `cpu_p99=0.72` (end 70.8 °C).
  - `feat/crossovers` @ `f472f9f`: `dt_p50=13.02`, `dt_p95=13.78`, **`dt_p99=14.03`**, `dt_max=18.41`, `>16.7=10`, `>33.3=0`, `gpu_p99=13.61`, `cpu_p99=0.85` (end 78.5 °C).
- **Visual evidence (external, not in repo):** `forward-stride/` (before/after MP4 & stills), `edgework-preview-3134`, `edgework-preview-21e4`, `edgework-preview-dd37` (24 fade stills, max MAD `0.000005753`), `edgework-pr274-d1c9` (48 single-eye stills: orb gone, `PUSH` `code=10` fires).

## Next steps, in order
1. Review and merge **#272** → **#273** → **#275** (owner gate); close superseded **#274** once satisfied.
2. Soften/randomize `PUSH` shavings particles in `skater.gd` (`sprays[i]`).
3. Decide boot-collar seam path (`skater.gd` tint match vs `build_athlete.py` GLB rebuild) and `.uid` file policy.
4. Fix **#267** (`main.gd:943` photo-mode label, retarget to `main`).
5. Continue backlog: pairs lifts, jumping body frames, combined `#273 + #275` benchmark.

## One-shot check
    gh pr list --repo 9x25dillon/KoLd__FEEt.ice_skating_ --state open
    git -C "/home/kill/Work(EdgeWork)/ew-lateral-stroking" status -sb
    git -C "/home/kill/Work(EdgeWork)/ew-gfx-polish-rebased" status -sb
    node --test --test-reporter=spec "/home/kill/Work(EdgeWork)/ew-lateral-stroking/games/ice-run-godot/tests/stride.test.mjs"

## Rules that still apply
- Delete nothing (`rm -r`, `reset --hard`, force push); never overwrite an unarchived `Hand_off.md`.
- Public repo: commit with `196308352+9x25dillon@users.noreply.github.com`. Never commit secrets, personal paths, or reference footage.
- Draft PRs only; never merge or rebase destructively without explicit owner word.
- One GPU job at a time; benchmark outside `gamescope` with `--disable-vsync -- --no-relaunch`.
- Coordinate via Porter before editing shared files; single-writer wrap-up.

## Vocabulary so far
… observer effect · tolerance (25 Dec) · **distance fade · device isolation (27 Dec)**. Full ledger: `~/.gemini/config/skills/hanoffed/vocabulary.md`.

## Opening prompt for next session (edit the brackets)
> Read `Hand_off.md` in `"/home/kill/Work(EdgeWork)/ew-lateral-stroking"` and run its one-shot check. Then [review/merge #272 -> #273 -> #275 | refine dotty PUSH shavings in skater.gd | fix #267]. Stipulate: live work, draft PRs only. When we wrap up: /hanoffed [target].

# Hand-off — EDGEWORK (`KoLd__FEEt.ice_skating_`)

## Resume here
**Newest refresh:** 8 December 2026, 16:40 PST · Antigravity (`antigravity-ab88` / `antigravity-0bed`) with Claude Code (`claude-code-56c3` / `claude-code-3d03`) & Qwen Code (`qwen-code-8f19`) · mid-session refresh (session stays open)

**Where things stand:**
- `origin/main` is **`50140a8`** (#157). All ten PRs since the 4 December hand-off have landed and **"Ice Lab checks" CI is green on `main`**:
  - **#148 (`63c5b21`)** — CI parity: 17 flowy constants ported to Unreal, `ffmpeg` installed in CI for `edgework-video`, 4 Dec hand-off.
  - **#149 (`b80e776`)** — Tutorial air turn measured and enabled on Blade Explorer and Full Repertoire (`UNPROVEN_AIR` dropped).
  - **#150 (`e51d7eb`)** — Unreal flowy limb logic ported (`3f9adbc`: `SpringStep`, 1.45 s jump check-out, chest carriage, port de bras, `MotionRate = 2.8`, `strokeFoot`/`landed` in `IceFrame`), verified live on UE 5.8.4 (11/11 pass).
  - **#151 (`3213567`)** — `scroll_reached_content` fixed at 1080p (`review_controller.gd` 5-setup stub + below-fold `Elite paddles` toggle + non-vacuous D3 check; asserted in both Node wrappers; 61/61 pass).
  - **#152 (`d82c4ec`)** — Godot rinkside judges' panel (`arena.gd`, `venues.ts`).
  - **#153 (`9b2ca03`)** — Partner trousers fall over the boot and tailored collar covers the shoulder (`build_athlete.py`, `skater-partner.glb`, `coach-mara.glb`).
  - **#154 (`3dff6bf`)** — Unreal rinkside judges' panel (`IceRink.cpp`).
  - **#155 (`74a6f7e`)** — Unreal kiss-and-cry bench with skater and Coach Mara before the podium (`IceRunField.cpp`, `engine.mjs`/`host.mjs`).
  - **#156 (`8b86eee`)** — Unreal slow-motion instant replay with three broadcast angles (`IceInstantReplay.h/.cpp`).
  - **#157 (`50140a8`)** — Free-skate practice note: one line on what happened after a landing or fall from sim-recorded causes, both clients (`practicenote.ts`, `main.gd`, `IceRunGameMode.cpp`).
- **Pushed & ready for PR/merge:** `fix/unreal-camera-fov` (`a389642`, converts Godot vertical FOV to Unreal horizontal FOV across every `IceShotCamera` path; UE 5.8.4 21/21 build, 15/15 live Unreal tests pass) and this branch `docs/handoff-2026-12-08`.
- **Fidelity gate is still not met** (11 pass of 38 cases; 5 external passing cases total: O5 has 4/3, O4 has 1/3, and O1/O2/O3/O6/O7 have 0/3). The offline `edgework-video` CLI supports O1–O7 extraction and offline HTML review, and the outside-repo staging folder `~/edgework-takes/` is set up with validated O6 spin and O1 carve starter manifests (see [`docs/fidelity-video-intake.md`](docs/fidelity-video-intake.md)).

**Decision needed:** Supply outside skating clips (kept outside any git worktree) to start fidelity gate evidence intake, or pick one of the cleanup items below (3 Dec save, local-only branches, worktree pruning).

**Start with:**
1. `gh run list --repo 9x25dillon/KoLd__FEEt.ice_skating_ --branch main --workflow "Ice Lab checks" --limit 1` — expect `success`.
2. Follow [`docs/fidelity-video-intake.md`](docs/fidelity-video-intake.md) once outside skating footage is ready (O6 spin clips and O1 perpendicular carve clips are the fastest starting batch — neither needs a rink homography).

## Progress track (newest first)
| Date (PST) | Session | Shipped (hash / PR) | State after |
|---|---|---|---|
| 2026-12-08 16:40 | Antigravity `ab88` / `0bed` | `fix/unreal-camera-fov` `a389642` (pushed), `docs/handoff-2026-12-08` (this PR) | Unreal vertical→horizontal camera FOV fix across all `IceShotCamera` paths (UE 5.8.4 15/15 live pass); 4 Dec hand-off archived verbatim; 8 Dec hand-off; `docs/fidelity-video-intake.md`; `~/edgework-takes/` staging set up |
| 2026-12-08 16:06 | Claude `3d03` | #157 `50140a8` | Free-skate practice note: one line on landings/falls from sim-recorded causes, both clients (`practicenote.ts`, `main.gd`, `IceRunGameMode.cpp`) |
| 2026-12-08 14:14–15:53 | Claude `56c3` / `3d03` | #152 `d82c4ec`, #153 `9b2ca03`, #154 `3dff6bf`, #155 `74a6f7e`, #156 `8b86eee` | Godot & Unreal rinkside judges' panels; partner trousers & Mara collar rebuild; Unreal kiss-and-cry bench; Unreal slow-mo instant replay (3 broadcast angles); README counts updated |
| 2026-12-08 13:53–14:15 | Antigravity `0bed` | #150 `e51d7eb`, #151 `3213567` | Unreal flowy limb animation logic ported (`3f9adbc`, live UE 5.8.4 11/11); `scroll_reached_content` fixed at 1080p and asserted in Node wrappers (61/61 Godot harness) |
| 2026-12-08 13:53 | Claude `56c3` | #149 `b80e776` | Tutorial "Turn in the air" measured and enabled on Blade Explorer and Full Repertoire |
| 2026-12-04 18:30 | Claude `527d` | #148 `63c5b21` | 17 Unreal skater constants ported from `skater.gd`; `ffmpeg` installed for `edgework-video` CI; README status block regenerated; 4 Dec hand-off |
| 2026-12-04 17:34–17:59 | Claude `38f4` | #146 `f86a3a7`, #147 `3945aa9` | O1 pose2d lane, O3 metrics, golden pipeline test, Python CI; career-farm test in `npm test`; opt-in `npm run test:review`; `docs/evidence/`; app name restored |
| 2026-12-04 17:34 | — | #144 `f8e62ca` | Controller acceptance without hands (`pad-acceptance.test.mjs`); disconnect-pause race and landing-burst fixes |
| 2026-12-04 00:42 | Antigravity `4dd6` (with `8011`, `9fab`, `1760`, `2f0a`, `e319`, `5098`) | #145 `c5bc1a3` | AAA showcase: flowy skating, graphics polish, Coach Mara, D4 router guardrail, broadcast visuals, DirectorCam, slow-mo replay, Ultra 1080p |
| 2026-12-02 15:38–19:38 | — | #142 `a27a01a`, #143 `17e54a0` | Live ice feel merged; README status block after #142 |
| 2026-12-02 | Claude `7ab5` / `4c8a` | #138 `a8c2be8`, #139 `446ce71`, #140 `37e10fa`, #141 `2711ea1` | Season Two finish, wireframe parity, Lio model, pairs partner |
| 2026-11-27 | Claude | #137 | Quick standing start, board unstick, backward from a stop |
| 2026-11-23 | Antigravity `00fd` + team | #133–#136 | Vertical slice, `edgework-video` CLI, TS/Python wireframe readers |
| 2026-11-20 | Opus 5.5 + Codex | #126–#132 | `crossPlaceMode` on; `comSwayMode` merged (off); Unreal camera; video blueprint |

## In flight
- **`fix/unreal-camera-fov`** (`a389642`, worktree `.delivery/unreal-camera-fov`, off `origin/main` `50140a8`): pushed, awaiting owner PR/merge.
- **`docs/handoff-2026-12-08`** (worktree `.delivery/handoff-2026-12-08`): pushed, carrying this `Hand_off.md`, the verbatim 4 Dec archive, and `docs/fidelity-video-intake.md`.
- **`feat/visual-audio-polish`** (worktree `.delivery/visual-audio-polish`, `qwen-code-8f19`): active Godot visual/audio polish pass (`games/ice-run-godot/scripts/{main,arena,broadcast,director_cam,shot,kiss_cry,podium}.gd`, `shaders/`).
- **Local-only branches, never pushed:** `feat/presentation-showcase` (`tools/ice-lab/showcase/*`), `feat/tiers-and-blueprint` (`data/competition-formats.json`), `bench-1080p-harness` (Milestone C 1080p benchmark), and `router-readme` (`2ab6b4b`, missing README paragraph for D4 router). Owner to push or drop.
- **Local `archive/edgework-*` branches:** each `~/Work(EdgeWork)` review worktree's raw state (review-codex, review-qwen r1/r2/r4/r5, vertical-slice). Kept local on purpose.
- **Worktrees:** 103 registered on 8 Dec. Cleanup only on the owner's word; `git worktree prune` removes only stale entries whose directories are gone.

## Decisions (why things are the way they are)
- 2026-12-08 **Unreal camera converts Godot vertical FOV to Unreal horizontal FOV everywhere (`fix/unreal-camera-fov`).** `AIceShotCamera::Fov` stays in vertical degrees matching Godot (`46°`, `34°`, `38°`, `28–48°`, `58°`, replay `Want.Fov`) and converts at `SetFieldOfView` via `HorizontalFov(Fov)` using the live viewport aspect ratio (fallback 16:9), preventing tighter shots and unit-mixing jumps across replay transitions.
- 2026-12-08 **Unreal matches Godot's flowy skating behavior, not just its constants (#150).** `IceSkater.cpp` now runs the same critically-damped `SpringStep`, 1.45 s jump check-out, lifted chest carriage, asymmetric carving arms, and `MotionRate = 2.8` as `skater.gd`, guarded by `games/ice-run-unreal/tests/project.test.mjs`.
- 2026-12-08 **D3 scroll check requires non-zero scroll before and after toggle (#151).** `main.gd` had no scroll regression: #145's 1080p `canvas_items` viewport lifted `Controller vibration` above the 975 px fold under the 3-setup stub. `review_controller.gd` now stubs all 5 setups, targets `Elite paddles`, and fails if either `prev` or `after` is 0; both Node wrappers assert `scroll_reached_content`.
- 2026-12-04 **App name stays "EDGEWORK · Ice Run"** (owner). Godot names the user data directory after `config/name`, so a rename orphans every save. If a display title must change later, pin the directory with `config/use_custom_user_dir` + `config/custom_user_dir_name` first.
- 2026-12-04 **The review harness is opt-in** (`npm run test:review`): it needs a real Godot and runs a full export, so its files are `*.review.mjs`, outside CI's `tests/*.test.mjs` glob, and every test skips with a reason when Godot is missing. The script runs `godot4 --headless --path games/ice-run-godot --import` first.
- 2026-12-04 **Review evidence kept byte for byte** in `docs/evidence/`; `docs/evidence/.gitignore` un-ignores its `*.log` files.
- 2026-12-02 **Presentation-only boundary** (still in force): presentation work never changes `tools/ice-lab/sim/**`, scoring, career rules, or the replay contract.
- 2026-11-23 **Research-only licensing for 3D pose backends** (still in force): GVHMR/WHAM/SMPL/YOLOv8 for internal measurement and prototype animation only; legal review before shipping anything derived from them.
- 2026-11-20 **Cosmetic video motion owns only `arms` + `head`** (still in force): trunk lean and twist are physics; evidence never comes from 3D pose-model root trajectories until measured on skating.

## Dead ends and traps (don't retry without new information)
- **`canvas_items` stretch ignores window resizes for UI layout:** changing `project.godot` viewport size moves scroll folds even when a headless test sets `get_root().size`. Always assert both the scroll precondition (`scroll_reached_content`) and restoration (`scroll_restored_on_toggle`) so D3 cannot pass vacuously at `0 → 0`.
- **Cold Godot import cache:** on a fresh worktree, `review_controller.gd` fails to attach `main.gd` (`PadMap` undeclared / `m` is Nil). Run `godot4 --headless --path games/ice-run-godot --import` first; `test:review` does.
- **`pad-acceptance.test.mjs` with a physical pad plugged in:** fails 12 checks because the game binds the real pad (PowerA FUSION Pro 4) instead of the uinput one. Unplug the pad, or teach the test to ignore physical pads. CI skips it.
- **A local CI run is not the runner:** this machine has `ffmpeg`, Godot, UE 5.8.4, and a pad; the runner has none of Godot/UE/pad. A new lane that shells out to a tool needs an install step in `ice-lab-checks.yml`.
- **The constants parity test stops at its first mismatch.** After changing `skater.gd` constants, compare all of them (`games/ice-run-unreal/tests/project.test.mjs`) before pushing.
- **Generating the README status block on this machine** counts Godot/UE tests as passing that CI skips. Hide Godot (`PATH=/usr/bin:/bin GODOT_BIN=/nonexistent`) and UE (`UE_ROOT=/nonexistent`) first when running `tools/ice-lab/status.mjs --write`.
- **Godot 4.7.2 `var x := dict.get(...)`** fails strict typing (carried over from 2 Dec).

## Open questions (settle these first)
1. **Fidelity gate evidence (top gate):** 11 pass of 38 cases (5 passing external cases: O5 4/3, O4 1/3, all other classes 0/3). Needs human-reviewed outside skating clips supplied by the owner (kept outside any git worktree); see [`docs/fidelity-video-intake.md`](docs/fidelity-video-intake.md).
2. **The 3 Dec career** under `~/.local/share/godot/app_userdata/EDGEWORK · Ice Run (Ultra Showcase)/`: keep, copy over, or delete (owner).
3. **Local-only branches & worktree cleanup:** push or drop `feat/presentation-showcase`, `feat/tiers-and-blueprint`, `bench-1080p-harness`, and `router-readme` (`2ab6b4b`); prune/remove merged worktrees (101 registered) on the owner's word.
4. **Old commits expose the owner's personal email:** 614 author/committer entries on `main` (2 Sep – 15 Nov) predate the no-reply rule. Rewriting public history is not planned; the owner can turn on GitHub's "Block command line pushes that expose my email".

## State (verified 16:40 PST, 8 Dec 2026)
- `origin/main` **`50140a8`** (#157); **0 open PRs**; **"Ice Lab checks" CI is green** on `main`; `fix/unreal-camera-fov` (`a389642`) and `docs/handoff-2026-12-08` pushed for owner PR/merge.
- Porter: `antigravity-ab88` active (waiting on fidelity clips); `qwen-code-8f19` active on Godot visual/audio polish (`.delivery/visual-audio-polish`); `claude-code-3d03` on `.claude/worktrees/tutorial-balance`.
- Public repo (`9x25dillon/KoLd__FEEt.ice_skating_`).

## Project health
- From `origin/main:README.md` (`50140a8`, CI green):
  - **Ice Lab suite:** 1246 tests (1245 pass, 0 fail, 1 todo)
  - **Godot bridge tests:** 116 tests (107 pass, 0 fail, 9 skipped without Godot)
  - **Unreal contract tests:** 15 tests (13 pass, 0 fail, 2 skipped without `UE_ROOT`)
  - **Replay fixture:** verified, 240 ticks
  - **Fidelity validator:** 38 cases (11 pass, 0 fail, 25 unsourced, 2 unmodelled) — **Gate not met**
- Local live checks verified today:
  - Godot controller review harness (`review_controller.gd`, #151): **61/61 pass** (`scroll 168 → 168`).
  - Unreal Engine 5.8.4 (`fix/unreal-camera-fov`, `a389642`): clean Clang 20.1.8 build (21/21), **15/15 pass** including live `-IceSmoke` and `-IceMenuTest`.
- Fragile: `skater.gd` and `IceSkater.cpp` must stay in sync (constants + flowy limb logic); `project.godot` `config/name` sets the Godot save path; `README.md` status block must match CI counts (Godot & UE hidden).

## Next steps, in order
1. **Fidelity gate evidence intake:** owner supplies authorized outside skating clips outside the repo; run `edgework-video` intake → annotations → metrics → offline HTML review per [`docs/fidelity-video-intake.md`](docs/fidelity-video-intake.md), starting with O6 spins and O1 carves.
2. Push or drop the four local-only branches (`feat/presentation-showcase`, `feat/tiers-and-blueprint`, `bench-1080p-harness`, `router-readme`) and clean up merged worktrees on the owner's word.
3. Decide what to do with the 3 Dec career save under `EDGEWORK · Ice Run (Ultra Showcase)`.

## One-shot check
    gh pr list --repo 9x25dillon/KoLd__FEEt.ice_skating_ --state open
    gh run list --repo 9x25dillon/KoLd__FEEt.ice_skating_ --branch main --workflow "Ice Lab checks" --limit 1
    git -C ~/KoLd__FEEt.ice_skating_ worktree list | wc -l

## Rules that still apply
- Presentation changes never modify `tools/ice-lab/sim/**`, scoring, career rules, or the replay contract.
- Commit with the no-reply address `196308352+9x25dillon@users.noreply.github.com` (the repo's `user.email` is set to it; check before committing). Commit, push and merge only on the owner's word; PR merges are the owner's.
- Run the checks before a merge; #145 merged without them and left `main` red for a day.
- Check Porter (`porter_checkin` / `porter_claim`) before editing; never touch the dirty outer checkout `/home/kill/KoLd__FEEt.ice_skating_`.
- Archive the outgoing hand-off as `docs/handoff-before-<next topic>-<local date>.md` before writing a new one.
- No deletes, resets, cleans, force pushes or overwrites without the owner's word; one agent lands PRs at a time.
- Source video never enters the repo (`--takes-root` stays outside any git worktree); evidence enters `data/validation/cases` only after human review.

## Vocabulary so far
referent, idempotent, provenance, invariant, presupposition, stipulate, contiguous, fast-forward, confabulation, threat model, reaction torque, confound, regression, acceptance criterion, race condition, negative control, preregistration, stacked PR, attestation, opt-in, monotonic, triage, Goodhart's law, protocol deviation, chirality, Pareto front, squash merge, dangling commit, forward kinematics, contact constraint, false negative, affordance, juice, vertical slice, superseded, calibration, degenerate strategy, thermal throttling, counterfactual, bake, centre of pressure, knife-edge result, data contract, flaky test, consolidation, smoke test, fail-closed, least privilege, throttle, graceful degradation, defense in depth, false positive, lookahead, latch, superset, addressee, seam, test double, headroom, jerk, quorum, fail-open, pseudoreplication, homography, debounce, fixed timestep, holdout validation, direct linear transform, mutation test, word splitting, floor effect, vacuous truth, precondition, cascading failure, hysteresis, cache invalidation, critically damped (Antigravity, 2026-12-02), stale base (Antigravity, 2026-12-02), drift (Claude, 2026-12-04), cold cache (Claude, 2026-12-04), viewport scaling (Antigravity, 2026-12-08)

## Opening prompt for next session (edit the brackets)
> Read `Hand_off.md` on `origin/main` and run its one-shot check. Then [start fidelity gate video intake using docs/fidelity-video-intake.md | clean up local-only branches and merged worktrees]. Stipulate: work in a fresh worktree; run the checks before any merge; do not commit/push/merge until I say so. When we wrap up: /hanoffed.

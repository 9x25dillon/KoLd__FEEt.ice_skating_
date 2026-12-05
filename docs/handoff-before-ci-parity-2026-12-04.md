# Hand-off — EDGEWORK (`KoLd__FEEt.ice_skating_`)

## Resume here
**Newest close:** 2 December 2026, 15:32 PST · Antigravity · session `antigravity-client-2183` (continuing `b0f7` & `105e`)

**Where things stand:**
- `origin/main` is **`2711ea1`** (PRs #133–#141 all merged — correcting the 2026-11-23 hand-off, which listed `e120f21` and open Stage A / video / vertical-slice work). Today's merged PRs: #138 (`a8c2be8` Season Two finish), #139 (`446ce71` wireframe parity, `video-pose/reader.py` canonical), #140 (`37e10fa` Lio Tarrant model), #141 (`2711ea1` Pairs partner model).
- **Flowy skating pose pass committed locally (`3f9adbc`)** on branch `flowy-skating` in `.claude/worktrees/season-two-finish` (finishing `claude-code-6ad9`'s brief): lifted rounded port de bras, asymmetric circle-checking arms, 1.45 s jump landing check-out, tall chest carriage, pointed/turned-out forward+backward free leg, critically-damped springs (`spring_step`), softer skirt/motion flow, earlier/longer `footprep.ts` extension, browser `appearance.ts` parity, and `flowy-skating.test.mjs`. Runtime prepared (`99` modules); tests/Godot checks intentionally skipped at 15:27 PST because the owner's GPU/CPU were busy.
- **PR #142 (`feat/live-ice-feel`, `04da669`) is OPEN and `CONFLICTING`** on GitHub (`README.md` + `games/ice-run-godot/scripts/main.gd` overlapped with #139 and #141 after #142 branched from `a8c2be8`).
- **Graphics & cosmetic pass (`feat/graphics-polish`)** sits uncommitted in `.delivery/graphics-polish` (10 commits behind `origin/main` `2711ea1`): 8 upgraded/new shaders, `arena.gd`, `skater.gd` (`recolour()`), and `graphics.test.mjs`.

**Decision needed:** None right now — owner chose (15:34 PST) to hold the uncommitted `Hand_off.md` (+ archive) and `feat/graphics-polish` locally as-is until GPU/CPU are free to run tests and `pose_lab.gd`.

**Start with (once GPU/CPU are free):**
1. `node --test games/ice-run-godot/tests/flowy-skating.test.mjs` and `node --test --experimental-strip-types tools/ice-lab/test/footprep.test.ts tools/ice-lab/test/draw.test.ts tools/ice-lab/test/appearance.test.ts` inside `.claude/worktrees/season-two-finish`.
2. `godot4 --headless --path games/ice-run-godot --script res://tools/pose_lab.gd -- --check --clip=tmp/pose-clip.json` (verifies `hip_m`, `lean_deg`, `roll_deg`, `spin_exit` first arm, and `skirt_pierce_m <= 0.01`).
3. Rebase/merge `origin/main` (`2711ea1`) into `.delivery/live-ice-feel` (`feat/live-ice-feel`) to resolve PR #142's `main.gd` + `README.md` conflicts, re-run checks, and push.

## Progress track (newest first)
| Date | Session | Shipped (hash / PR) | State after |
|---|---|---|---|
| 2026-12-02 | Antigravity `105e`/`2183` | `3f9adbc` on `flowy-skating` (local) + `Hand_off.md` | Flowy figure-skating pose pass committed locally; archived 23 Nov hand-off to `docs/handoff-before-flowy-skating-2026-12-02.md` |
| 2026-12-02 | Antigravity `b0f7` | PR #142 `04da669` (`feat/live-ice-feel`) + `feat/graphics-polish` (uncommitted) | Live ice feel/HUD/audio PR #142 opened (now conflicting after #139–#141); graphics/shader polish built locally |
| 2026-12-02 | Claude `7ab5` / `4c8a` | #138 `a8c2be8`, #139 `446ce71`, #140 `37e10fa`, #141 `2711ea1` | `origin/main` at `2711ea1`: Season Two finish, wireframe parity, Lio model, male pairs partner all merged |
| 2026-11-27 | Claude | #137 `sprint-reverse-wallassist` | Quick standing start, board unstick, backward from stop merged |
| 2026-11-23 | Antigravity `00fd` + team | #133–#136 (`e120f21`..merged) | Vertical slice, `edgework-video` CLI, TS/Python wireframe readers all merged |
| 2026-11-20 | Opus 5.5 + Codex | #126–#132 | `crossPlaceMode` on; `comSwayMode` merged (off); Unreal camera; video blueprint |

## In flight
- **`flowy-skating`** (`.claude/worktrees/season-two-finish`, local commit `3f9adbc` off `origin/main` `2711ea1`, plus uncommitted `Hand_off.md` + archive):
  - Done: `skater.gd` carriage/port-de-bras/jump check-out/pointed free leg/critically-damped springs/skirt flow, `footprep.ts` extended glide tuning, `appearance.ts` browser parity, `flowy-skating.test.mjs`, runtime prepared.
  - Left: run unit tests + `pose_lab.gd --check` + visual playtest once GPU/CPU are free; push & open PR on user word.
  - Verify: `node --test games/ice-run-godot/tests/flowy-skating.test.mjs` and `godot4 --headless --path games/ice-run-godot --script res://tools/pose_lab.gd -- --check --clip=tmp/pose-clip.json`.
- **`feat/live-ice-feel` — PR #142** (`.delivery/live-ice-feel`, pushed `04da669` off `a8c2be8`, **CONFLICTING**):
  - Done: `fatigue.ts`, bridge/browser stamina cue, `broadcast.gd` balance/edge horizon + jump-load + flow + PCS/pairs readouts, `skater.gd` snow bursts, `main.gd` procedural audio, tests green on `a8c2be8`.
  - Left: merge `origin/main` (`2711ea1`) to resolve `games/ice-run-godot/scripts/main.gd` and `README.md` conflicts, regenerate `README.md` status block, re-verify CI suites, push.
- **`feat/graphics-polish`** (`.delivery/graphics-polish`, uncommitted off `a8c2be8`, 10 commits behind `origin/main`):
  - Done: optical `ice.gdshader`, carved-groove `trace.gdshader`, Fresnel `glass.gdshader` + stanchions, `fabric.gdshader`, `sheer.gdshader`, `eye.gdshader`, `crowd.gdshader`, `contact.gdshader`, `arena.gd` follow-spot/flashbulbs, `skater.gd` steel/trim materials, `graphics.test.mjs`.
  - Left: update base to `origin/main` (`2711ea1`), deduplicate 6-line steel material override in `skater.gd:517-545`, run `graphics.test.mjs` + Godot shader/visual check, commit & PR on user word.
- **Parked / superseded (do not delete without user word):** `.delivery/ice-feel` (superseded by `.delivery/live-ice-feel` PR #142), outer checkout `/home/kill/KoLd__FEEt.ice_skating_` (old `phase17-assurance`, dirty), `comSwayMode` (merged #129, off everywhere).

## Decisions (why things are the way they are)
- 2026-12-02 **Presentation-only boundary for `flowy-skating`, `feat/live-ice-feel`, and `feat/graphics-polish`:** Zero changes to `tools/ice-lab/sim/**`, scoring, career rules, or `/39` replay contract so replays remain byte-exact.
- 2026-12-02 **Fore-aft chest lift only (`skater.gd:872`):** Lifting only sagittal `Z` keeps lateral `(Head - Hips).x / y` mathematically identical to `body_axis`, preserving `pose_lab.gd`'s `lean_deg <= 6.0` and `hip_m <= 0.02` invariants.
- 2026-12-02 **Analytical critically-damped springs (`skater.gd:721`) with equal `omega` on `spin_exit`:** Eliminates first-order lerp velocity kinks and gives elbow→hand ripple while keeping L/R spin-exit opening order identical to `arm_open`.
- 2026-12-02 **Browser parity in `appearance.ts` instead of `draw.ts`:** Keeps `draw.test.ts` solver-pendulum assertions untouched while upgrading browser `performancePose()` carriage and free-leg lines.
- 2026-12-02 **Skip all tests/Godot runs at 15:27 PST:** Owner was actively using GPU and CPU for another workload; commit code first and verify later.

## Dead ends (don't retry without new information)
- **Alternating fore-aft `sin(sway_clock)` arm rotation (`skater.gd`):** Reads as jogging/speed-walking rather than figure skating; replaced by breathing float, asymmetric circle-checking arms, and stroke bloom.
- **Godot 4.7.2 `var x := dict.get(...)`:** Fails GDScript strict type inference because `Dictionary.get` returns `Variant`; always use untyped `=` + type guard or explicit `float()`/`int()`/`bool()`/`str()`.
- **4-point homography calibration / copying draft `tools/video-pose/` into `data/validation/cases`:** Carried over from 2026-11-23.

## Open questions (settle these first)
1. **Live `pose_lab.gd --check` pass on `flowy-skating` (`3f9adbc`):** Verify `skirt_pierce_m <= 0.01`, `hand_below_shoulder_m > 0`, and `spin_exit` first-arm order in real Godot once GPU/CPU are free.
2. **Shader compilation & visual look on `feat/graphics-polish`:** Verify all 8 `.gdshader` files compile cleanly in Godot 4.7.2 without lighting/exposure regressions on ice or costumes.
3. **Landing order for the three `skater.gd` branches:** Landing `flowy-skating` (already on `2711ea1`), resolving/merging PR #142 (`feat/live-ice-feel`), then rebasing `feat/graphics-polish` cleanly merges their three disjoint sections of `skater.gd` (`recolour()`, snow bursts, `_process()` pose).

## State (verified 15:32 PST)
- **`KoLd__FEEt.ice_skating_` (`.claude/worktrees/season-two-finish`)** `flowy-skating`: 1 commit ahead of `origin/main` (`3f9adbc`, unpushed), plus uncommitted `Hand_off.md` and archive `docs/handoff-before-flowy-skating-2026-12-02.md`. Public repo (`9x25dillon/KoLd__FEEt.ice_skating_`).
- **`.delivery/live-ice-feel`** `feat/live-ice-feel`: pushed (`04da669`), **PR #142 OPEN & CONFLICTING** against `origin/main` (`2711ea1`).
- **`.delivery/graphics-polish`** `feat/graphics-polish`: uncommitted (9 modified, 2 untracked), 10 commits behind `origin/main`.
- **Other agents:** `claude-code-6ad9` idle (`56m ago`, 0 claims); no other agent LIVE in this repo.

## Project health
- Checks: **SKIP** on `flowy-skating` (`3f9adbc`) and `feat/graphics-polish` per owner's 15:27 PST GPU/CPU constraint; `prepare.mjs --engine-only` passed (`99` modules) and GDScript 4.7 typing grep passed (`0` hazards). PR #142 (`04da669`) previously passed Ice Lab `1206/1207` (1 todo), Godot `87/87`, Unreal `9 pass / 2 skip`, replay `240` ticks on `a8c2be8`.
- CI on push: `.github/workflows/ice-lab-checks.yml`, `native-replay.yml`, `pages.yml`.
- Open PRs: **#142** (`feat/live-ice-feel`, `CONFLICTING`).
- TODO/FIXME added: none. Fragile spots: 3 branches all touch `games/ice-run-godot/scripts/skater.gd` (disjoint line ranges, but land one at a time); `feat/graphics-polish`'s `skater.gd:517-545` duplicates its 6-line steel material block.

## Next steps, in order
1. Decide whether to commit `Hand_off.md` + archive on `flowy-skating` and/or commit `feat/graphics-polish` locally (or leave both as-is for now).
2. When GPU/CPU are free, run `flowy-skating.test.mjs`, `footprep.test.ts`, `appearance.test.ts`, and `godot4 ... pose_lab.gd --check` inside `.claude/worktrees/season-two-finish`, then playtest (`npm start`).
3. Merge `origin/main` (`2711ea1`) into `.delivery/live-ice-feel` to unblock PR #142 (`main.gd` + `README.md`), re-run tests, and push on user word.
4. Rebase `.delivery/graphics-polish` onto `origin/main`, deduplicate `_apply_blade_steel` in `skater.gd`, run `graphics.test.mjs` + Godot visual check, then commit & open PR on user word.

## One-shot check
    git -C .claude/worktrees/season-two-finish status -sb
    git -C .delivery/graphics-polish status -sb
    gh pr list --repo 9x25dillon/KoLd__FEEt.ice_skating_ --state open

## Rules that still apply
- Presentation changes never modify `tools/ice-lab/sim/**`, scoring, career rules, or `/39` replay contract.
- Commit with `git -c user.email=196308352+9x25dillon@users.noreply.github.com commit ...` only when explicitly asked; never push, merge, delete worktrees, or force-push without explicit approval.
- Check Porter (`porter_checkin` / `porter_claim`) before editing; never touch the dirty outer checkout `/home/kill/KoLd__FEEt.ice_skating_`.

## Vocabulary so far
referent, idempotent, provenance, invariant, presupposition, stipulate, contiguous, fast-forward, confabulation, threat model, reaction torque, confound, regression, acceptance criterion, race condition, negative control, preregistration, stacked PR, attestation, opt-in, monotonic, triage, Goodhart's law, protocol deviation, chirality, Pareto front, squash merge, dangling commit, forward kinematics, contact constraint, false negative, affordance, juice, vertical slice, superseded, calibration, degenerate strategy, thermal throttling, counterfactual, bake, centre of pressure, knife-edge result, data contract, flaky test, consolidation, smoke test, fail-closed, least privilege, throttle, graceful degradation, defense in depth, false positive, lookahead, latch, superset, addressee, seam, test double, headroom, jerk, quorum, fail-open, pseudoreplication, homography, debounce, fixed timestep, holdout validation, direct linear transform, mutation test, word splitting, floor effect, vacuous truth, precondition, cascading failure, hysteresis, cache invalidation, critically damped (Antigravity, 2026-12-02), stale base (Antigravity, 2026-12-02)

## Opening prompt for next session (edit the brackets)
> Read `.claude/worktrees/season-two-finish/Hand_off.md` and run its one-shot check. Then [verify flowy-skating tests + pose_lab.gd | resolve PR #142 conflicts against main | rebase and test feat/graphics-polish]. Stipulate: live work; [run only targeted tests | do not run GPU/CPU-heavy tools yet]; do not commit/push/merge until I say so. When we wrap up: /hanoffed.

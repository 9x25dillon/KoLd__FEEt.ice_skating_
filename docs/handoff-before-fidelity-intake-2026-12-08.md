# Hand-off — EDGEWORK (`KoLd__FEEt.ice_skating_`)

## Resume here
**Newest close:** 4 December 2026, 18:30 PST · Claude Code (Opus 5.5) · sessions `claude-code-38f4`, `claude-code-527d`

**Where things stand:**
- `origin/main` is **`3945aa9`** (#147). Everything from the 2 December hand-off has landed: #142 (`a27a01a`), #143 (`17e54a0`), the flowy-skating pass `3f9adbc` (via `d1508fb` inside #145), #145 (`c5bc1a3`), #144 (`f8e62ca`), #146 (`f86a3a7`), #147 (`3945aa9`). No PR is open apart from the one carrying this hand-off.
- **CI ("Ice Lab checks") has been red on `main` since #145** (merged without tests). Cause: `3f9adbc` changed 17 constants in `games/ice-run-godot/scripts/skater.gd` (shoulders, arm lag, sway, wrists, skirt) and none reached `games/ice-run-unreal/Source/IceRun/IceSkater.cpp`; `games/ice-run-unreal/tests/project.test.mjs` ("the C++ skater keeps skater.gd's constants") stops at the first one. **Branch `fix/ci-parity-and-handoff` ports all 17 and regenerates the README status block**; with Godot hidden as on the runner, all 12 CI steps pass locally. On the PR's first CI run the job then got further and failed the edgework-video Python lane (added in #146): the runner has no `ffmpeg`, which 20 of its tests need to build fixture clips. The branch now installs ffmpeg in the workflow.
- **Save directory restored.** #145 renamed `config/name` to "EDGEWORK · Ice Run (Ultra Showcase)", which moved the user data directory; #147 restored "EDGEWORK · Ice Run" (owner's call), so the owner's 27 Nov career and 14 Nov preferences load again. The career started on 3 Dec sits untouched in `~/.local/share/godot/app_userdata/EDGEWORK · Ice Run (Ultra Showcase)/`.
- The owner's `~/Work(EdgeWork)` folder (when the owner says "WORK(KoLd__fEEt)", this is it) is integrated: O1 pose2d and O3 metrics (#146); review harness and evidence (#147).

**Decision needed:** None to merge this. Next direction (see Open questions): the tutorial, and whether to port the flowy limb logic to Unreal.

**Start with:**
1. `gh run list --repo 9x25dillon/KoLd__FEEt.ice_skating_ --branch main --workflow "Ice Lab checks" --limit 1` — expect `success` once this branch is merged.
2. Pick up the tutorial (owner direction, 10 Nov: balance first, then the tutorial; balance landed in #134 and #138).

## Progress track (newest first)
| Date (PST) | Session | Shipped (hash / PR) | State after |
|---|---|---|---|
| 2026-12-04 18:30 | Claude `527d` | `fix/ci-parity-and-handoff` (this PR) | 17 Unreal skater constants ported from `skater.gd`; README status block regenerated (Ice Lab 1238, Godot bridge 114, Unreal 11); 2 Dec hand-off archived; this hand-off |
| 2026-12-04 17:34–17:59 | Claude `38f4` | #146 `f86a3a7`, #147 `3945aa9` | O1 pose2d lane, O3 metrics, golden pipeline test, Python CI; career-farm test in `npm test`; opt-in `npm run test:review`; `docs/evidence/`; app name restored |
| 2026-12-04 17:34 | — | #144 `f8e62ca` | Controller acceptance without hands (`pad-acceptance.test.mjs`); disconnect-pause race and landing-burst fixes |
| 2026-12-04 00:42 | Antigravity `4dd6` (with `8011`, `9fab`, `1760`, `2f0a`, `e319`, `5098`) | #145 `c5bc1a3` | AAA showcase: flowy skating, graphics polish, Coach Mara, D4 router guardrail, broadcast visuals, DirectorCam, slow-mo replay, Ultra 1080p. Merged without tests; CI red after |
| 2026-12-02 15:38–19:38 | — | #142 `a27a01a`, #143 `17e54a0` | Live ice feel merged; README status block after #142 |
| 2026-12-02 | Antigravity `105e`/`2183`, `b0f7` | `3f9adbc` (local then), #142 opened | See `docs/handoff-before-ci-parity-2026-12-04.md` |
| 2026-12-02 | Claude `7ab5` / `4c8a` | #138 `a8c2be8`, #139 `446ce71`, #140 `37e10fa`, #141 `2711ea1` | Season Two finish, wireframe parity, Lio model, pairs partner |
| 2026-11-27 | Claude | #137 | Quick standing start, board unstick, backward from a stop |
| 2026-11-23 | Antigravity `00fd` + team | #133–#136 | Vertical slice, `edgework-video` CLI, TS/Python wireframe readers |
| 2026-11-20 | Opus 5.5 + Codex | #126–#132 | `crossPlaceMode` on; `comSwayMode` merged (off); Unreal camera; video blueprint |

## In flight
- **`fix/ci-parity-and-handoff`** (worktree `~/Work(EdgeWork)/edgework-ci-handoff`, off `origin/main` `3945aa9`): pushed with a PR for the owner to merge.
- **Local-only branches, never pushed** (found in the 4 Dec worktree audit; nothing else holds them): `feat/presentation-showcase` (browser presentation page, `tools/ice-lab/showcase/*`), `feat/tiers-and-blueprint` (competition tiers, `data/competition-formats.json`), `bench-1080p-harness` (Milestone C 1080p benchmark). Owner to push or drop.
- **Local `archive/edgework-*` branches:** each `~/Work(EdgeWork)` review worktree's raw state (review-codex, review-qwen r1/r2/r4/r5, vertical-slice). Kept local on purpose.
- **Worktrees:** 140 registered on 4 Dec (74 clean and merged, 44 stale entries whose folders are gone; `.delivery` ≈ 54 GB). Cleanup only on the owner's word; `git worktree prune` removes only the stale entries.
- **`.claude/worktrees/season-two-finish`:** its uncommitted `Hand_off.md` and archive are now in `docs/` on this branch; the copies there can go once this merges (owner's word).

## Decisions (why things are the way they are)
- 2026-12-04 **Unreal follows Godot for skater constants.** The 17 flowy values were ported to `IceSkater.cpp` instead of reverting `skater.gd`, because the flowy pass is what the owner plays. Only the numbers moved: Unreal still runs its pre-flowy limb code, so its arms and skirt will not match Godot's until the logic is ported too.
- 2026-12-04 **App name stays "EDGEWORK · Ice Run"** (owner). Godot names the user data directory after `config/name`, so a rename orphans every save. If a display title must change later, pin the directory with `config/use_custom_user_dir` + `config/custom_user_dir_name` first.
- 2026-12-04 **The review harness is opt-in** (`npm run test:review`): it needs a real Godot and runs a full export, so its files are `*.review.mjs`, outside CI's `tests/*.test.mjs` glob, and every test skips with a reason when Godot is missing. The script runs `godot4 --headless --path games/ice-run-godot --import` first.
- 2026-12-04 **Review evidence kept byte for byte** in `docs/evidence/`; `docs/evidence/.gitignore` un-ignores its `*.log` files.
- 2026-12-02 **Presentation-only boundary** (still in force): presentation work never changes `tools/ice-lab/sim/**`, scoring, career rules, or the replay contract.
- 2026-11-23 **Research-only licensing for 3D pose backends** (still in force): GVHMR/WHAM/SMPL/YOLOv8 for internal measurement and prototype animation only; legal review before shipping anything derived from them.
- 2026-11-20 **Cosmetic video motion owns only `arms` + `head`** (still in force): trunk lean and twist are physics; evidence never comes from 3D pose-model root trajectories until measured on skating.

## Dead ends and traps (don't retry without new information)
- **Cold Godot import cache:** on a fresh worktree, `review_controller.gd` fails to attach `main.gd` (harness crashes at `group_navigation`, `m` is Nil). Run the `--import` step first; `test:review` does.
- **`pad-acceptance.test.mjs` with a physical pad plugged in:** fails 12 checks (triggers, paddles, disconnect, rumble) because the game binds the real pad (PowerA FUSION Pro 4) instead of the uinput one. Fails the same on unmodified `main`. Unplug the pad, or teach the test to ignore physical pads. CI skips it.
- **A local CI run is not the runner:** this machine has ffmpeg, Godot and a pad; the runner has none of them. A new lane that shells out to a tool needs an install step in `ice-lab-checks.yml`, and an earlier failing step hides later ones (the job stops at the first).
- **The constants parity test stops at its first mismatch.** After changing `skater.gd` constants, compare all of them (see the loop in `games/ice-run-unreal/tests/project.test.mjs`) before pushing.
- **Generating the README status block on this machine** counts Godot tests as passing that CI skips. Hide Godot first (drop `~/.local/bin` from `PATH`, set `GODOT_BIN` to a missing path) or let CI's numbers stand.
- **Godot 4.7.2 `var x := dict.get(...)`** fails strict typing (carried over from 2 Dec).

## Open questions (settle these first)
1. **The tutorial:** next in the owner's 10 Nov order. A jump lesson exists (#128); nothing since the balance pass.
2. **Port the flowy limb logic to Unreal?** `spring_step` critically damped limbs, the 1.45 s jump check-out, chest carriage (`3f9adbc`). Constants alone leave the clients visibly different.
3. **`scroll_reached_content` regressed:** the review harness check passed on 23 Nov (r5) and fails now (focus moving to a lower setting no longer scrolls the menu to it). The Node suite does not assert it.
4. **The 3 Dec career** under "(Ultra Showcase)": keep, copy over, or delete (owner).
5. **Old commits expose the owner's personal email:** 614 author/committer entries on `main` (2 Sep – 15 Nov) predate the no-reply rule. Rewriting public history is not planned; the owner can turn on GitHub's "Block command line pushes that expose my email".

## State (verified 18:30 PST)
- `origin/main` `3945aa9`; branch `fix/ci-parity-and-handoff` pushed, PR open for the owner.
- No other agent live in this repo (Porter: only stale sessions, 15–31 days old).
- Public repo (`9x25dillon/KoLd__FEEt.ice_skating_`).

## Project health
- Local reproduction of `ice-lab-checks.yml` on this branch, Godot hidden: all 12 steps pass. Ice Lab 1238 (1237 pass, 1 todo), Godot bridge 114 (105 pass, 9 skipped), Unreal contract 11 (9 pass, 2 skipped), replay verified, video-pose 28 OK, edgework-video 53 OK, fidelity report current, README status block current.
- With Godot 4.7.2 (opt-in `npm run test:review`): review-controller 12/12 after the name restore; review-distribution 4/4 (run earlier on 4 Dec, before the restore).
- Fidelity gate: **not met** (validator 11 pass of 38 cases; most observable classes have 0 of the 3 external cases they need).
- Fragile: `skater.gd` and `IceSkater.cpp` must change together; `project.godot` `config/name` sets the save path.

## Next steps, in order
1. Merge this PR; confirm "Ice Lab checks" is green on `main`.
2. Start the tutorial (open question 1).
3. Decide on porting the flowy limb logic to Unreal (open question 2).
4. Fix the `scroll_reached_content` regression.
5. Push or drop the three local-only branches; then worktree cleanup on the owner's word.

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
referent, idempotent, provenance, invariant, presupposition, stipulate, contiguous, fast-forward, confabulation, threat model, reaction torque, confound, regression, acceptance criterion, race condition, negative control, preregistration, stacked PR, attestation, opt-in, monotonic, triage, Goodhart's law, protocol deviation, chirality, Pareto front, squash merge, dangling commit, forward kinematics, contact constraint, false negative, affordance, juice, vertical slice, superseded, calibration, degenerate strategy, thermal throttling, counterfactual, bake, centre of pressure, knife-edge result, data contract, flaky test, consolidation, smoke test, fail-closed, least privilege, throttle, graceful degradation, defense in depth, false positive, lookahead, latch, superset, addressee, seam, test double, headroom, jerk, quorum, fail-open, pseudoreplication, homography, debounce, fixed timestep, holdout validation, direct linear transform, mutation test, word splitting, floor effect, vacuous truth, precondition, cascading failure, hysteresis, cache invalidation, critically damped (Antigravity, 2026-12-02), stale base (Antigravity, 2026-12-02), drift (Claude, 2026-12-04), cold cache (Claude, 2026-12-04)

## Opening prompt for next session (edit the brackets)
> Read `Hand_off.md` on `origin/main` and run its one-shot check. Then [start the tutorial | port the flowy limb logic to Unreal | fix scroll_reached_content]. Stipulate: work in a fresh worktree; run the checks before any merge; do not commit/push/merge until I say so. When we wrap up: /hanoffed.

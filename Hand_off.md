# Hand-off — EDGEWORK (`KoLd__FEEt.ice_skating_`)

## Resume here
**Newest close:** 25 December 2026, 20:24 PST · Claude Code (Opus 5.6) · session `79022d2e`

**Where things stand:** `origin/main` is `1b5f706`: the fx pack, two routines skated from video (wireframe, then rendered), and ponytails that swing all landed today (#266, #268, #269, #270). Draft **#271** (this branch) gives the podium, the kiss-and-cry and the warm-up the same hair and fixes three ways the tail was thrown into the air. Draft **#267** (title screen and menus) fails its checks on one line of text and still points at a branch that is already merged. Two worktrees hold finished but uncommitted work by Antigravity.

**This file merges two hand-offs.** Antigravity closed at 20:18 in `ew-gfx-polish` and left its own `Hand_off.md` there, uncommitted. Everything in it that still holds is here. Two things in it are out of date: the hair files are committed (#271), and #267 is not the only open PR.

**Decision needed:** merge #271 once its checks pass? Reply `Merge 271 when green`.

**Start with:**
1. `gh pr checks 271 --repo 9x25dillon/KoLd__FEEt.ice_skating_`: all five should pass.
2. On `feat/menu-title-story`, `games/ice-run-godot/scripts/main.gd:943`: put back the button text `Photo mode   /   hold the ice still and frame your own shot`. The Unreal parity test (`games/ice-run-unreal/tests/project.test.mjs:277`) looks for it; that is why #267 is red.
3. `gh pr edit 267 --repo 9x25dillon/KoLd__FEEt.ice_skating_ --base main`: it merges into main with no conflicts (tried with `git merge-tree`).

## Progress track (newest first)
| Date (PST) | Session | Shipped (hash / PR) | State after |
|---|---|---|---|
| 2026-12-25 20:17 | Claude `79022d2e` | draft #271 `4ccf68f` | Hair swings on the podium, the bench and in the warm-up. New-pose, stutter and start-at-speed faults fixed. |
| 2026-12-25 20:06 | Claude `79022d2e` | #270 `1b5f706` | Ponytails and braids swing (`fx/hair.gd`), from seven bones added at run time. |
| 2026-12-25 19:09 | Claude `79022d2e` | #269 `8b0170c` | Triple loop from video: 106 frames, 0.53 s off the ice, 34 cm. Routine picker. |
| 2026-12-25 18:16 | Claude `79022d2e` | #268 `ea26cf0` | Two spins from video: 413 frames. Tracking, 3D lift and arm check in `tools/video-pose/routine/`. |
| 2026-12-25 17:44 | Claude `79022d2e` + Antigravity `f06e` | #266 `2c91274` | The fx pack runs: black-ice rink, light trails, cloud breath, pairs event, trick book. |
| 2026-12-25 17:37 | Antigravity `f06e` | draft #267 `275d680` | Cold Open title screen, five-door menu, `Watch scene`, menu sounds off. |
| 2026-12-25 | Antigravity `f06e` | uncommitted | `ew-gfx-polish` (shaders) and `ew-lateral-stroking` (stroking), see below. |
| 2026-12-25 16:02 | Codex `01a2afa8` | uncommitted | `ew-claude-hooks`: safety hooks for Claude sessions. |
| 2026-12-21 | Claude `ab02`, Antigravity `56de` | `feat/serac-descent` `98d7064` and earlier | See `docs/handoff-before-gfx-polish-2026-12-25.md`. |

## In flight
- **Hair, #271** on `feat/hair-on-the-podium` (pushed, draft). Done: code, tests, looked at in the running game. Left: the owner's merge. Verify: `node --test games/ice-run-godot/tests/hair.test.mjs` (needs Godot).
- **Menus, #267** on `feat/menu-title-story` (pushed, draft, checks red). Left: the two fixes under "Start with"; decide where `fx_pack.gd`'s "Skated from video" entry goes among the five doors; try it with a controller.
- **`ew-gfx-polish`** on `feat/gfx-polish` (uncommitted, 13 code files). Shader hashes without `sin`, cheaper `works_concrete`, a crisper wireframe rim, a routine counter and restart. Left: compile and look at it in Godot, then a draft PR. Its code applies cleanly on top of #271 (tried with `git apply --check`). Leave its `Hand_off.md` out of that commit: this one replaces it. The archive beside it is the same file as here.
- **`ew-lateral-stroking`** on `feat/lateral-stroking-styles` (uncommitted: `carriage.ts`, `skater.gd`). Arms closer in, forward and reverse pumping. Left: `node games/ice-run-godot/tools/prepare.mjs`, skate it both ways, then a draft PR. Applies cleanly on top of #271.
- **`ew-claude-hooks`** (uncommitted: `.claude/`, `docs/claude-hooks.md`). Left: the owner's review.
- **Pairs lifts** (not started). In `lift.1` the partner floats well above the lifting skater's hands. `tools/ice-lab/game/motion/pairs.ts:15` puts the partner 1.35 m up; `fx/pairs/pair_hands.gd` `place_partner` applies it. A task card with a full brief is waiting in the app ("Bring the pair's hands together in lifts").

## Decisions (why things are the way they are)
- 2026-12-25 **Motion measured from TikTok clips stays on this PC** (owner). The public repo gets motion only from openly licensed clips, with the video's author credited and the skater not named.
- 2026-12-25 **Wireframe first, then the rendered skater, with the arms checked against the video in every frame** (owner). Numbers and limits: `docs/video-routine.md`.
- 2026-12-25 **Breath is a cloud**: clear, then white, then a dim grey as the skater tires. Not streams (owner).
- 2026-12-25 **Hair is real bones added at run time**, so shadow, mirror, wireframe and boost light follow by themselves. Rejected: editing `skater.gd` (another session has it open) and new models.
- 2026-12-25 **The fx pack hands out the hair** as skaters appear (`hair_for_all`). Rejected: editing `podium.gd` and `kiss_cry.gd`; without the pack they still work.
- 2026-12-25 **Cold Open at every launch, `Watch scene` by hand, menu sounds off** (owner, #267).
- 2026-12-25 **No splayed "baby bird" arms or stiff legs** when stroking (owner).
- **Each "Merge when green" covers one PR.** Otherwise agents open drafts and stop (`docs/owner-lock.md`).

## Dead ends and traps
- **Do not run the bridge suite beside other suites.** `host.test.mjs` has a 15 s limit and was cancelled with seven suites going at once ("161 pass, 0 fail"). Alone: 162. Check `cancelled`, not only `fail`.
- **Saving a picture stalls the game** for about a quarter of a second, and what moves shows it. Take numbers in a run that saves no pictures.
- **Still air** made the ponytail trail too far round in a spin. The air now turns with the head (`SWIRL`, `RUB` in `hair.gd`).
- `--capture` ends play after its shot. For a scripted run set `main.screenshot_test = false` once the game is up.
- A new worktree has no `games/ice-run-godot/runtime/` until `tools/prepare.mjs` has run.
- The tracker exists: `tools/video-pose/routine/`. Do not write another.
- `docs/pairs-event.md` gives clip times as phases; the code uses seconds. Change both or neither.
- zsh stops a whole command when a glob matches nothing: use `find`, or quote it.

## Open questions (settle these first)
1. **The body itself jumps in places.** In a programme of jump, spin, jump, 5 of 4,024 frames had the head snap to a new pose, once 22 cm in the air. The hair hides it; the body does not. Log the bones around those frames.
2. **Five more swinging heads in the warm-up:** the cost was not measured. One is about 0.065 ms a frame. Run a warm-up with `--disable-vsync`.
3. **The ghost skater's hair is still stiff** (`main.gd:285`, made before the pack). Give it hair, or leave it as a ghost?
4. **Choosing a routine with a controller** has not been tried by hand.
5. Carried over: `twistConserveMode` stays off until a playtest; nine Godot surface shaders wait in `ew-ref-realism-p2`.

## State (verified 20:18–20:24 PST)
- `origin/main` `1b5f706`. This branch is 0 behind.
- **#271**: no conflicts; on `4ccf68f` owner-lock and both Node 24 runs passed, and Node 26 had not started. Adding this file started the checks again.
- **#267**: no conflicts, base `feat/boost-breath-finish` (merged), test runs red.
- Outer checkout `~/KoLd__FEEt.ice_skating_`: about 99 old changed files. Never touch it.
- Antigravity was still open after its 20:18 hand-off, but had changed no file in any worktree since. The repo is **public**.

## Project health
- On `4ccf68f`: `hair`, `kiss-cry`, `broadcast-ceremony`, `routine` pass with Godot 4.7.2. Bridge suite as CI runs it: 186 tests, 162 pass, 0 fail, 24 skipped. `tools/video-pose`: 35 pass. `libm-guard`: 24 recorded, none new.
- Not run here: Ice Lab tests and typecheck (npm packages are not installed in this worktree). CI runs the Ice Lab tests.
- Small weak spot: `give_hair` (`fx/fx_pack.gd:124`) would add a second tail to a skater that leaves a scene and comes back. Nothing does that today.

## Next steps, in order
1. Owner: `Merge 271 when green`.
2. #267: restore the photo-mode text, retarget to `main`, get it green, try it with a controller.
3. `ew-gfx-polish`: compile and look at it in Godot, then a draft PR.
4. `ew-lateral-stroking`: prepare, skate forward and in reverse, then a draft PR.
5. Pairs lifts: start the waiting card.
6. The jumping body (open question 1).

## One-shot check
    bash ~/.claude/skills/hanoffed/scripts/scan.sh --root ~/Work\(EdgeWork\) --fetch
    gh pr list --repo 9x25dillon/KoLd__FEEt.ice_skating_ --state open
    git -C ~/Work\(EdgeWork\)/ew-gfx-polish status -sb
    git -C ~/Work\(EdgeWork\)/ew-lateral-stroking status -sb

## Rules that still apply
- **Delete nothing:** no deletes, resets, cleans, force pushes, or overwriting an unarchived hand-off.
- **Public repo:** commit only as `196308352+9x25dillon@users.noreply.github.com`. Nothing from `pics and vids` or `~/edgework-takes` goes in, nor any secret or private email.
- **Draft PRs only.** Never apply `owner-lock`; never merge without the owner's word for that PR.
- **Porter:** check in and claim before editing; leave other agents' worktrees alone.
- **Coding goes through `kgirl` first**; review its diffs.
- **One windowed Godot at a time**; headless runs may share. No full Godot suite locally.
- Physics changes are the owner's call.

## Vocabulary so far
… retraction (24 Dec) · clean-room · redaction · retarget · fresnel · **observer effect · tolerance (25 Dec)**. Full ledger: `~/.claude/skills/hanoffed/vocabulary.md`.

## Opening prompt for next session (edit the brackets)
> Read `Hand_off.md` in `~/Work(EdgeWork)/ew-video-routine` and run its one-shot check. Then [fix #267: photo-mode text, base to main, checks green | look at `ew-gfx-polish` in Godot and open a draft PR]. Stipulate: live work, draft PRs only. Done means [all checks green and one still of each changed screen that you have looked at]. When we wrap up: /hanoffed [target].

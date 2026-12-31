# Hand-off — EDGEWORK (`KoLd__FEEt.ice_skating_`)

## Resume here
**Newest close:** 30 December 2026, 17:00 PST · Claude Code, Opus 5.6 (orchestrating; Porter `claude-code-410c`)

**Where things stand:** `main` is `b69c517`, all GitHub checks green. Six PRs merged since the last hand-off, each on
the owner's word: #283 (28 Dec), then #284, #286, #285, #287 and #288. New to play: 79 more trick clips, nine styles,
18 more moves on the trick button (M), finer push shavings. The owner's desktop icon opens a build identical to `main`.

**Correction:** the last hand-off listed the Unreal breath plume as still to do. It is on `main` (`IceBreath.cpp`).

**Decided:** the goals below and their order, confirmed by the owner on 30 December. Mountain race first.

**Start with:**
1. `gh pr list --state open` (expect #289, a draft, and this hand-off's PR if it is not merged).
2. Ask what the owner found while playing. That goes ahead of everything else.
3. Goal 1, step 1: read `docs/serac-descent-design.md` sections 6.7 to 6.11 and issue #264.

## The goals, in order
Fuller version on the owner's PC: `~/Work(EdgeWork)/NEXT-SESSION-GOALS.md`.

1. **Race down the mountain (Codex).** Serac Descent Act I, 250 m, playable from the Play menu: top to bottom on a
   controller, with a time and an instant restart. Grey slope first, scenery after. Track `serac-act1-v2`, corridor,
   pilot, ghost code and three shaders exist; `bridge/engine.mjs` has no Serac mode.
   **Biggest risk, settle first:** strokes at 7 m/s and above leave the blade in a flat skid (#264). In the design's
   sweep, a run with no strokes for 3 s before each turn finished 10 of 10; with 2 s, 2 of 10; stroking up to the turn,
   0 of 10. A player will push into turns. How the mode handles that is a design choice; changing the solver is the
   owner's.
2. **Beat your own ghost (Claude).** Your best run replayed beside you, seconds ahead or behind on screen, kept after
   closing. For Ice Run, Glacier crossing and the race.
3. **Ice Show night (agy).** Spotlight, music, crowd, no score. Choose tricks by hand, take a bow, watch it back with
   show cameras.
4. **Two outside players.** The Windows package on a real PC, a download page, 15 minutes each, feedback files back.

`bridge/engine.mjs` is wanted by goals 1, 2 and probably 3: claim it, keep edits small, merge in that order.

## Progress track (newest first)
| Date (PST) | Session | Shipped (hash / PR) | State after |
|---|---|---|---|
| 2026-12-30 | Codex + Claude `410c` | **#288** `37f62ca` (merged as `b69c517`) | Push shavings are a line of fine ice, not beads |
| 2026-12-30 | agy `87f5` + Claude `410c` | **#287** `0e33132` (merged as `888201e`) | 18 more trick button moves; the moonwalk travels |
| 2026-12-30 | agy `87f5` + Claude `410c` | **#285** `8562244` (merged as `79002a4`) | 747 clips, 36 styles; formatting undone, two knee poses lowered |
| 2026-12-30 | Claude `410c` | **#286** `ccf1227` (merged as `7523a59`) | The browser game starts where saved data is blocked |
| 2026-12-30 | Claude `bbd1`, reviewed by `410c` | **#284** `7bc7d39` (merged as `2d1d774`) | Browser game: motion setting, own Aurora reference |
| 2026-12-28 | Claude `bbd1` | **#283** (merged as `5767cf9`) | The trick button |
| earlier | | | `docs/handoff-before-trick-button-2026-12-30.md` and older archives |

## In flight
- **#289, Unreal per-blade shadows** (`feat/unreal-blade-shadows`, `76cc62d`, draft, checks green). The shadow lay
  across the blade; fixed, and the axes were checked by reading. Never compiled or seen: Unreal is not installed here.
- **`playtest/2026-12-30`** (`5da3413`, pushed): the merge the icon's build came from. Same files as `main`. No PR needed.
- **Windows package** of `9d95af1` (tricks, without the shavings): passed its self-test under Wine, not on Windows.
- **Discord:** optional. The owner's server has 2 members, and they don't use Discord. Needs their Application ID.
- **`phase17-assurance`, the outer checkout:** the owner's saves live there. **Read only; never tidy it.**

## Decisions (why)
- **Tricks earn no points** (owner, 28 December). Add moves, not scoring.
- **Keep adding features** (owner, 28 December). Don't re-offer a freeze.
- **Shavings: spread each frame's births along the blade's path** (`spread_births` in `skater.gd`), for a push only.
  Carve and slip keep one birth point; WHEN shavings appear is unchanged.
- **The icon follows a link,** `~/Work(EdgeWork)/EDGEWORK-current`. To change build, repoint it, after a smoke test.

## Dead ends (don't retry without new information)
- **`local_coords = true` for shavings:** they hang behind the heel and leave no trail, and switching it moves grains in flight.
- **Reading the first "failing test" in an Ice Lab log:** it is the known todo in `discretisation.test.ts`. Look for the
  step that failed; it is usually the README count.
- **`save directory matches the documented Linux path` failing:** it does whenever `XDG_DATA_HOME` is set.
- **Filming jumps on a curve:** the camera ends up behind the boards. Put her back mid-rink before each jump.
- **Codex started in `~/Work(EdgeWork)`:** the harness stalls. Start it inside `ew-codex`.
- **`load()` as a shader test:** it does not compile the shader. Ask for its uniforms.

## Open questions (settle first)
1. Do the new moves look right to the owner in play? They were filmed and drawn without errors; jumps last about 0.6 s
   and are hard to read.
2. How hard is Glacier crossing, and does "BOARDS AHEAD!" nag?
3. Do the new shavings cost frame rate? Not measured (`tools/polish_bench.gd`).
4. Which songs for the show? Who are the two testers, and has either a Windows PC?

## State (verified 30 December, 17:00 PST)
- **`main` `b69c517`:** Ice Lab checks and Godot game opens both passed on GitHub.
- **Combined build `5da3413`:** Ice Lab 1619 tests, 1618 pass, 1 todo; Unreal contract 50, 47 pass, 3 skipped; Godot
  without the pad test 220, 219 pass, the one failure being the `XDG_DATA_HOME` case above. The packaged game's smoke test
  passed headless.
- **Pad acceptance:** passed alone in Codex's worktree, on the shavings branch, not on the combined build.
- Fidelity gate: **not met**, as before.

## Project health
- **Not checked:** the packaged build in a window by an agent, real Windows, any phone, Unreal compiled.
- **Types:** the two old `tsc` errors in `soundscape.ts` were not looked at today.
- **Worktrees:** about 159 share this repo, many with old uncommitted edits. Leave them alone unless the owner asks.

## One-shot check
    gh pr list --repo 9x25dillon/KoLd__FEEt.ice_skating_ --state open
    gh run list --repo 9x25dillon/KoLd__FEEt.ice_skating_ --branch main --limit 4
    node games/ice-run-godot/tools/prepare.mjs --engine-only && node games/ice-run-godot/tools/starts_check.mjs

## Rules that still apply
- Delete nothing (`rm -r`, `reset --hard`, force push); never overwrite an unarchived `Hand_off.md`.
- Draft PRs only; merge only on the owner's word for that PR; never apply `owner-lock`.
- `tools/ice-lab/sim/`, its fixtures and the race track files are protected: no change without the owner.
- Public repo: the noreply commit address; no secrets, personal paths or reference footage.
- Run the game for tests with a throwaway `XDG_DATA_HOME`. Pad acceptance runs alone, with no game open.
- Porter check-in and claim before editing; one session writes the hand-off and the README counts. If another agent is
  to edit a file, release the claim first.

## Opening prompt for next session (edit the brackets)
> Read `Hand_off.md` and run its one-shot check. While playing I found: [ … ]. Then start Goal 1 with Codex, and agy on
> Goal 3. Draft PRs only. When we wrap up: /hanoffed.

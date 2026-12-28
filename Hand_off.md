# Hand-off — EDGEWORK (`KoLd__FEEt.ice_skating_`)

## Resume here
**Newest close:** 27 December 2026, ~17:05 PST · Claude Code, Opus 5.6 · session `6a75fbd8`

**Where things stand:** Everything recent is on one branch, **`feat/alpha-playtest`**, open as **draft PR #276**. It holds
drafts #272, #273, #275 and #267, the finished `phase17-assurance` work (Glacier crossing, "BOARDS AHEAD!", turn and
replay tests) and the realism shaders. Alpha packages for Linux and Windows were built from `cf4b16f`; only the Linux
one has been run.

**Since then (17:16 PST): the owner merged #272 to #277 into `main`.** Resolving the conflicts on GitHub kept both sides in
six files, so the Godot game on `main` did not start (`main.gd` parse error, four shaders with a name declared twice). The
branch `fix/main-after-merges` restores the tested files. GitHub's checks have no Godot, so they could not see it. The
packages above are not affected. Below, "draft" and "In flight" describe the time before those merges.

**Corrects the last hand-off:** it called #273 and #275 green. Their GitHub checks had failed (runs `52103983313`,
`52103124152`) on three Unreal parity tests. #276 fixes those three. #267's photo-mode label is already restored.

**Decision needed:** how many members does the owner's Discord server have? Under 25, an unverified Activity can run there.

**Start with** (from the worktree `.claude/worktrees/playtest-build`):
1. `gh pr list --state open`: the `fix/main-after-merges` PR has to land before any work on `main`.
2. Play it: `games/ice-run-godot/exports/playtest/2026.12.28-cf4b16f-002025/EDGEWORK-playtest-linux/EDGEWORK.x86_64`
3. Read `docs/discord-activity-plan.md` and start the route the owner picks.

## Progress track (newest first)
| Date (PST) | Session | Shipped (hash / PR) | State after |
|---|---|---|---|
| 2026-12-27 16:55–17:05 | Claude `6a75fbd8` | `6494716` on #276 | Playtest report tests no longer hang up before their replies; README counts current |
| 2026-12-27 15:39–16:52 | Claude `6a75fbd8` | draft **#276** `22c5585` `4a6d0c5` `0ce693d` `2a00cb3` `cf4b16f` `ed08479` | One branch and one build with everything; leg-growing-while-paused bug fixed; Discord plan written |
| 2026-12-27 | `agy` `8831` + Codex `d1c9` | draft **#275** `3be1ed0` | Graphics polish ported onto `c2a4b1f`; supersedes #274. Two parity tests red until #276 |
| 2026-12-27 | `agy` `8831` + Claude `6e52`/`cfa0` | draft **#273** `f472f9f` | Soft breath plume, virtual pad isolation. One parity test red until #276 |
| 2026-12-26 | Claude `28550`, `agy` `8831` | draft **#273** `1abc579` `eb62894` | Deep-curve crossovers; blade-driven push shavings |
| 2026-12-26 | Claude `a7eb` | draft **#272** `ccce590..f5bb683` | Forward stroking, `scripts/stride.gd` |
| 2026-12-26 | Codex | draft #274 `8c57ede` | Superseded by #275 |
| 2026-12-25 | Claude `79022d2e` | **#271** `c2a4b1f` (merged) | Hair on the podium. Last merge to `main` |
| earlier | | | `docs/handoff-before-alpha-playtest-2026-12-27.md` and older archives |

## In flight
- **Alpha playtest** on `feat/alpha-playtest` (pushed, draft #276). Left: green checks, the owner's playtest, a Windows run.
  Verify: One-shot check.
- **EDGEWORK on Discord**: plan only, `docs/discord-activity-plan.md`. Route A is a download link for the 3D game; route B
  is the browser game as an Activity. Its hosting already exists: GitHub Pages publishes `main`, so Glacier crossing shows
  there only after a merge.
- **`phase17-assurance`, the outer checkout**: 715 commits behind `main`, 21 changed files, the owner's saves and replays
  untracked. All worth keeping is on #276, except three notes left there: the agent brief, the mobile checklist and an
  older hand-off. **Read only; never tidy it.**
- **Pairs lifts** (not started) and **jumping body** (5 of 4,024 frames snap): carried over.

## Decisions (why)
- 2026-12-27 **One integration branch for playtesting** (owner asked for everything in one build). Rejected: working on
  `phase17-assurance`, because most of it was already on `main` in newer forms.
- 2026-12-27 **A pause holds the stroke**: `skater.gd` skips `stride.follow` once no frame has come for 0.05 s. Its clock is
  the solver's, so a push kept growing without it. Rejected: slowing the push by the clock, which changes live play.
- 2026-12-27 **Unreal's parity tests record where Godot is ahead** (breath plume, blade shadow). Rejected: porting the
  numbers unseen, because no one could look at the result.
- 2026-12-27 **Realism shaders came over without `contact`**: this branch's per-blade shadow is newer.
- 2026-12-26 **Sim physics is the only source for constants**; reference clips are look-only. **Openly licensed video motion
  only** in this public repo.

## Dead ends (don't retry without new information)
- **Smoke test with a short limit:** it skates a whole 75 s routine. Use `--headless -- --smoke-test` and allow 280 s.
- **`pad-acceptance` beside a running game:** its virtual pad presses that game's buttons too. Run it alone.
- **`--script` with a packaged build:** ignored. Use the game's own `--capture` options.
- **Trusting this computer for GitHub's result:** Godot is installed here, so different tests run. Use a clean clone with
  `GODOT_BIN=/nonexistent` and Godot, `glslc` and `wine` off the `PATH`: each one changes how many tests are skipped.
- **`polish_bench.gd` without `-- --no-relaunch`**, or timing inside `gamescope` or while saving PNGs: wrong numbers.
- **Boot-collar seam by shader:** it is split across two materials (`build_athlete.py`, `skater.gd`).

## Open questions (settle first)
1. **Discord:** the server's member count, and route A, B or both.
2. (Settled: all merged on 27 December.)
3. **How hard is Glacier crossing?** Only a test bot has finished it. A gate missed wide has to be skated back to.
4. **Does "BOARDS AHEAD!" nag in tight curves?** It looks 1.1 s ahead in a straight line. A playtest settles it.
5. **Boot-collar seam:** match the tints, or rebuild the model? **Push shavings:** still evenly spaced dots?

## State (verified 15:57–17:00 PST)
- `feat/alpha-playtest`: 0 behind `origin/main` (`c2a4b1f`), pushed, clean. No protected physics or track file is touched.
- **Here, with Godot:** bridge 188 pass, strokes and routines 26, controller acceptance pass, Unreal parity 47 pass and
  3 skipped. Linux package: smoke test exit 0 from a fresh unpack.
- **Clean clone, as GitHub runs it:** Ice Lab 1599 pass and 1 todo, bridge 173 pass and 42 skipped, libm guard, fidelity
  report and both Python lanes pass.
- Fidelity gate: 17 pass, 0 fail, 25 unsourced; **not met**, as before. First launch: about 10 s here.

## Project health
- **Not checked:** types (`tsc` isn't installed here), the Windows package, any phone.
- **Fragile:** `bridge/host.mjs:96` exits as its input closes, which can cut off a reply still being sent. Harmless in play.
- **Fragile:** each browser mode button in `tools/ice-lab/game/main.ts` resets eight flags by hand; one forgotten flag was
  today's carried-over-course bug. One `mode` value would end that kind of bug.
- Ignore the older package folder `…-2a00cb3-000136`: it has the paused-leg and menu bugs.

## Next steps, in order
1. Land `fix/main-after-merges`. Then have GitHub's checks open the game in Godot, so a broken script or shader fails them.
2. Owner playtests; fix what they report on a new branch from `main`. Rebuild: `node games/ice-run-godot/tools/playtest.mjs`.
3. Discord, by `docs/discord-activity-plan.md`. Either route: run the Windows package first, or get a tester to.
4. (Done: the merge order was settled by the merges.)
5. Port the breath plume and per-blade shadow to Unreal, with someone looking at the result.
6. Backlog: push shavings, boot collar, one `mode` value in `main.ts`, pairs lifts, jumping body.

## One-shot check
    gh pr checks 276 --repo 9x25dillon/KoLd__FEEt.ice_skating_
    git -C .claude/worktrees/playtest-build status -sb
    bash ~/.claude/skills/hanoffed/scripts/scan.sh --root .
    cd .claude/worktrees/playtest-build && GODOT_BIN=godot4 node --test games/ice-run-godot/tests/stride.test.mjs

## Rules that still apply
- Delete nothing (`rm -r`, `reset --hard`, force push); never overwrite an unarchived `Hand_off.md`.
- Draft PRs only; never merge, never apply `owner-lock`, without the owner's word for that PR.
- Public repo: the noreply commit address; no secrets, personal paths or reference footage.
- Run the game for tests with a throwaway `XDG_DATA_HOME`, so the owner's save is untouched.
- Porter check-in and claim before editing; one session writes the hand-off.

## Vocabulary so far
… distance fade · device isolation · **integration branch · buffer (27 Dec)**. Ledger: `~/.claude/skills/hanoffed/vocabulary.md`.

## Opening prompt for next session (edit the brackets)
> Read `Hand_off.md` in `.claude/worktrees/playtest-build` and run its one-shot check. Then [fix what I found playtesting:
> … | start Discord route A / B, my server has N members]. Work on `feat/alpha-playtest`; draft PRs only. Done means
> [what I should be able to do]. When we wrap up: /hanoffed.

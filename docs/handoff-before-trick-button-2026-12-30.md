# Hand-off — EDGEWORK (`KoLd__FEEt.ice_skating_`)

## Resume here

**Newest close:** 28 December 2026 · Claude Code, Opus 5.6 (orchestrating; Porter `claude-code-2923`)

**Where things stand:** `main` is `a2fe80e` and the Godot game on it starts. Merged today, each on the owner's word:
**#281** (86 new trick clips, nine new styles), **#279** (GitHub opens the Godot game) and **#280** (one activity value in the
browser game). No code PR is open.

**The owner's call today:** keep adding features. A freeze on one finished slice was offered and declined; don't re-offer it.

**Decision needed:** what to add next? See the open questions and backlog below.

**Start with:**

1. `gh pr list --state open`
2. Play the new tricks: `games/ice-run-godot/exports/playtest/2026.12.28-448cf61-145434/EDGEWORK-playtest-linux/EDGEWORK.x86_64`
   in the worktree `ew-more-tricks-styles`. New moves are in the figure book, new styles with the other skating styles.
3. See whether Codex has checked in and started the push shavings (below).

## Progress track (newest first)

| Date (PST)       | Session                      | Shipped (hash / PR)                      | State after                                                                              |
| ---------------- | ---------------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------- |
| 2026-12-28       | `agy` `4c9b` + Claude `2923` | **#281** `448cf61` (merged as `4d3121f`) | 668 clips, 27 styles; low poses and the cartwheel corrected after drawing every new pose |
| 2026-12-28       | Claude `2923`                | **#280** `9e4bcd9` (merged as `a2fe80e`) | Ten mode flags in the browser game's `main.ts` are one `activity` value                  |
| 2026-12-28       | Claude `2923`                | **#279** `7c011ab` (merged as `f32c3f7`) | A GitHub check that opens the Godot game and fails on any script or shader error         |
| 2026-12-27 17:16 | owner                        | #272 to #278 merged                      | `main` starts again                                                                      |
| earlier          |                              |                                          | `docs/handoff-before-tricks-and-styles-2026-12-28.md` and older archives                 |

## In flight

- **Push shavings, Codex** (not started when this was written). Brief: Porter #3593 task 1, changes in #3613. Branch
  `fix/push-shavings`, worktree `ew-codex` under `~/Work(EdgeWork)`. Only the blade spray emitters in `skater.gd`.
- **agy** has checked out and holds nothing. Next for it: the Windows package under Wine (#3593 task 2).
- **EDGEWORK on Discord:** plan only, `docs/discord-activity-plan.md`.
- **`phase17-assurance`, the outer checkout:** the owner's saves live there. **Read only; never tidy it.**

## Decisions (why)

- **The shavings moved from agy to Codex:** the owner had asked agy for tricks directly, and it finished them.
- **#279 is its own workflow,** so a slow or failed Godot download never hides the other checks.
- **#280 keeps every behaviour,** including that a drill is skated once and that Start after a replay returns to a course.

## Dead ends (don't retry without new information)

- **Loading a shader to test it:** `load()` does not compile it. Ask for its uniforms (`get_shader_uniform_list()`).
- **Codex silent, or "Global policy changed":** `codex-harness` blocks every message once `~/.codex/hooks.json` or its own
  settings change. The owner reviews, then runs `codex-harness init --global`.
- **Starting Codex in `~/Work(EdgeWork)` itself:** the harness scans every worktree first (over 60 s). Start it in `ew-codex`.
- **Two test suites at once:** the bridge's career test has a 15 s limit and timed out. Alone it takes 5 s.
- **"The landing leg stays up" in jump clips:** not a bug. Jump clips leave the skating leg to the simulation.
- **Comparing two browser builds before the page has finished loading:** false differences. Wait for its files first.

## Open questions (settle first)

1. **Discord:** the server's member count, and route A, B or both.
2. **How hard is Glacier crossing,** and does "BOARDS AHEAD!" nag? Only a playtest settles these.
3. **Do the new moves look right in motion?** Only still poses were checked.
4. **Boot-collar seam:** match the tints, or rebuild the model?

## State (verified 28 December)

- **#279, #280 and #281:** all GitHub checks green before merging. The three together: Ice Lab 1600 pass and 1 todo.
- **#281 in a clean clone without Godot:** Ice Lab 1600 pass and 1 todo; bridge 173 pass and 42 skipped; Unreal 41 pass and
  9 skipped. The Godot game opens with no script or shader errors.
- **Linux playtest build of #281:** its smoke test skated a whole routine and exited 0.
- **#280:** 198 mode changes gave the same picture, text, poster and recorded run in the old and new builds.
- Fidelity gate: 17 pass, 0 fail, 25 unsourced; **not met**, as before.

## Project health

- **Not checked:** the Windows package, any phone, a gamepad on #280.
- **Types:** `tsc` finds two old errors in `tools/ice-lab/game/soundscape.ts`. `game/main.ts` has none.
- **README counts drift:** its clip count was 418 when `main` had 582. No test guards that sentence.

## Next steps, in order

1. The owner plays the new tricks; fix what they report on a new branch from `main`.
2. Review Codex's shavings when they arrive.
3. Windows package under Wine, then with a real tester.
4. Discord, once the route is chosen.
5. Backlog: breath plume and per-blade shadow in Unreal, boot collar, pairs lifts, jumping body.

## One-shot check

    gh pr list --repo 9x25dillon/KoLd__FEEt.ice_skating_ --state open
    gh run list --repo 9x25dillon/KoLd__FEEt.ice_skating_ --branch main --limit 4
    node games/ice-run-godot/tools/prepare.mjs --engine-only && node games/ice-run-godot/tools/starts_check.mjs

## Rules that still apply

- Delete nothing (`rm -r`, `reset --hard`, force push); never overwrite an unarchived `Hand_off.md`.
- Draft PRs only; never merge, never apply `owner-lock`, without the owner's word for that PR.
- Public repo: the noreply commit address; no secrets, personal paths or reference footage.
- Run the game for tests with a throwaway `XDG_DATA_HOME`, so the owner's save is untouched.
- Porter check-in and claim before editing; one session writes the hand-off.

## Opening prompt for next session (edit the brackets)

> Read `Hand_off.md` and run its one-shot check. [Fix what I found playtesting: … | review
> Codex's shavings | add …]. Draft PRs only. When we wrap up: /hanoffed.

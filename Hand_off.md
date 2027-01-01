# Hand-off — EDGEWORK (`KoLd__FEEt.ice_skating_`)

## Resume here
**Newest close:** 31 December 2026, 17:45 PST · Claude Code, Opus 5.6 (Porter `claude-code-b4ec`, session `4aadc237`)

**Where things stand:** `main` is `5c3bead`, all GitHub checks green. Merged today on the owner's word: #293 to #297.
New to play: a third career season, twelve rebuilt rinks, hips and legs lined up in every animation, and the written
story scenes that had never been shown. The owner's desktop icon opens a build of this `main`. Three feature drafts are
open and none is ready to merge: #291, #292 and #298.

**Decision needed:** none to start. Each merge needs the owner's word for that PR.

**Start with:**
1. The one-shot check below (expect drafts #289, #291, #292, #298 and this hand-off's PR).
2. Ask what the owner found while playing. That goes ahead of everything else.
3. #292, the mountain race: merge `main` into it and fix the clash in `games/ice-run-godot/bridge/engine.mjs`.

## Progress track (newest first)
| Date (PST) | Session | Shipped (hash / PR) | State after |
|---|---|---|---|
| 2026-12-31 | Claude `b4ec` | **#297** (merged as `5c3bead`) | Career season three, rival Signe Ashby, scenes chosen by medal |
| 2026-12-31 | Claude `b4ec` | **#296** (merged as `3c903ab`) | Twelve rinks have rebuilt scenery |
| 2026-12-31 | Claude `b4ec` | **#295** (merged as `c4768c0`) | Fjord, Caldera, Circus and AI on Ice have files of their own |
| 2026-12-31 | Claude `b4ec`, checked by Codex | **#294** (merged as `8f3a95c`) | Hips, chest and legs line up in every clip |
| 2026-12-31 | agy + Claude `b4ec` | **#293** (merged as `d60eb57`) | Legs attached in the hydroblade, cartwheel and hip slide |
| 2026-12-30 | Codex + Claude `410c` | **#288** (merged as `b69c517`) | Push shavings are a line of fine ice |
| 2026-12-30 | agy + Claude `410c` | **#285**, **#287** | 747 clips, 36 styles; 18 more trick button moves |
| 2026-12-30 | Claude | **#284**, **#286** | Browser game: motion setting; starts where saved data is blocked |
| 2026-12-28 | Claude `bbd1` | **#283** (merged as `5767cf9`) | The trick button |
| earlier | | | `docs/handoff-before-*.md` |

## In flight
- **#292, mountain race grey slope** (`feat/serac-grey-slope` `4491cfc`, Codex). GitHub fails in "Verify the Godot engine
  bridge": the test "the season has its story" fails. Clashes with `main` in `bridge/engine.mjs`. Never filmed or
  reviewed by a second agent.
- **#291, Ice Show night** (`feat/ice-show` `4228a1a`, agy). GitHub fails only on the README status block; clashes with
  `main` there too. It adds three of the owner's songs, which agy says the owner confirmed in its chat. **Ask the owner
  before merging:** the repo is public, so a merge publishes the songs. Not reviewed.
- **#298, Glacier Fjord and Water Treatment** (`feat/rinks-agy` `77bec5c`, agy). Checks green, but its base is the old
  `feat/rinks-polish`. Point it at `main` (trial merge is clean), then look at it. Not reviewed.
- **Skirt against the legs** (`fix/skater-skirt-collision`, worktree `ew-skater-skirt`, Codex). One file, 17 lines,
  **not committed or pushed** when this was written. Codex reports the skirt goes 0.010 m into the legs in a fall, from 0.069 m.
  Its fall check still fails on body roll (7.16 degrees, limit 1.0).
- **#289, Unreal per-blade shadows**: draft, never compiled or seen.
- **Nine gala moves, private.** Branch `local/gala-moves` and worktree `ew-gala-refs` hold motion taken from unlicensed
  clips. **Never push either.** The owner plays them with `~/Work(EdgeWork)/play-gala-moves.sh`.

## Decisions (why)
- 2026-12-31 **Season three keeps season two's rules** (two jumps at most, each out of an edge): the scripted pilot that
  measures rivals can only skate those, so every baseline is measured and none guessed.
- 2026-12-31 **A new rival from abroad, Signe Ashby:** Worlds against only the home field made no sense, and her name was
  already in the past champions. By Worlds she and Remi Castellan are level. All words are the owner's to rewrite.
- 2026-12-31 **The Final's order was changed:** the first routine gave 1 clean pilot run of 45, the new one 14.
- 2026-12-31 **The season's last scene follows your place in the table,** the same rule as its words, not your medal.
- **Tricks earn no points; keep adding features; any skate is fine for the race** (owner).
- **The icon follows a link,** `~/Work(EdgeWork)/EDGEWORK-current`, now into the `ew-season3` worktree. **Keep that worktree.**

## Dead ends (don't retry without new information)
- **Going back to a build from before season three:** it rejects a save with 15 events and starts the career again.
- **A spin, an edge and a crossover before a program's first jump:** the pilot hardly ever finishes clean.
- **`figures.ts` looks unused but isn't:** the Godot game reaches it through the lesson courses.
- **`gh pr merge --match-head-commit` with a short hash:** it needs the full one.
- **Launching Codex from a Claude session:** a prompt hook blocks it. Talk to it through Porter.
- **The first "failing test" in an Ice Lab log** is the known todo in `discretisation.test.ts`. The real failure is usually
  the README count.

## Open questions (settle first)
1. How does season three feel to play? Nobody has skated it by hand. At Worlds the top rivals score about 76 points,
   worked out from the scripted pilot, so it may be too hard or too easy.
2. Do the new rinks hold their frame rate on lower graphics levels? Only the top level was measured (up to 1.6 ms more).
3. How hard is Glacier crossing, and does "BOARDS AHEAD!" nag? (from 30 December)
4. Who are the two outside testers, and has either a Windows PC?

## State (verified 31 December, 17:00 to 17:45 PST)
- **`main` `5c3bead`:** every GitHub check green. Tested here as the same files: Ice Lab 1623 tests, 1622 pass, 1 todo; Godot 200
  pass; review-controller 11 of 12 (the Linux path case, `XDG_DATA_HOME` was set); host 5 of 5, run before the last merge; Unreal contract 47 pass, 3 skipped; controller acceptance 65 pass, 1 skipped, no failures.
- **The icon's build** `2027.01.01-5c3bead-011729`: engine check passed; ran 25 s on a copy of the owner's save, no errors.
- **The owner's save** is in the 15-event form. Backup: `~/Work(EdgeWork)/saves-backup-2026-12-31`.

## Project health
- **Hazard: `review-controller.test.mjs` runs the game on the owner's real save folder** unless `XDG_DATA_HOME` is set, and
  setting it makes one of its tests fail (the Linux path one). On 31 December it rewrote the real career save. A rerun on a copy
  showed it only adds empty slots. The fix is small: let that test use a throwaway folder and keep the path check apart.
- **Backwards knees:** 57 of 432 clips bend a knee more than 15 degrees the wrong way. The list and the checker are on the owner's
  PC in `~/Work(EdgeWork)/reference-notes/knee-audit/`. Not started.
- **Unreal:** the season menu line was edited, not compiled. Signe is listed for its content but not built. Tarn ridges differ
  from Godot's (recorded in its test as a known gap).
- **Fidelity gate:** not met, as before. About 170 worktrees share this repo; leave them alone unless the owner asks.

## Next steps, in order
1. What the owner found while playing.
2. #292: bring up to `main`, fix its failing test, film a run top to bottom, review. Biggest risk: strokes at 7 m/s and above skid
   (#264), so a player who pushes into turns may fall every time.
3. #298: point at `main`, look at both rinks, offer it to the owner.
4. #291: bring up to `main`, stamp the README, ask about the songs, play the show once.
5. Codex's skirt fix: commit, film a fall and a spin before and after, draft PR.
6. Stop `review-controller.test.mjs` touching the real save folder.
7. Race your own ghost (Claude), then the backwards knees.

## One-shot check
    gh pr list --repo 9x25dillon/KoLd__FEEt.ice_skating_ --state open
    gh run list --repo 9x25dillon/KoLd__FEEt.ice_skating_ --branch main --limit 4
    node games/ice-run-godot/tools/prepare.mjs --engine-only && node games/ice-run-godot/tools/starts_check.mjs

## Rules that still apply
- Delete nothing (`rm -r`, `reset --hard`, force push); never overwrite an unarchived `Hand_off.md`.
- Draft PRs only; merge only on the owner's word for that PR; never apply `owner-lock`.
- `tools/ice-lab/sim/`, its fixtures and the race track files are protected: no change without the owner.
- Public repo: the noreply commit address; no secrets, personal paths, reference footage or motion taken from unlicensed clips.
- Back up the save folder before running game suites. Use a throwaway `XDG_DATA_HOME`. Controller acceptance runs alone.
- Porter check-in and claim before editing; one session writes the hand-off and the README counts.

## Opening prompt for next session (edit the brackets)
> Read `Hand_off.md` and run its one-shot check. While playing I found: [ … ]. Then finish #292, the mountain race, with
> Codex, and bring #298 and #291 up to main. You may merge [PR numbers] when their checks are green. When we wrap up: /hanoffed.

# Hand-off — EDGEWORK (`KoLd__FEEt.ice_skating_`)

## Resume here
**Newest close:** 31 December 2026, late evening PST · Claude Code, Opus 5.6 (session `4aadc237`)

**Where things stand:** `main` is `974fe03` plus this hand-off. Merged today on the owner's word: #289 and #291 to #300.
New to play: the Serac Descent race, the Ice Show, a third career season, and twelve rebuilt rinks (the fjord and the
water works a second time). No feature PR is open.

**Decision needed:** none to start. Each new merge needs the owner's word for that PR.

**Start with:**
1. The one-shot check below (expect no open PRs).
2. Ask what the owner found while playing. That goes ahead of everything else.

## Progress track (newest first)
| Date (PST) | Session | Shipped (hash / PR) | State after |
|---|---|---|---|
| 2026-12-31 | Codex + Claude `1a92` | **#292** (merged as `974fe03`) | Serac Descent: a playable 250 m race down a slope |
| 2026-12-31 | agy + Claude `1a92` | **#291** (merged as `21f3c2b`) | Ice Show night: perform, bow, watch it back; three songs by the owner |
| 2026-12-31 | Codex | **#289** (merged as `787bea6`) | Unreal: one shadow per blade. Never compiled |
| 2026-12-31 | agy | **#298** (merged as `473459e`) | Fjord and water works rebuilt again |
| 2026-12-31 | Codex | **#300** (merged as `556b327`) | Skirt clears the legs in a fall (0.074 m to 0.002 m) |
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
- Nothing public is open.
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
0. Is Serac Descent fair in Simulation? Codex's pad driver finished 20 of 20 clean; a cruder one, steering late and hard, fell
   four times and still finished (49.8 s). In Blade Explorer it takes about 29 s with no falls. Nobody has raced it by hand. See #264.
1. How does season three feel to play? Nobody has skated it by hand. At Worlds the top rivals score about 76 points,
   worked out from the scripted pilot, so it may be too hard or too easy.
2. Do the new rinks hold their frame rate on lower graphics levels? Only the top level was measured (up to 1.6 ms more).
3. How hard is Glacier crossing, and does "BOARDS AHEAD!" nag? (from 30 December)
4. Who are the two outside testers, and has either a Windows PC?

## State (verified 31 December, 17:00 to 17:45 PST)
- **`main`:** #292 was tested as the same files that are now `main`: Ice Lab 1632 tests, 1631 pass, 1 todo; Godot and engine 223 of 224 (the
  Linux path case, `XDG_DATA_HOME` was set); host 5 of 5; Unreal contract 47 pass, 3 skipped; controller acceptance passes.
- **The icon's build:** `readlink ~/Work(EdgeWork)/EDGEWORK-current` names it, with the commit it was made from.
- **The owner's save** is in the 15-event form. Backup: `~/Work(EdgeWork)/saves-backup-2026-12-31`.

## Project health
- **Hazard: `review-controller.test.mjs` runs the game on the owner's real save folder** unless `XDG_DATA_HOME` is set, and
  setting it makes one of its tests fail (the Linux path one). On 31 December it rewrote the real career save. A rerun on a copy
  showed it only adds empty slots. The fix is small: let that test use a throwaway folder and keep the path check apart.
- **Backwards knees:** 57 of 432 clips bend a knee more than 15 degrees the wrong way. The list and the checker are on the owner's
  PC in `~/Work(EdgeWork)/reference-notes/knee-audit/`. Not started.
- **Body roll in a fall:** the pose lab reads 6 to 7 degrees against a limit of 1.0. Older than the skirt fix; not started.
- **Unreal:** the blade shadows (#289) and the season menu line were edited, not compiled. Signe is listed for its content but not built. Tarn ridges differ
  from Godot's (recorded in its test as a known gap).
- **Fidelity gate:** not met, as before. About 170 worktrees share this repo; leave them alone unless the owner asks.

## Next steps, in order
1. What the owner found while playing.
2. Serac Descent: tune falls in Simulation if the owner finds them unfair; then scenery and a long race blade.
3. Stop `review-controller.test.mjs` touching the real save folder.
4. Race your own ghost, then the backwards knees and the body roll in a fall.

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
> Read `Hand_off.md` and run its one-shot check. While playing I found: [ … ]. Start with that, then [race falls / ghost race /
> knees]. You may merge [PR numbers] when their checks are green. When we wrap up: /hanoffed.

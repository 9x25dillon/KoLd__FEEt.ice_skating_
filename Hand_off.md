# Hand-off — EDGEWORK (`KoLd__FEEt.ice_skating_`)

## Resume here
**Newest close:** 1 January 2027, about 00:50 PST · Claude Code, Opus 5.6 (session `4aadc237`)

**Where things stand:** `main` is `dd41ee0`. The fix for the owner's two playtest surveys is **draft PR #307** (`feat/freer-skating`),
not merged, and **not in the game the desktop icon opens**. The cause was one fault: on Easy her body slowly turned
sideways to her travel, up to 55 degrees, and then she fell. This hand-off is on the same branch.

**Decision needed:** may #307 be merged, and the desktop game rebuilt from it?

**Start with:**
1. `gh pr checks 307`: GitHub's checks had not been looked at when this session closed.
2. Run `tests/pad-acceptance.test.mjs` alone (about 130 s). It passed on `dd3d04c`, not since the arms change `1228e02`.
3. With the owner's word: merge, rebuild, move the icon, and have them play. Ask about the five things in step 1 of the schedule.

## Schedule
Times are Claude's working time, guessed from this session, not promises. Each block ends in something to play or a draft PR.

| # | Block | Do | Done when | About |
|---|---|---|---|---|
| 1 | **Get the fix to the owner** | The three steps above. Then ask: speed, turning, spins (hold Y), toe loop (click the right stick), arms | They have played it and said what is still wrong | 30 min, then their play |
| 2 | **Skirt** (survey: "rendered more accurately") | Film close up on the hidden display; ask which part looks wrong (stiff disc, jagged hem, or how it lifts in a curve); then `swing_skirt` in `skater.gd`. Side views show it tilting as one rigid cone | Side-by-side stills the owner prefers; legs never come through | 1 to 2 h |
| 3 | **Backward crossovers** (survey: "crossover reverse entry") | Try it on Easy with B then held A; measure as in `free.mjs`; coach it in `beginner.ts` and add it to the on-screen list | A beginner's thumb gets from forward to backward crossovers, 9 times of 10 on unseen starts | 1 to 2 h |
| 4 | **A ghost to follow** (survey) | A see-through skater doing the move just ahead. **Authored or openly licensed motion only** in this repo; `game/ghost.ts` has scripted lessons to build on | Toe loop, spin and turn each have one | 2 to 3 h |
| 5 | **Jumps going forward** | The coach now says "turn backward first". If hops still dominate the next recording, have the coach do the turn, as the toe loop does | Under a third of takeoffs are hops | 1 h |
| 6 | **Full Repertoire without Easy** | It still drifts. The clean fix is one line of the solver (a lifted blade follows the body, as with slip on) and needs the owner's word and new fixtures | Owner has decided | 1 h |
| 7 | **Unreal wave 1** | Antigravity's `61ddcea` in `ew-unreal-wave1`, local only. Push and open a draft on the owner's word; then wave 2 | Draft PR open | agy |
| 8 | **Older list** | Backwards knees (57 of 432 clips), body roll in a fall, Serac falls by hand, a Windows tester | | later |

## Progress track (newest first)
| Date (PST) | Session | Shipped (hash / PR) | State after |
|---|---|---|---|
| 2027-01-01 | Claude `4aad` | **draft #307** (`dd3d04c`, `1228e02`, `2758739`) | Falls 3.8 to 0.6 a minute, average speed 1.9 to 4.2 m/s, one-click toe loop, arms, on-screen help |
| 2026-12-31 | agy | local `61ddcea`, **not pushed** | Unreal matches #294, #300, #302, #304; UE 5.8.4 builds here |
| 2026-12-31 | agy + Claude `4aad` | **#303** (`dd41ee0`) | Redrawn falls and getting up |
| 2026-12-31 | Claude `4aad` | **#306** (`2819dbe`) | Ice Show styles, front-on bow; tests no longer touch the real save |
| 2026-12-31 | Claude `4aad` + agy | **#305** (`b395cf3`) | Race your own ghost |
| 2026-12-31 | Claude | **#301**, **#302**, **#304** | Steering follows the screen; falls and getting up play |
| 2026-12-31 | Codex, agy, Claude | **#289**, **#291** to **#300** | Serac race, Ice Show, season three, twelve rinks, skirt in falls |
| earlier | | | `docs/handoff-before-*.md` |

## In flight
- **#307** `feat/freer-skating` (pushed), worktree `ew-tests`.
- **`feat/unreal-wave1-parity`** (local only), agy's. See `Hand_off-antigravity-2026-12-31.md` beside the worktrees.
- **Private, never push:** `local/gala-moves`, and `ew-gala-refs`.

## Decisions (why)
- 2027-01-01 **Her body is squared up in `game/rink.ts`, not the solver:** the solver is protected, and every replay and ghost
  already goes through that function.
- 2027-01-01 **New Easy clips are told from old ones by their spin speed (`squaresUp`):** replays refuse an unknown setting.
  **Changing `EASY_MOVES` breaks this;** keep the old values recognised if it is ever retuned.
- 2027-01-01 **The deeper pushes, lean and toe loop are for Full Repertoire with the landing coach only:** everywhere else they broke
  the leg animation and other modes' tests.
- 2027-01-01 **Dance styles and arm phrases wait for a glide in free, timed and glacier skating;** programs keep them throughout.
- **Tricks earn no points; keep adding features; any skate is fine for the race; no reference footage on GitHub** (owner).
- **The icon follows `EDGEWORK-current`,** now into `ew-getting-up`. Keep that worktree and `ew-season3`.

## Dead ends (don't retry without new information)
- **More lean to turn quicker:** 0.08 + 0.08 v turns a fifth quicker and falls about six times as often, even with her body squared up.
- **Only keeping both feet down:** cures the drift from pushes, not from the boards or a fall.
- **Filming in a normal window while the owner is at the PC:** they picked up the pad and played in it. Use `hid.sh`.
- **Blaming tired legs, the beat, or "A pushes once":** all three were told to the owner and are wrong.

## Open questions (settle these first)
- Does it feel freer to a person? Every number above is a scripted thumb's.
- Easy is now much easier in every mode, career events included. Is that too easy?
- The Serac race has no boards step, so her body is not squared up there on Easy. Does it drift?
- The on-screen list names pad buttons even for a keyboard player.

## State
- On `1228e02`: Ice Lab 1653 pass, 1 todo. On it but for the hop test, since fixed and passing: Godot 254 pass, host 5 pass.
- Libm debt 22, unchanged. Not run since the arms change: controller acceptance. Not looked at: GitHub's checks.
- The measuring and filming scripts are on the owner's PC in `reference-notes/playtest-lab`.

## Rules that still apply
- Delete nothing (`rm -r`, `reset --hard`, force push); never overwrite an unarchived `Hand_off.md`.
- Draft PRs only; merge only on the owner's word for that PR; never apply `owner-lock`.
- `tools/ice-lab/sim/`, its fixtures and the race track files are protected: no change without the owner.
- Public repo: the noreply commit address; no secrets, personal paths, reference footage or motion taken from unlicensed clips.
- Throwaway `XDG_DATA_HOME` for every game run. One game at a time on the 8 GB card. Controller acceptance runs alone.
- Porter check-in and claim before editing; one session writes the hand-off and the README counts.

## Opening prompt for next session (edit the brackets)
> Read `Hand_off.md`. [Merge #307 when its checks are green and rebuild the desktop game.] I played it and found: [ … ].
> Then go on with the schedule from block [2]. When we wrap up: /hanoffed.

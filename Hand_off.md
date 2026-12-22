# Hand-off — EDGEWORK (`KoLd__FEEt.ice_skating_`)

## Resume here
**Newest close:** 18 December 2026, ~20:15 PST · Claude Code (Opus 5.5) · session `2c7217de`

**Where things stand:**
- Easy mode is in all three clients, and every Easy run is tagged on its records (#247 Godot, #248 Unreal, #249 browser).
- The owner compiled Unreal from main `541119b` in their own terminal and saw "· EASY" on the HUD.
- The floating rink's tilt is now visible but capped by a measured uphill limit (#250).
- The `twistConserveMode` JPSE search is done (#251, **open**; this hand-off rides on it). With the mode on, a clean double loop exists at 6.4–6.6 m/s, and every career style keeps one. **The mode is still 0 everywhere.**
- Owner questions 0–4 from the 17 Dec hand-off are all answered (Decisions). Only 5, fidelity clips, is open.

**Corrections to the 17 Dec hand-off:**
- The Unreal Easy C++ compiles and runs.
- Godot and the browser do have the Easy toggle now.
- Codex's re-tune note was *not* the `twistConserveMode` search.
- The canonical double fails with the mode on because the **feet pivot**, not because the twist spins up 6.5×.

**Decision needed:** turn `twistConserveMode` on (moving ~52 tests to the 6.5 m/s entrance), or playtest that entrance first?

**Start with:**
1. `gh pr view 251 --repo 9x25dillon/KoLd__FEEt.ice_skating_`: if it's still open, the owner merges it (`! gh pr merge 251 --merge`).
2. Read `docs/jpse/twistconserve-search-2026-12-18.md`: the numbers behind the decision above.
3. With the owner's pick: either a branch that turns the mode on in Sim/Exp/DigGate and re-pins the failing tests to `TWIST_CONSERVE_KNOBS`, or a pad-feel check of 6.5 m/s in Experimental.

## Progress track (newest first)
| Date (PST) | Session | Shipped (hash / PR) | State after |
|---|---|---|---|
| 2026-12-18 17:40–18:15 | Claude Opus 5.5 `2c7217de` | #251 `84782f4` (open) | `twistConserveMode` JPSE re-search: new `twist-conserve` grid + `--twist-conserve` flag, pinned double, doc. Mode still 0. Ice Lab 1454/0 (1 todo), Godot 175/175, CI 6/6. |
| 2026-12-18 17:00–17:40 | Claude Opus 5.5 `2c7217de` | #250 `d1618b8` (merge `f80658d`) | Floating tilt 1.5° → 3.5° (2.3–4.7° with nod), under `FLOATING_UPHILL_STALL` 7.5° (Simulation stalls). Unreal 41/41 incl. live smokes. |
| 2026-12-18 12:50–16:55 | Claude Opus 5.5 `2c7217de` | #247 (merge `f02e513`), #248, #249 (merge `541119b`) | Easy toggle in Godot and the browser; Easy tags (HUD, results, outings, career bests, drill bests, boards, floating best) in all three clients. Owner built Unreal: Easy on the HUD. |
| 2026-12-17 21:05–21:22 | Claude Opus 5.5 `94ebe40c` | #245 (merge `61ef1e0`) | Easy mode in the bridge and Unreal menus |
| 2026-12-17 13:00–16:10 | Claude Opus 5.5 `3ffcf763` | #237–#243 | Godot tiers + carving drill, browser results card, `twistConserveMode` (off), Unreal tiers/drill/floating rink |
| 2026-12-17 10:31–10:39 | another Claude; Antigravity | #236, #235 | Godot floating rink; venues incl. AI on Ice |
| 2026-12-16 20:31–22:01 | several | #220–#234 | tracks.json race, kill-gate lane, comp tiers in career, router tiers, story that remembers, browser floating rink |
| 2026-12-14 → 15 | several | #213–#218 | integration PR; unreal-choreo |

Older rows: `docs/handoff-before-twist-conserve-2026-12-18.md` (the 17 Dec hand-off, whole) and the archives before it.

## In flight
- **#251** on `feat/twist-conserve-jpse` (pushed, CI green): the search, its tool, `test/twistconserve-jpse.test.ts`, the doc, and this hand-off. Left: the owner's merge. Verify: `cd tools/ice-lab && node jpse/search-cli.ts --grid twist-conserve --twist-conserve` (~36 s; expect 27 accepted, 10/10 identical).
- **Codex's re-tune note** is still uncommitted in `~/Work(EdgeWork)/ew-carvefeel-drill` (`docs/jpse/retune-2026-12-17.md`, plus edits to `index.html`, `main.ts` and `scene.ts`). It is a post-weight-transfer re-search with the mode off; #251 reproduces its numbers (first grid 1/225, 1.907 rev). Landing it as docs-only is still an option. Diff it against main first.

## Decisions (why things are the way they are)
- 2026-12-18 **Owner answers to the 17 Dec questions:**
  - Q0: Easy runs are tagged on every record, and Easy stays allowed in career.
  - Q1: the tilt is visible, but never so steep that uphill is impossible.
  - Q2: AI on Ice stays, with everything built for it.
  - Q3: the champion names are fine.
  - Q4: run the `twistConserveMode` search.
- 2026-12-18 **Easy tags are latched at run start** (`runEasy`). They mark the frame, the result, outings, career bests (`bestEasy`, `armBestEasy`), arcade board entries and the floating best. A replay is never tagged. A better normal run clears a best's Easy tag; an Easy best is still a best. Rejected: keeping Easy off records, because the owner chose tags.
- 2026-12-18 **Godot's Home Easy row sits after the mode buttons**, because pad acceptance pins first focus to Career.
- 2026-12-18 **Floating tilt cap = measured uphill stall, Simulation binding.** A scripted A-tap pusher from 0.5 m/s climbs 20 m up to 7° (33.7 s) and stalls at 7.5°. Explorer, Repertoire and the default scheme climb far steeper. The tilt is 3.5° with a 4.7° peak, under ⅔ of the stall, and the tests pin both. The tilt stays honest: the clients draw the sim angle. Rejected: a downhill arrow or an exaggerated visual.
- 2026-12-18 **The `twistConserveMode` search varies the swing timing (`swingAt`) and goes slower than the canonical 7 m/s.** The torque budget showed the failure is the feet's pivot under the arms' whip, so the swing and the speed are the knobs that matter. `TWIST_CONSERVE_KNOBS` (6.5 m/s, load 0.45, swing 0.1, check 0.45) is pinned but not adopted. BASELINE is unchanged.
- Earlier decisions (Easy as a Params overlay, Unreal camera-inverse tilt, drill `seconds`, quiet pads, presentation-only boundary, full auto via kgirl): see the archive `docs/handoff-before-twist-conserve-2026-12-18.md`.

## Dead ends and traps
- **Building Unreal from Claude's shell hangs at UBT's `rm .psym`** (rm-guard on PATH). The owner builds in their own terminal from a checkout of main. On 18 Dec that was the worktree `.claude/worktrees/easy-tag-godot`, because the outer checkout is on `phase17-assurance` and has no `start:unreal` script.
- **The canonical double with the mode off has 1 N m of grip margin** (60 vs 61 N m at 1.733 s). Small changes to arms, grip or load can tip it into a pivot. That is a finding, not something to tune silently.
- **Experimental and Dig Gate can't be driven by an A-tap pusher** (they push with trigger legs; it falls even on a level sheet). Their uphill limit is unmeasured.
- **Bridge probes:** `IceEngine.advance` takes at most 12 ticks. A setup switches to scheme 3, so it needs `{hardware:{connected,axes,buttons,keys}}`. Use `configure({cruise:false})` for a fair pusher.
- **`torqueBudget` only fills in if the state carries one:** `s.torqueBudget = {}` after `createState`.
- **A physical gamepad breaks `pad-acceptance`.** It failed at 17:40 with the Xbox pad connected and passed at 18:10 without it.
- **Bare `node --test` in `tools/ice-lab` gives a false failure;** use `node --test test/*.test.ts`.
- **Ollama holding VRAM segfaults Unreal.** Unload the model first.
- **Unreal `FString::Printf` needs a literal format string.**
- **zsh agent shells:** `$var` doesn't word-split. A bash script that `cd`s resets the cwd notice.

## Open questions (owner's calls)
1. **Turn `twistConserveMode` on?** It now has a landing entrance, but the window is 0.2 m/s wide in speed. Settle it with a pad-feel playtest at 6.5 m/s in Experimental, then the owner's yes. Not searched: the mirrored (clockwise) entrance and other jumps.
2. **Fidelity evidence:** the owner's clips are still needed for O6/O1.
3. **Floating rink in Experimental/Dig Gate:** does 4.7° feel fair with leg pushes? Measured 21 Dec: a leg-pump pilot climbs the 4.7° peak in 7.7 s (Simulation's A-tap: 13.6 s) and stalls only at 17°, so Simulation's 7.5° still binds. Pumping faster than 0.3 s apart topples her on slopes from ~6° (physics, left as found). Only a hand play can say how it feels.

## State (verified 20:05–20:15 PST, 18 Dec)
- `origin/main` `f80658d` (#250). #251 is open, MERGEABLE, with CI 6/6 green (Node 24/26, clang++/g++ foundation).
- This session's worktree is `.claude/worktrees/easy-tag-godot`, on `feat/twist-conserve-jpse`. It holds the owner's Unreal build outputs, which are gitignored.
- The outer checkout `~/KoLd__FEEt.ice_skating_` is on `phase17-assurance` with 99 old dirty files. Never touch its branch.
- About 120 worktrees; clean up only on the owner's word. The repo is **public**.

## Project health
- Run directly, since `checks.sh` skips Ice Lab for lack of `node_modules`:

  | Suite | Result |
  |---|---|
  | Ice Lab | 1455: 1454 pass, 0 fail, 1 todo (the known `discretisation.test.ts:332`) |
  | Godot, with the binary | 175/175 |
  | Unreal | 41/41 (live smokes ran in this worktree) |

  The README status block is re-stamped on #251.
- Typecheck (scratch tsc, `--ignoreConfig`): clean on the touched files. Old errors remain only in `commentary.ts`, `soundscape.ts`, `carvefeel.test.ts` and `padcourse.test.ts`.
- `astro_caster` has 14 open Dependabot PRs (not this project).
- The fidelity gate is still not met (README: 44 cases, 17 pass).

## Next steps, in order
1. The owner merges #251.
2. Owner's pick on Open question 1. If "on":
   - branch off main and set `twistConserveMode: 1` in Sim/Exp/DigGate (`game/setups.ts`);
   - run `node --test test/*.test.ts`, then re-pin each test that measures the 7 m/s double to `TWIST_CONSERVE_KNOBS`, or re-measure it;
   - bump the replay contract only if `LATE_PARAMS` needs it (`sim/replay.ts` ~313);
   - re-stamp the README.
3. ~~Measure the uphill limit for Experimental/Dig Gate with a leg-push pilot.~~ Done 21 Dec: stall at 17°, pinned in `games/ice-run-godot/tests/floating-rink.test.mjs` (`legPumpClimb`); numbers in `game/floating.ts`.
4. ~~Offer a docs-only PR for Codex's `retune-2026-12-17.md`.~~ Done 21 Dec: landed with a re-check on main `40295dc` (numbers reproduce). Its uncommitted carving-drill restyle (`index.html`, `main.ts`, `scene.ts` in `~/Work(EdgeWork)/ew-carvefeel-drill`) is still there, not landed: presentation, the owner's call.
5. Record a floating-rink best live, and see Unreal's result-page tier offer live (still a gap).

## One-shot check
    bash ~/.claude/skills/hanoffed/scripts/scan.sh --root ~/KoLd__FEEt.ice_skating_ --fetch
    gh pr list --repo 9x25dillon/KoLd__FEEt.ice_skating_ --state open
    (cd tools/ice-lab && node --test test/*.test.ts) && node tools/ice-lab/replay/verify.ts tools/ice-lab/test/fixtures/replay-v1.json
    node games/ice-run-godot/tools/prepare.mjs && node --test games/ice-run-godot/tests/*.test.mjs games/ice-run-unreal/tests/*.test.mjs   # pad unplugged

## Rules that still apply
- **Delete nothing:** no deletes, resets, cleans, force pushes or overwrites.
- **Merge only on the owner's own "merge".** `gh pr merge` is classifier-blocked for agents, so give the owner `! gh pr merge <n> --merge`. One agent lands at a time.
- **Commit as `196308352+9x25dillon@users.noreply.github.com`.** Never publish the personal address.
- **Porter:** check in at the repo root and claim before editing. Never touch the outer checkout's branch.
- **README status block:** `GODOT_BIN=/nonexistent-godot node tools/ice-lab/status.mjs --write` (counts as CI does, without Godot). CI checks it.
- **Archive** the outgoing hand-off as `docs/handoff-before-<topic>-<date>.md`.
- **Physics changes are the owner's call.** Searches report; modes stay off until the owner says so. Physics-caused behaviour is intended: never tune it away silently.
- **Source video and reference photos never enter the repo.** Never model a real athlete.
- **Free skate is the owner's practice ice:** no scoring pressure or clutter.
- **Outside tools:** agy and kgirl output are suggestions to verify; never send them secrets or the owner's email.

## Vocabulary so far
… double counting · frame of reference · ablation · precedence (17 Dec) · **positive feedback · binding constraint (18 Dec)**. Full ledger: `~/.claude/skills/hanoffed/vocabulary.md`.

## Opening prompt for next session (edit the brackets)
> Read `Hand_off.md` on `origin/main` and run its one-shot check. Then [turn twistConserveMode on in Sim/Exp/DigGate and re-pin the tests to TWIST_CONSERVE_KNOBS | measure Experimental's uphill limit with a leg-push pilot]. This task is yours alone. Fresh worktree off origin/main. Done means: PR open, CI green, README re-stamped. Merge stays mine.

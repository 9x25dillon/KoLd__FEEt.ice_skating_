# Career difficulty: where a season stalls (2026-11-23)

Measured with `games/ice-run-godot/tools/career_difficulty.mjs` (new): every career event skated by
`tools/rival_baseline.mjs`'s scripted pilot on Simulation, fresh skater, over 7 orbit radii × 3 jump entries
(21 runs; 7 for jumpless events). Medal = complete + falls (`game/career.ts`). The pilot is a patient,
competent script, not a human; its numbers are an upper bound for a first-time player.

## The ladder, as the pilot skates it

| # | Event | Runs | Gold | Silver | Bronze | Unfinished | Where unfinished runs stop |
|---|---|---|---|---|---|---|---|
| 0 | First ice | 7 | 7 | 0 | 0 | 0 | |
| 1 | Club debut | 7 | 7 | 0 | 0 | 0 | |
| 2 | Jump showcase | 21 | 18 | 3 | 0 | 0 | (3 falls after the last element) |
| 3 | Regional spotlight | 21 | 21 | 0 | 0 | 0 | |
| 4 | Championship program | 21 | 6 | 1 | 0 | **14** | the **second** jump (89 falls on it) |
| 5 | Sectional qualifier | 21 | 21 | 0 | 0 | 0 | |
| 6 | Autumn Trophy | 21 | 0 | 0 | 0 | **21** | the **second** jump, all 21 |
| 7 | Northern Cup | 21 | 0 | 0 | 0 | **21** | the second jump 18, a crossover 3 |
| 8 | Nationals | 21 | 0 | 0 | 0 | **21** | the second jump 18, a crossover 3 |
| 9 | Exhibition gala | 7 | 5 | 1 | 0 | 1 | the pose |

Every one-jump event is gold-able. Every event with a second jump stalls on that jump; the first jump of the
same programs always lands.

## Why: rotation follows the legs (stamina), not the entry speed

The career's jump element needs half a revolution, landed clean (`JUMP_TURN` 0.5). Isolated in the solver,
Simulation, the course's own jump technique (sticks 0.5, L3 + arms, LT+RT 0.3 s, soft knees), `s.legs` set:

| Legs | Revolutions, entry 2.8–5 m/s |
|---|---|
| 1.00 (fresh) | 0.57–0.64 |
| 0.88 (where the finale's second jump starts) | 0.48–0.54 |
| 0.70 | 0.38–0.43 |

In the finale the pilot takes off for the second jump at legs 0.88 and under-rotates (0.34). Each failed try
spends more legs (pushes, the take-off, the fall): 0.88 → 0.77 → 0.62 → 0.50 → 0.40 over five tries, and the
turn falls with it (0.37 → 0.28). Legs recover at `staminaLegsRecover` 0.0008/s of easy gliding: 0.1 takes
about two minutes, longer than the time left in any program.

Training is meant to answer this, but buys little. With spring (jump impulse and arm pull-in) trained:

| Spring | Legs 0.88 | Legs 0.80 | Legs 0.70 |
|---|---|---|---|
| 50 (new) | 0.48–0.50 | 0.44–0.45 | 0.38–0.40 |
| 60 | 0.51–0.53 | 0.46–0.48 | 0.42–0.43 |
| 70 | 0.55–0.57 | 0.50–0.51 | 0.44–0.45 |
| 80 | 0.58–0.60 | 0.52–0.54 | 0.47–0.48 |

A season of silver medals buys about ten stat points in all (`EVENT_FLOORS` notes), and the floors steer them
into edge control. Ten points of spring only rescues the jump at 0.88 legs; at 0.8 it needs 70–80.

## What was tried and is not an answer

- **Reordering the program so the jumps come first** (plans allow any order): the finale went from 7/21
  finished to 0/21, Autumn Trophy from 0/21 to 1/21. This is confounded: after a jump the pilot lands backward
  and only turns forward after a spin, so a jump-first plan has it skating the next edge and jump backward.
  It doesn't show whether a person would gain from it.

## Caveats

- One scripted technique per setup. More arms or a deeper load may turn more; the table is the course's
  own words, which is what a player is told to do.
- Simulation only. The other setups weren't run.
- The isolated table is kinder than the career itself. In the finale the pilot turned 0.34 at legs 0.88, where the
  isolated solver gives 0.48–0.54. The career bridge adds the career's parameters (undrilled arms, music, rink
  boards, its own entry), and I haven't split out which of those costs the rest.
- The pilot doesn't turn forward after a jump (see above); runs where the second jump's entry was backward
  (`fwdcos -1`) fall for that reason too.

## Decisions for the owner (taken the same day: 1, 3 and 4)

Each of these is either a loosening, a physics change, or authored content, so the hand-off rules leave them to you:
1. **The jump bar under fatigue:** e.g. `jumpBar` relaxing with spent legs (a loosening of the 2026-11-02 rule).
2. **Stamina in a program:** a faster `staminaLegsRecover`, or a cheaper jump. Physics, so behind a mode, off by default.
3. **Season two's routines:** fewer jumps, or jumps placed after a rest (authored content; the comment in
   `CAREER_EVENTS` records the owner's earlier choices).
4. **Training:** let spring or stamina weigh more in `overall()` so the floors stop steering every point into edge control.
5. **Tell the player:** show legs in the HUD and have the coach say when a jump is out of reach until they've rested.
   Presentation only, but it doesn't remove the wall.

Re-run: `node games/ice-run-godot/tools/prepare.mjs --engine-only && nice node games/ice-run-godot/tools/career_difficulty.mjs --json=out.json` (about 10 minutes).

## Measured on main, after the owner's decisions (2026-12-02)

The owner answered "1,3,4". Decisions 1 (`jumpTurnFor`: the bar is `max(0.35, 0.5 × legs at take-off)`) and 4
(spring ties edge control in `OVERALL_WEIGHTS`, floors re-derived) landed in #134. Decision 3 lands with this section:
**Nationals drops its third jump and the edge before it**, so it is the Northern Cup's program with a closing crossover.
A player can still plan the third (`PLAN_EXTRA`).

Same tool, same grid, same fresh skater (so decision 4 does not enter these numbers), on three engines: `70cba84`
(main after #134, before #137), `f33593d` (today's main, with #137's standing start and boards unstick), and `f33593d`
with decision 3. The runs are deterministic: `70cba84` reproduces what the 23 November session measured after
decision 1 and never committed (finished runs, where the rest stop, the Northern Cup's 42 crossover falls).

| # | Event | Before the decisions (above) | After decision 1 (`70cba84`) | Today's main (`f33593d`) | With decision 3 |
|---|---|---|---|---|---|
| 0–3 | First ice to Regional spotlight | all finish | all finish | all finish | unchanged |
| 4 | Championship program | 7/21 | 21/21 (6 gold) | 20/21 (0 gold) | unchanged |
| 5 | Sectional qualifier | 21/21 | 21/21 | 21/21 | unchanged |
| 6 | Autumn Trophy | 0/21 | 18/21 (5 gold) | 18/21 (5 gold) | unchanged |
| 7 | Northern Cup | 0/21 | 17/21 (3 gold) | 19/21 (1 gold) | unchanged |
| 8 | Nationals | 0/21 | 12/21 | 7/21: 12 runs stop on the **third** jump | **19/21** (16 silver, 3 bronze) |
| 9 | Exhibition gala | 6/7 | 6/7 | 7/7 | unchanged |

"Unchanged": decision 3 touches only Nationals' routine. With it, every unfinished run on the ladder stops on a
**second** jump: Championship 1, Autumn Trophy 3, Northern Cup 2, Nationals 2. Nationals skates as the Northern Cup
does: the same two runs stuck on the second jump, the same 56 jump falls and 2 spin falls, and 2 more on its closing
crossover (below).

### What #137 changed in the ladder

#137 turned on the standing start (`startPushMode`) and getting unstuck from the boards (`boardsUnstickMode`) in every
setup; its report did not re-measure the career. Between `70cba84` and `f33593d` the ladder moved both ways, and
switching each mode off in today's `game/setups.ts` (scratch copies, not committed) shows which did what:

| Engine | Championship: finished, gold, jump falls | Northern Cup: finished, gold, jump falls, crossover falls |
|---|---|---|
| `70cba84`, before #137 | 21/21, 6, 14 | 17/21, 3, 14, 42 |
| today, standing start off | 21/21, 6, 14 | 20/21, 3, 14, 21 |
| today, boards unstick off | 20/21, 0, 28 | 16/21, 1, 110, 0 |
| today, both on | 20/21, 0, 29 | 19/21, 1, 56, 0 |

- **The standing start moved the jumps.** With it off, the Championship is exactly as before #137. In one traced run
  (Championship, orbit 12 m, entry 3.6 m/s) the pilot is back to its entry speed sooner after the spin, takes the
  second jump at 31.5 s instead of 35.1 s from much the same take-off (3.47 against 3.49 m/s, lean 0.212 against 0.207,
  legs 0.889 against 0.878), and turns 0.439 where it turned 0.505: short of the bar at those legs (0.444) by 0.006 of
  a turn, about 2°. It retries 4 s later still travelling backward and falls on landing (the pilot's known retry, 2026-11-18). The
  turn differing from a near-identical take-off is the chaos `rival_baseline.mjs` warns of ("a tenth of a second
  changes a landing"); this pilot cannot show whether a person's second jump turns less after a standing start.
- **Both modes ended the crossover-after-spin stall** that the 23 November measurement left for a separate look (3 runs
  and 42 falls in the Northern Cup). Getting unstuck from the boards lets those three runs finish; the standing start
  removes the falls themselves.

### The crossover falls left

Two in 21 Nationals runs, both on the closing crossover after the second spin, and both runs finish. Traced (orbit
14 m, entry 3.6 m/s, fall at 49.2 s): just after a push, as the speed reaches 3 m/s, the pilot steps its stick from the
orbit's 0.41 to the crossover's 0.60 in one tick. Both blades skid for about half a second, their edge force pointing
away from the lean (−19 to −37 N, no curve), while the lean grows from 0.13 to 0.39 rad. When the edges bite again they
trace a 2.3 m curve, which holds 0.37 rad, but the lean is already past it and runs on to 1.14 rad (`fallLean` 1.13).
The carve comes back, too late. It starts with the pilot's step input, not the boards; whether easing the stick over
avoids it is not measured.

### The rival baseline

`game/rivals.ts` BASELINE is the median clean total of the same pilot: season one on the grid above, season two on the
wide grid (`--wide`, 45 runs). Measured on today's main (Nationals with decision 3); nothing is re-pinned here.

| # | Event | BASELINE | Clean runs | Median now |
|---|---|---|---|---|
| 0 | First ice | 16.5 | 7/7 | 16.4 |
| 1 | Club debut | 16.7 | 7/7 | **10.6** |
| 2 | Jump showcase | 17.5 | 18/21 | 17.9 |
| 3 | Regional spotlight | 16.0 | 21/21 | 15.2 |
| 4 | Championship program | 30.9 | 0/21 | none clean (34.0 on `70cba84`, 6/21) |
| 5 | Sectional qualifier | 15.5 | 45/45 | 15.2 |
| 6 | Autumn Trophy | 12.8 | 8/45 | **15.8** |
| 7 | Northern Cup | 32.0 | 8/45 | 30.9 |
| 8 | Nationals | 32.0, borrowed | 7/45 | 30.2 |
| 9 | Exhibition gala | 16.4 | 30/45 | 16.7 |

- Nationals has clean runs for the first time, and its 30.2 is within 0.7 of the Northern Cup's own 30.9. Both sit
  under 32.0 by about the gap the owner kept on 2026-11-18 (31.0 against 32.0), so the borrowing still holds.
- The Autumn Trophy's 12.8 came from 3 clean runs on 2026-11-11; with 8 it measures 15.8.
- Club debut's runs are all clean, but their PCS falls with the orbit's size, 15.9 at 9 m to 10.3 at 12 m (no TES, no
  deductions). It was the same on `70cba84`, so it predates #137. Not looked into here.

Re-run, about 6 minutes with one process per event:

    node games/ice-run-godot/tools/prepare.mjs --engine-only
    nice node games/ice-run-godot/tools/career_difficulty.mjs --from=8 --to=8 --json=ev8.json    # each event, 0 to 9
    nice node games/ice-run-godot/tools/nationals_diag.mjs nationals                           # the wide grid, per run

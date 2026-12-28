# Boost, breath and the trick book

**Status, 2026-12-25: written, not run.** The base commit (`41da485`) passed its baselines before this work
began. Nothing added or changed since has been parsed, compiled, tested or rendered, at the owner's request.
Numbers marked *authored* are first guesses for play to retune.

What the owner asked for, in short: a boost that spends stamina and enriches tricks and choreography with each
skater's own style; breathing as the stamina bar; breath that comes back fastest while gliding forward; all
the national figure-skating tricks; a highlighted blade route into the harder ones; arms that move from
momentum into poses out of skating's history, not a ragdoll; and, on Novice and Easy, the same button easing
the controls toward the most fluid the game has.

## 1. Breath

One reserve, 0 to 1 (`tools/ice-lab/game/breath.ts`). It is not the solver's stamina (Wind and Legs are a
programme's fitness); both run and neither reads the other. It reads the state and writes nothing back.

| What the skater is doing | Reserve per second |
| --- | --- |
| Gliding forward at 5.5 m/s or more | **+0.16** (empty to full in about 6 s) |
| Spinning, for the first **4.687 s** | +0.036 |
| Spinning, after that | −0.004 (the slowest cost there is) |
| Gliding backward | +0.03 |
| Standing, or too slow to matter | +0.02 |
| Down on the ice | +0.01 |
| Flat-out work (a push's start, a jump's load) | −0.02 |
| Holding the boost | −0.20 (five seconds from full) |

Run it dry and 0.15 has to come back before the boost answers again. The spin's grace recovers 1.5 s for each
second out of a spin. The order of the first four rows is the owner's; every rate is authored.

**Seen:** the mist she breathes out is the bar (`fx/breath_plume.gd`), 0.24 breaths a second when calm and
0.85 when empty. A wisp on the HUD (`fx/breath_meter.gd`) says the same in length, shape and a word, so it
never depends on colour, or on the mist showing against bright ice.

## 2. Boost

Left stick click (L3), or `.` on a keyboard. Hold it, or tap it (under 0.22 s) to leave it on until the next
press or until the breath runs out. It comes in over 0.2 s and lets go over 0.45 s.

Three layers (`game/boost.ts`). The solver sees only ordinary input and params, and params changes are
recorded on the tick they happen, so a replay skates the same.

| Layer | What it does |
| --- | --- |
| **Effort** (everyone) | stroke power ×1.35, jump impulse ×1.12, arm whip ×1.08, pull-in rate ×1.2, spin decay ×0.6; edge bite ×3 on the arm-whip setups |
| **Guide** (a share of the jump flown for you) | arms whipped up, then opened on the most turns the flight can finish |
| **Flow** (Easy, Club and Novice; see below) | the longer it is held, the further balance, falls, ice and stick slide toward the easiest settings; in over 1.6 s, back over 4 s |

| First row that applies | Guide | Flow |
| --- | --- | --- |
| Easy, or landing coach on | 1.0 | 1.0 |
| A minimal-assistance setup | none | none |
| Senior tier | 0.4 | none |
| Club tier | 1.0 | 1.0 |
| Novice tier | 0.85 | 1.0 |

Power alone made landings worse (a clean 2.02-turn double loop became a 2.60-turn fall), which is why the
extra height comes with a guided check-out.

## 3. The blade route

A line on the ice into the next element (`game/route.ts`, drawn by `fx/blade_route.gd`): ice to build speed,
the setup, the entry curve closing toward the takeoff, where the knee goes down, the flight, and the landing
edge out. It reads `data/entry-templates.json` for speed and curve, keeps clear of the boards and of a venue's
stones, and steers nothing: ignore it and you skate exactly as before.

It climbs a ladder of 42 targets, from a single toe loop to a quadruple Axel: two clean in a row moves up, two
misses in a row moves down. Choosing an entry in the trick book lays that one instead. Laid in free skate,
career, composer, arcade and exhibition.

## 4. The trick book

`game/trickbook-data.ts` is the table, `game/trickbook.ts` the judge of what was just skated.

| Family | What is in it |
| --- | --- |
| Jumps | waltz jump, Euler, and T, S, Lo, F, Lz, A from single to quadruple |
| Combinations | 36, including the Euler-to-Salchow and three-jump ones |
| Spins | the 16 codes (basic, combination, flying, change of foot), 6 things judged inside a spin, 17 named shapes |
| Turns and sequences | three, mohawk, bracket, twizzle, choctaw, rocker, counter, loop; step and choreographic sequences |
| Field | spirals in all their grips, Ina Bauer, spread eagle, hydroblade, cantilever, lunge |
| Choreography | stag, split, butterfly, walley, falling leaf, knee slide, backflip |
| Historic | the compulsory school figures |

Pairs and dance elements are separate (`game/pair-elements.ts`, `docs/pairs-event.md`).

- **Scored** means the solver can tell the element apart: jumps, combinations, spin codes, turns, the two
  sequences, Ina Bauer, spirals and a few spin features. The rest is there to read and try, and never blocks
  what comes after it.
- **Base values** come only from `data/*.csv` at the lowest level; an element with no row shows none.
  `data/README.md` says to verify those against current published values before content lock.
- **History lines** are one sentence each, written from general knowledge. Check them before shipping.
- **Rungs and the "learn first" graph** are authored.

### The trick button

*Added 2026-12-28, tested and rendered.* `game/motion/showtricks.ts` plays the library's whole-body tricks on a
press (M; pads differ by setup, `trickButton` in `game/full-controls.ts`). Three sets: skating at 2.5 m/s or
more, slower than that, and in the air, where the clip is fitted to the flight she has left and is over before
she lands. Each press takes the next in its set. A fall, a jump's load, a spin or a formal move ends one. It
reads the state and writes nothing, so it earns no points and costs no breath: the owner,
2026-12-28, "Just for show".
Pairs, showcases and replays take none.

## 5. How the body moves

- **The pump and the lines** (`game/carriage.ts`). While stroking, the arms swing against the legs on the same
  pendulum that loads the blade. When something ends or opens out, the momentum picks a line from
  `game/motion/heritage.ts` and the arms finish it: a small gather, the travel (upper arm, forearm, head), one
  settle. No loose limbs.
- **Weight** (`fx/body_physics.gd`). Loose parts sit on springs damped at least critically, with small cones.
  Falling gives a little and holds the line. The skating leg, hips and boot roll are the solver's.
- **The jump shapes** (`game/jumpshape.ts`): reads the edge the panel will and draws that jump's entry, launch
  and air position. It draws; it does not help.
- **Order of claim** (`game/pack.ts`): a jump, else a line or gesture, else the pump. Never two half poses.

## 6. Characters

Each rival, origin and style has a title, colours, a motif, gestures of their own, and flourishes for named
moments (`game/characters.ts`, `game/embellish.ts`, `fx/character_fx.gd`). A flourish appears under a boost,
costs a little breath, and is never random, so replays match. These are authored game art, not biography or
motion capture.

## 7. The ice and the room

- **The deeper cut** (`fx/deep_cut.gd`): groove, shavings and a glow under the blade showing how much grip is
  left.
- **Eight national venues** (`game/venues-national.ts`, `fx/venues/`): Winter Palace, Harbor Light, The
  Glasshouse, Rooftop at Dusk, Ice Cathedral, The Observatory, Heritage Rink, Nationals Hall. All use the same
  physical rink.
- **Soft boards and body contact** (`game/contact.ts`): a setting, off by default, for free skate and pairs.
  Boards give a little and drag; partners cannot pass through each other. Runs with it on are not
  replay-recorded, because playback knows only the standard boards.

## 8. Decisions waiting for the owner

1. **Easy already skates differently in `41da485`.** When Easy turns the trunk off, `game/easy.ts` now sets
   `armsWhipMode` to 0 and keeps `jumpInertiaTucked` at .95 or more, which stopped about 4× over-rotation on
   Explorer.
2. **The boost changes physics levers** (stroke power, impulse, spin decay, edge bite).
3. **Soft boards:** leave them a setting, or make them the default.
4. **Every authored rate and weight** here, once there is playtest data.

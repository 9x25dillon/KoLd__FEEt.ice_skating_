# The pairs event

Two skaters, one to three controllers, pairs and ice dance. This is the design the modules in
`tools/ice-lab/game/` and the screens in `games/ice-run-godot/fx/pairs/` are written to. The types are
`game/pair-types.ts`; nothing here changes `sim/`.

**State of it (2026-12-25): written, not yet run.** Every number is AUTHORED (L3) unless it says
otherwise. Element values are the game's own points, not the ISU's scale of values, and nothing here is a
claim about the biomechanics of a lift: the partner is *placed* by the element while it carries them, as
`game/pairs.ts` already does for its supported lift.

## What it should feel like

One thing to learn: **do it together**. Skating is what it always was. A pairs element adds a button you
press at the same moment as your partner, a trigger you both hold steady, and a stick that draws your line.
Every element uses those three and nothing else, so learning a death spiral teaches you most of a lift.

- It is never one player's job to wait while the other plays. Each has a cue, a hold and a line.
- Letting go is always safe. The partner comes down onto a running edge; nobody is dropped for a mistake of
  timing. A fall comes from skating badly, not from a missed prompt.
- An empty seat is skated by the event, at the level of the player in the other one.

## Seats and pads

| Pads | Seats |
|---|---|
| 1 | The player takes the lead or the partner; the event skates the other. |
| 1, shared | One pad, both skaters: the left half is the lead, the right half the partner. |
| 2 | One each. |
| 3 | One each, and a coach, who calls, counts, lights and cheers but never skates. |

A seat is taken by pressing **A** in the lobby and given up with **B**. Left and right on the stick or D-pad
move between seats. A pad unplugged in play holds its seat for 20 s, and the event skates it meanwhile.
Nothing depends on paddles: the two pads this was designed on are an Xbox Elite Series 2 (four paddles) and
a PowerA FUSION Pro 4 Wired, whose paddles only repeat other buttons.

### A skater's pad

| Control | Skating | In an element |
|---|---|---|
| Left stick | Where to go | The couple's curve (lead); the entry edge (partner) |
| Right stick | Arms | `shape`: the line you make |
| RT | Knee | Knee: the rise in a lift, the spring in a throw |
| LT | Tap: toe pick. Held: brake | `tension`: how firmly you hold your own weight |
| A | Push | `cue`, together |
| B | Turn | Let go, safely |
| X | Twizzle | `change` -1: the position before |
| Y | Spin | |
| LB (held) | `join`: my hand is there | Keep the hold |
| RB | Weight right | `change` +1: the next position or hold |
| D-pad | `wheel`: choose what is offered that way | |
| L3 | `boost` | `boost` |
| R3 | Bracket | |

**A** is the cue only while an element is ready (`PairPhase` `cue`, or a phase that is waiting for a second
press). Any other time it pushes. Stroking in time with a partner *is* the cue learned early.

### One pad, both skaters

| | Lead (left half) | Partner (right half) |
|---|---|---|
| Line | Left stick (also steers) | Right stick |
| Tension | LT | RT |
| Cue | LB | RB |
| Wheel | D-pad | |
| Boost | L3 | R3 |
| Push | A, for both | |
| Next / last position | | Y / X |
| Let go | B, for both | |

Hands join themselves when an element needs them, because there is no button left for it.

### The coach's pad

D-pad `call`; **A** `accent`, scored against the beat; **LT** held `count`; **X** `cheer` (once every 12 s);
right stick `spot`; **LB / RB** previous and next `camera`; **B** takes a call back.

## An element, start to finish

1. **Choose.** The wheel offers up to four, one to each direction. Up is always the programme's next element
   when there is one. The rest are the likeliest from here: right hold, right speed, not just done.
2. **`approach`.** Chosen but not ready. The HUD says the one thing that is missing, the most important first:
   hands, then speed, then direction, then curve. Nothing times out for `CHOICE_LASTS` 12 s.
3. **`cue`.** Ready. Both press. The gap between the presses is the grade:

   | Grade | Gap | Quality |
   |---|---|---|
   | as one | up to 0.050 s | 1.00 |
   | together | up to 0.110 s | 0.85 |
   | close | up to 0.200 s | 0.60 |
   | apart | up to 0.450 s | 0.30 |

   Past 0.450 s the first press is forgotten and it asks again. Up to 0.1 is added when their middle falls
   within 0.09 s of a beat. The coach's count widens every row by 25% while it is held.
4. **`enter`**, then **`hold`**. Each keeps `tension` inside the element's band. In the band, steadiness
   climbs; outside, it drops, twice as fast above the band (gripping) as below it (sagging). `change` steps
   through the element's positions; each new one held `FEATURE_HOLD` 1.0 s earns a level, four at most.
5. **`exit`.** The hold's time is up, or both press the cue again after half of it. The second pair of presses is
   graded like the first. Pressing nothing exits by itself, graded `close`.
6. **Done.** Points, one line on what to fix, and both back on an edge at their own speed.

**Throws and twists** leave the hold: `cue` starts the gather (`enter`, 0.55 s) and a second cue is the
release. In the `air` the partner's right stick is the arms: pulled in turns faster, open slows, the same as
in a solo jump. A twist ends in `catch`: both press as the partner comes down to the lead's hands. A throw
ends in `land`: the partner bends the knee (RT past 0.5) and holds the edge for 1.0 s.

**Death spirals**: the lead's knee (RT) sets the pivot; the deeper it is the lower the partner goes. The
partner's tension keeps the body one line. Full credit starts when the head is at the lead's knee or below.

**Side by side**: no contact. The event watches both do the same thing and grades how nearly at once: takeoffs
within 0.050 / 0.110 / 0.200 / 0.450 s, spins by their rate and position, steps by edge and heading.

**Letting go**: B, or LB released by either while an element carries the partner: `exit` in 0.5 s, safely,
for half the points it had earned.

### Points

`worth x (0.55 + 0.45 x quality) + level x 0.35 x worth / 4`, rounded to a tenth. `quality` is
`0.35 cues + 0.35 steadiness + 0.15 line + 0.15 flow`: line is how still the right stick was held once it had
arrived, flow the share of the entry speed kept. A let-go halves it. A fall in it leaves a tenth.

### Breath

Each skater has a `Breath` (`game/breath.ts`). An element spends its `breath` over its enter and hold. The
boost works in an element for whoever holds it: it widens that skater's tension band by a fifth. Both at once:
the lift goes 12% higher, the throw 8%, and unison climbs half as fast again. A cheer gives both 0.08.

## Modules

TypeScript in `tools/ice-lab/game/`, erasable syntax only, `.ts` in every import, trigonometry from
`../sim/math.ts`, no DOM and no Node.

| File | What it exports |
|---|---|
| `devices.ts` | `DEVICES`, `deviceFor({vendor,product,name})`, `PadProfile`, `defaultPadProfile(id)`, `parsePadProfile(v)`, `PadReading {axes:[lx,ly,rx,ry], buttons:number[22]}`, `readPad(raw, profile)`, `RestFinder`, `PLAY_SCHEMES`, `RUMBLES` |
| `pair-controls.ts` | `pairIntent(now, was)`, `coachIntent(now, was)`, `sharedIntents(now, was)`, `skaterControls(now, was, {cueing, inElement})`, `SeatBook`, `PAIR_PROMPTS` |
| `pair-elements.ts` | `PAIR_ELEMENTS`, `PAIR_ELEMENT_BY_ID`, `elementsFor(discipline)`, `readiness(e, couple)`, `pointsFor(e, level, quality)` |
| `motion/pairs.ts` | `PAIR_CLIPS`, `PAIR_CLIP_BY_ID`, `HOLD_CLIP`, `samplePair(clip, t)` |
| `pair-program.ts` | `SEGMENTS`, `blankProgram`, `parseProgram`, `checkProgram`, `programWorth`, `placeSlot`, `PRESET_PROGRAMS` |
| `pair-event.ts` | `PairEvent` with `tick(lead, seats, dt)`, `partner`, `view()`, `result()` |

Godot, in `games/ice-run-godot/fx/`:

| File | What it is |
|---|---|
| `ui/pads.gd` | Every pad on the machine: who it is, its shaped reading, its seat, its rumble |
| `ui/pad_art.gd` | A pad drawn as itself, lit by what is pressed |
| `ui/pad_lab.gd` | Settings: calibrate, tune the sticks and triggers, choose a scheme, test it |
| `pairs/pair_lobby.gd` | Seats, discipline, who skates, which programme |
| `pairs/pair_studio.gd` | Build a programme on the music and the ice |
| `pairs/pair_hud.gd` | The wheel, the cue, the tension, the unison, the programme |
| `pairs/pair_fx.gd` | In the world: the cue rings, the held hands, the lift's arc, the throw's flight, the follow spot |
| `pairs/pair_hands.gd` | The lead's hands reach the partner's grips; the partner is placed |

Screens talk to the game through `drive()` and signals only, so any of them can be lifted out alone:

```gdscript
# every screen
func open(data: Dictionary) -> void
func drive(pads: Array, dt: float) -> void     # pads.gd's readings, one dictionary to a pad
signal done(choice: Dictionary)
signal back
```

A pad in that array is
`{"device":int, "id":String, "name":String, "seat":int, "axes":[lx,ly,rx,ry], "buttons":PackedFloat32Array(22),
"pressed":{"a":true,..}, "held":{"a":true,..}}`. `pressed` is this frame's new presses. The ids are
`ui_kit.gd`'s glyph ids: `a b x y lb rb lt rt view menu l3 r3 up down left right p1 p2 p3 p4`, and the left
stick also presses `up down left right` once when pushed past 0.6.

## Frames and units

Body frames are `game/motion/types.ts`'s: x to that skater's right, y up, z behind; they face -z. `Place` is the
partner from the lead, in the lead's body frame, `y` the partner's pelvis over the **ice**, `yaw` degrees
anticlockwise from the lead's facing. A standing pelvis is 0.89 m up. The sheet is 56 x 56 m of sim space:
x -28..28, y -10..46.

## The elements

Ids are the contract between `pair-elements.ts` (what each is worth and needs) and `motion/pairs.ts` (what it
looks like). Codes are written as a protocol writes them, from memory: check them against the season's
handbook before calling anything official.

| Id | Code | Clip |
|---|---|---|
| `lift.1` armpit, `lift.2` waist, `lift.3` hand to hip, `lift.4` hand to hand press | 1Li 2Li 3Li 4Li | `pair.lift.1` .. `.4` |
| `lift.5t` toe lasso, `lift.5s` step-in lasso, `lift.5b` backward lasso, `lift.5a` Axel lasso, `lift.5r` reverse lasso | 5TLi 5SLi 5BLi 5ALi 5RLi | `pair.lift.5t` .. |
| `twist.1` .. `twist.4` | 1Tw .. 4Tw | `pair.twist` |
| `throw.<turns><jump>`: 1a 2t 2s 2lo 2f 2lz 2a 3t 3s 3lo 3f 3lz 3a 4s 4lo 4f | 1ATh 2TTh 2STh .. | toe entries t f lz: `pair.throw.toe`; edge entries s lo: `pair.throw.edge`; a: `pair.throw.axel` |
| `ds.bi` `ds.bo` `ds.fi` `ds.fo` | BiDs BoDs FiDs FoDs | `pair.ds.bi` .. |
| `spin.pair`, `spin.combo` | PSp PCoSp | `pair.spin.upright`, `pair.spin.combo` |
| `sbs.jump.1` `sbs.jump.2` `sbs.jump.3`, `sbs.spin` | SBS jump, SBS CCoSp | none: `""`, both skate it themselves |
| `steps.pair`, `choreo.pair` | StSq ChSq | `""` |
| `dance.lift.stationary` `.straight` `.curve` `.rotational` | StaLi SlLi CuLi RoLi | `pair.dance.stationary` `.straight` `.curve` `.rotational` |
| `dance.spin`, `dance.spin.combo` | DSp CoDSp | `pair.dance.spin`, `pair.dance.spin.combo` |
| `dance.twizzles` | SyTw | `""` |
| `dance.steps.midline` `.diagonal` `.circular` `.serpentine`, `dance.steps.onefoot` | MiSt DiSt CiSt SeSt OFT | `""` |
| `dance.pattern.waltz` `.foxtrot` `.tango` `.kilian` | PSt | the hold's own clip |
| `dance.choreo.lift` `.slide` `.spin` `.twizzle` `.hydroblade` `.assisted` `.character` | ChLi ChSl ChSp ChTw ChHy ChAJ ChSt | `pair.dance.choreo-lift` `.slide` `.choreo-spin`, `""`, `.hydroblade` `.assisted`, `""` |

### A clip's time

An element's clip is not in seconds. Its `t` counts **phases**: 0..1 is `enter`, 1..2 `hold`, 2..3 `exit`, and its
`duration` is 3. A twist or a throw has a flight: 0..1 `enter`, 1..2 `air`, 2..3 `catch` or `land`, 3..4 `exit`, and its
`duration` is 4. The event turns its own seconds into `t`, so one clip serves a slow lift and a quick one.
In the `air` the event turns the partner; the clip's `yaw` there holds still.

`change` steps through `PAIR_POSITIONS[clip]`: a list of clip ids, each a loop of 1 s (`pair.pos.<name>`), with the
clip's own hold first. `blendPair(a, b, u)` eases between two samples. Holds are loops of 2 s, `hold.<HoldId>`, and
`HOLD_CLIP[hold]` names them.

### What the event calls a couple

`readiness(e, couple)` reads `Couple` (`pair-types.ts`) and answers `{ready: 0..1, why}`; `why` is the most
important thing missing, in the player's words: "Take hands", "More speed: 4.1 of 5.5 m/s", "Turn backward together",
"Ease onto a left curve", or "" when there is nothing.

## What a screen is given, and gives back

| Screen | `open(data)` | `done(choice)` |
|---|---|---|
| Lobby | `{"skaters":[{"id","name","blurb"}], "programs":[PairProgram..], "venues":[{"id","name"}], "last":choice}` | `{"discipline","segment","seats":[{"seat":0..2,"device":int,"by":"player"\|"event"}],"shared":bool,"lead":id,"partner":id,"program":PairProgram,"venue":id}`; also `signal studio(program)` |
| Studio | `{"elements":[PairElement..], "tracks":[{"title","bpm","offset","beatsPerBar","seconds"}], "segments":[..], "program":PairProgram, "presets":[PairProgram..]}` | `{"program":PairProgram}` |
| Pad lab | `{"profiles":{device id: PadProfile}, "schemes":[..]}` | `{"profiles":..,"scheme":id}` |

The HUD and the world effects are not screens: `update_state(view: Dictionary, dt: float)`, where `view` is
`PairEventView`, and `clear()`.

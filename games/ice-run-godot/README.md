# EDGEWORK / Grand Prix — Native 3D edition

A playable 3D skating prototype with career choreography, authored programs,
replays and the original Ice Lab simulation. Godot handles the rink, rigged skater,
cameras, sound and interface. A local Node process runs Ice Lab at 120 simulation
ticks per second; no network service is involved.

## Northlight presentation rebuild · 2026-09-27

![Northlight Arena gameplay](../../docs/presentation/grand-prix-gameplay.png)

A PS3-era sports presentation direction: a cool competition arena with champagne
accents, satin and crystal costumes, persistent blade cuts, and restrained broadcast
information. These are actual game captures, not concept art.

- **Arena:** four raked spectator banks with instanced seats and spectators,
  structural columns, triangulated roof trusses, luminaires, event banners,
  rink boards and a centre-hung scoreboard. The physical rink dimensions remain
  the solver's rounded-square boundary.
- **Athlete:** a new editable Blender competition model with continuous weighted
  elbows/knees, shaped anatomy, fingers, facial features, braided bun, embroidery,
  two-layer skirt, laces, leather soles, curved steel blades and toe picks.
  The original Violet and Berserker models remain selectable.
- **Materials:** procedural ice grain and grooming marks with ice's real reflectance,
  roof fixtures and a venue probe reflected in it, the skater's live reflection,
  satin weave, restrained skirt flutter, a soft
  contact shadow and slip-driven ice particles. Dynamic poses reflect actual
  blade contacts, knee pressure, trunk twist, jumps, camel/sit spins and spirals.
- **Broadcast:** technical total, speed, left/right support loads, knee pressure,
  wind and leg stamina, spin level, a local rink path, and landing announcements.
- **Cameras:** Tracking, Broadcast, Rink and Blade. View / V cycles cameras;
  airborne camera changes remain locked. The menu uses an orbiting athlete view.
- **Sound/input:** filtered blade scrape, a quiet synthetic crowd bed, landing
  thuds and crowd swells, optional landing vibration, disconnect-to-pause,
  native Elite paddle presets, and F11 fullscreen.
- **Wardrobe:** Northlight joins Violet, Aurora and Solstice in the shared costume
  catalog. Saved costume choices are preserved; new native sessions use Northlight.
- **Skates:** Settings → Skates picks boot colour and finish, blade, laces and heel from the
  catalogue in `game/skates.ts`, or a named pair (Competition white, Midnight black, Tan to
  the tights, Gold-plated blade, Practice greys…). Looks only: the choice never reaches Params,
  physics, scores or replays. Kept in `preferences.json` as the optional `skates` field. The
  athlete models draw boots, blade, laces and heel as separate materials; the first skater
  model has no laces material and the Berserker keeps his own. Stills: `docs/presentation/skates/`
  (`pose_clip.mjs --skates=<id>`, then `pose_lab.gd --view=boots`).
- **Tights over the boot:** the competition skaters (athlete, builds, rivals) wear their skin-tone
  tights pulled down over the white boot, heel, shaft and laces, leaving the toe box white, as
  most women's competition photos show. It is the `Tights over boot` surface, in the leg's own
  tone; a boot colour from Settings → Skates takes it off so the colour shows. Those models import
  without generated LODs: the simplifier pushed the boot through the cover's 1.2 mm.
  Still: `docs/presentation/skates/tights-over-the-boot.jpg`.

![Native game menu](../../docs/presentation/grand-prix-menu.png)

All four existing control setups remain available. Experimental retains its
trigger-driven strokes and cannot accidentally enable Cruise through a saved setting.
Select **Controls, music & assists** to review bindings. Native paddle presets are
Paddle 1–4 → LB/RB/A/R3 (Footwork) or X/B/A/Y (Moves); leave them on the controller's
own profile unless the driver actually exposes separate paddle inputs.

Build from the repository root with `npm run build:native`, or launch the source
project with `npm start`. The browser game is now `npm run start:browser`.

## Play

Tested with **Godot 4.7.2**, **Node 26**, **Blender 5.2.2** and FFmpeg on Linux.
Node 24+ and FFmpeg are needed to prepare the project. Blender is only needed to
edit or regenerate the skater; the `.blend` source and playable `.glb` are included.

From the repository root:

```sh
./games/ice-run-godot/run.sh
```

The launcher prepares the simulation and music, imports Godot resources, then
opens the game. Set `GODOT_BIN` if your editor executable is not named `godot4`.
Set `ICE_RUN_NODE` if the game should use a particular Node executable.

To work in the editor instead:

```sh
node games/ice-run-godot/tools/prepare.mjs
godot4 --editor --path games/ice-run-godot
```

Press **F6/F5** to run the main scene/project. Select **The Season** for five
career events or **The Composer** to build and reorder a program of up to sixteen
phrases — glide, edge, crossover, jump, spin, **step sequence**, and closing pose.
Gold requires no falls; silver permits two; completing the routine earns
bronze. Improved medals earn training XP and unlock the next event. Rehearsals
and replay playback cannot earn career rewards.

Career and Composer results show the jump protocol in program order, with a
numbered row per element and separate TES, PCS, fall deduction and segment total
rows. Combinations remain one row (`+`); invalid repeats retain their `*` mark.
Programs without scored jumps say so explicitly. Scroll the results to read long
sheets and reach the replay/retry controls; keyboard focus follows those controls.
These are the simulation's existing scores, and medals still depend on falls.

Free Skate, the guided Rookie course and the 90-second light course are also
available. Controls, music and assists includes five tracks and free-skate
profiles; career uses its own trained profile.

**Full repertoire** is available in Settings as the fourth scheme. Open
**Controller tuning & bindings** to tune sensitivity, view its layout, or import a
profile exported by the browser workshop. See the
[full control layout and workshop runbook](../../docs/controller-scheme.md).
The table below describes the original schemes; in Full repertoire, LT only brakes,
R3 is toe pick/foot change, and J/D-pad up requests a loop turn.

| Action | Keyboard | Controller |
| --- | --- | --- |
| Carve / steer | A / D | Left stick |
| Push / recover | Space | A |
| Load, then release a jump | Shift | Right trigger |
| Assisted jump (Beginner only) | J | D-pad up |
| Spin / turn / twizzle | Y / B / Z | Y / B / X |
| Low pose | U | D-pad down |
| Trick (see below) | M | D-pad right |
| Wind-up before jump release | Comma (,) | Right stick flick (schemes A/B) |
| Foot selection | Q / E | Left / right shoulder |
| Brake | X | Hold left trigger |
| Toe pick | F | Tap left trigger |
| Ina Bauer | I | Both shoulders |
| Bracket | N | Right stick click |
| Pause / restart | Esc / R | Menu / restart through menu |
| Camera | V | View |

**The trick button** sets off a whole-body trick, by what she is doing. At speed: cartwheel, knee slide,
shoot the duck, Superman slide, Charlotte, hydroblade, Besti squat, Russian lunge. Slow or standing: Cossack
drop, heel-toe strut, kick, grapevine, toe pivot, glide wave. In the air: split, stag, backflip, Russian split,
butterfly twist, tour jeté, mazurka. Each press takes the next; hold it to hold a pose, press again to link one
into another, and press it as the knee bends to have one in the jump. On a pad it is modifier (L3) + B in
Simulation and Blade Explorer, D-pad down in Experimental and Dig Gate, modifier + D-pad down in Full
Repertoire, and D-pad right in the original schemes. It is drawn only: speed, edges, score and replays are what
they would have been, and a saved replay does not show it.

The lower-left HUD carries a running jump TES total and, once you finish one,
the ISU level your last spin actually reached ("Last spin: level 2", or
"level B" below level 1) — the same live readout the browser game's
`#technical`/`#spin-level` already have. `bridge/engine.mjs` scores it with
`sim/spinLevel.ts` the moment a spin ends, the same way it already scored
jump TES; before that, `scripts/main.gd` had nowhere to read a spin level
from at all.

Settings and the authored sequence save to `preferences.json`; career saves
atomically to `career-v1.json`. Both are in Godot's user data directory (normally
`~/.local/share/godot/app_userdata/EDGEWORK · Ice Run/` on Linux). The settings
screen also exports the current replay and session measurements to that directory.
Smoke tests and screenshot captures use separate per-process test saves.

Your best run of each race is kept in `best-ghosts/` beside the saves, one packed file for each race, setup and
Easy choice (`bridge/own-ghost.mjs`). Delete a file to forget that run. Settings has the switch. To film a race
beside a saved ghost: `-- --capture --capture-race=serac` (or `glacier`, `timed`), stills in `/tmp`.

The combined solver uses replay identity `ice-lab-f64/35`. The rocker/counter
exit-lobe correction changed solver arithmetic after `/21`; older replays need
their original solver or must be re-recorded. Incompatible formats are rejected,
not silently migrated.
Career saves retain their existing version and are unaffected by this replay change.

## Build and verify

```sh
# Prepare only simulation code/data, with no Blender or FFmpeg requirement:
node games/ice-run-godot/tools/prepare.mjs --engine-only
node --test games/ice-run-godot/tests/*.test.mjs

# Run the real Godot presentation and local engine through the first routine:
godot4 --headless --path games/ice-run-godot -- --smoke-test

# Build a Linux executable with matching Godot export templates installed:
node games/ice-run-godot/tools/export.mjs
./games/ice-run-godot/exports/linux/ice-run.x86_64
```

Run the full preparation command before the first Godot smoke test: `--engine-only`
does not convert the music. The exporter follows Godot's
[command-line export workflow](https://docs.godotengine.org/en/stable/tutorials/export/exporting_projects.html#exporting-from-the-command-line).
It places the engine bridge and prepared runtime beside the executable because
Node reads ordinary files, not the Godot resource pack. Keep the entire export
directory together. **Node must still be installed**; this is a Linux development
build, not a self-contained installer. Builds and generated music are ignored by Git.

The bridge tests compare 240 solver ticks directly, check original source hashes,
complete a routine, verify disk persistence and training, and verify that replays
do not award XP. CI runs these alongside the browser game's existing tests.

To regenerate the skater from the procedural Blender authoring script:

```sh
blender --background --python games/ice-run-godot/tools/build_skater.py
```

This replaces both the source `.blend` and exported `.glb`; save manual Blender
edits separately before regenerating.

**A second, selectable skater** — the Black Berserker — is built the same way,
from `tools/build_berserker.py`, to `assets/source/skater-berserker.blend` and
`assets/generated/skater-berserker.glb`. Pick it from Settings → Skater; the
choice is saved to `preferences.json` and takes effect on your next skate.
`scripts/skater.gd` poses whichever glb is loaded purely by bone name (`Hips,
Spine, Head, Thigh/Shin/Foot L/R, Arm/Forearm L/R`) every frame, straight from
the physics state — a bone it does not find is simply left in its rest pose,
never an error — so both build scripts construct the identical skeleton
`build_skater.py` originated, and a third character only needs to do the same.

**Costumes** are the browser's own presets (`tools/ice-lab/game/appearance.ts`'s `SKINS`, sent in the
bridge's catalog), not a Godot copy. Settings → Costume recolours Violet at runtime:
`scripts/skater.gd` matches `build_skater.py`'s material names — bodice, skirt, sleeves, crystal trim,
hair, skin and tights, each its own slot — and overrides their albedo. The choice is saved with the
other preferences. The Berserker has no such slots and keeps its authored look. A costume's `bun`
field is not honoured: the hair is one joined mesh, so every costume wears the sculpted bun. The
smoke test fails if fewer than all seven slots take the costume; `--capture --costume=N` screenshots one.

## Design direction and current limits

The requested design-bible adherence is a direction for this rebuild,
not a claim that 75% of the full production specification has shipped. The bible
itself remains the reference; the user authorized Godot in place of Unreal.

| Bible priority | This slice |
| --- | --- |
| Edges and pressure drive skating | Original Ice Lab solver, control schemes, move requests, jump physics and scoring tables; no second Godot movement solver |
| Programs are authored | Ordered Composer phrases, reorder/remove controls, saved sequence and live objectives; no spatial transition planner or music timeline yet |
| Ice records the performance | Both blades leave visible traces, retained for the current run up to 18,000 segments; no friction feedback, snow grid or tracing export yet |
| Restrained theatrical presentation | 3D arena, procedural skeletal posing, thin edge ribbon, five music tracks and three cameras; no camera switch during an airborne jump |
| Career progression | Five events, medals, unlocks and four trainable skills; one shared arena, no season simulation or economy yet |

All current Ice Lab TypeScript modules (54 in this build) are prepared without rewriting their
logic. The host invokes the solver and gameplay modules; copying the browser app
modules does not make every browser UI feature a Godot feature. This is a Godot
presentation around the original engine, **not a native GDScript/C++ physics port**.
The character uses a small procedural rig, not motion-captured animation. Full
cloth simulation, photorealistic character art, and the complete
judging model remain future work. Stamina is exposed in the HUD; existing enabled
flow and ice systems remain owned by Ice Lab. The ice's reflections are three things: roof fixtures
traced procedurally, a static venue probe, and a small live view of the skaters alone
(`arena.gd` `update_mirror`). The crowd and boards are not in the live view.

## Pose from physics

`scripts/skater.gd` poses the body from the solver's own state: the hip from
`comZ`, the trunk along the contact-to-centre-of-mass pendulum (lean and pitch),
each boot's roll from its blade's `tilt`, its place from `contact`. Only what the
sim does not state is authored and eased: arms, the free leg, camel/sit/low/fallen
shapes. Every sim coordinate reaches the world through `scripts/sim_space.gd`.

`tools/pose_lab.gd` measures this. It plays a recording from the real engine
through the real skater script, frames arriving unevenly, and compares the rendered
skeleton with the state that produced it:

```sh
node games/ice-run-godot/tools/pose_clip.mjs /tmp/pose-clip.json
godot4 --headless --path games/ice-run-godot --script res://tools/pose_lab.gd -- --clip=/tmp/pose-clip.json --check
```

Add `--shots=<dir> --ticks=60,300` (with a display) for stills, or Godot's
`--write-movie out.avi --fixed-fps 60` for the passage as video. This shows the pose
agrees with the simulation, not that either matches a real skater. CI has no Godot, so
this check runs locally.

### The forward stride

Plain forward skating is the exception. The solver holds both blades a fixed 24 cm apart
and pushes her from there, so `scripts/stride.gd` draws the stroke itself: load, push,
glide on one bent leg, recover. The sim's own push starts and drives every stroke, its
speed sets how long and deep, and without a push there is no stroke. The bridge sends
two extra numbers. `beat` is the ticks until her next automatic push, so she gathers in
time for it. `kept` is the one foot she is held on, by the player or by a long deep edge:
with no push coming the game draws that as an edge, as before. Nothing in the physics
changes.

On a curve so deep that the solver calls its pushes crossovers (from a lean of about 12
degrees), she sits into her knees and crosses her feet. The outside foot comes in over the
toe of the other and is set down across it. The inside foot pushes out beneath her, off its
outside edge, and comes back round behind. It takes pushes that follow each other evenly:

- Blade Explorer, which the game opens in: hold Space (A on a pad) and lean with A or D, or
  with the stick.
- Simulation: lean both sticks into the curve and tap A in an even rhythm.
- Assisted steering with cruise: she pushes by herself, so only steer hard.

Held on a foot of the player's own choosing (Q or E) she stays on it. After an uneven push
she takes ordinary strokes, and the boost's often come too quickly to cross.

`tools/stride_clip.mjs <scene>` records play from the real engine (`--list` names the
scenes, in each of these setups), and `tools/stride_lab.gd` draws it through the real skater
script, to measure or to film:

```sh
node games/ice-run-godot/tools/stride_clip.mjs fast /tmp/fast.json
godot4 --headless --path games/ice-run-godot --script res://tools/stride_lab.gd -- --clip=/tmp/fast.json --out=/tmp/fast.drawn.json
node --test games/ice-run-godot/tests/stride.test.mjs
```

With a display and Godot's `--write-movie`, `--view=side|front|rear|all --slow=4` films it.
`--marks` also reports which blades leave a line on the ice.
During a stroke `pose_lab.gd --check` sees feet away from the solver's fixed places; the
stride test measures those frames instead.

## The athlete and the arena's look

The default skater is built on MakeHuman's CC0 anatomy and textures (`assets/source/makehuman`,
licence and sources in its README): `blender --background --python games/ice-run-godot/tools/build_athlete.py`.
Its dress, sleeves and boots are cut from its own body surface. The crowd is one seated body from the same
mesh, instanced (`tools/build_spectator.py`, `shaders/crowd.gdshader`). `skater.gd` reads each model's
proportions from its skeleton, so the three older models still work. Its skirt is sixteen panels on
springs, stepped in `swing_skirt`: they swing with the body, flare in a spin and are pushed aside by the legs.
It is two layers on those panels: a sheer chiffon overskirt (`Chiffon overskirt`, `shaders/chiffon.gdshader`),
gathered, with a handkerchief hem that differs per skater, over a plain opaque lining 2.2 cm shorter in the
costume's fabric, so the lining's edge and the legs show through (`docs/presentation/chiffon-skirt.jpg`).
It is not cloth simulation, and nothing reads it back into the solver. A spin's finish is authored on top of the sim: the free leg extends, and the arm on the shoulder leading the spin opens first, the other a quarter-turn behind. Painted skin keeps its paint, so a
costume's skin tone does not apply to the athlete.

The tracking camera's framing per move is in `scripts/shot.gd`: wide with headroom for a jump, low for footwork,
steady for a spin. `tools/pose_lab.gd` plays the same framing, and `--view=boots` or `--view=face` for close-ups.

The game now renders with Forward+ (Vulkan or D3D12), for ambient occlusion, indirect light and haze.
Low-end and mobile GPUs that only managed the Compatibility renderer are no longer the target.

## Rebuild the competition athlete

```sh
blender --background --python games/ice-run-godot/tools/build_competition_skater.py
```

The source is `assets/source/skater-competition.blend`; the runtime asset is
`assets/generated/skater-competition.glb`. This authoring script leaves the
original two character assets intact. The new shaders are in `shaders/`; the
venue and broadcast display are authored in `scripts/arena.gd` and
`scripts/broadcast.gd`. See [delivery notes](../../docs/grand-prix-build.md) for
verification and research boundaries.

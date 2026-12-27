# Porting EDGEWORK and the fx pack to another engine

**Status, 2026-12-25:** the contract below is read off the code. None of the pack has been run yet.

## The shape of the thing

| Layer | Where | Depends on an engine? | On a port |
| --- | --- | --- | --- |
| Solver | `tools/ice-lab/sim/` | no; deterministic, 120 Hz, owner-locked | keep, byte for byte |
| Game rules and the pack | `tools/ice-lab/game/` | no | keep |
| Bridge | `games/ice-run-godot/bridge/` | Node only | keep, or host the same JavaScript in the engine |
| Client | `games/ice-run-godot/{scripts,fx}/` | Godot 4.7 | rewrite |

The client draws and collects input. It decides nothing about skating. Keep that, and a port is a new viewer.

## Coordinates

Sim: x across, y up the rink, h height, metres. Rink x −28 to 28, y −10 to 46, corner radius 9.
Godot (`SimSpace`): a point `(x, y, h)` is `Vector3(x, h, 18 − y)`; a direction is `(x, 0, −y)`.
Pose directions inside clips and `frame.pack.pose` are in the skater's own frame (`game/motion/types.ts`).

## The wire

One JSON object a line over stdio. Request `{id, op, …}` (64 KB at most). Reply `{id, ok, data, saveError}` or
`{id, ok:false, error}`.

### Operations the pack adds

| op | send | get back |
| --- | --- | --- |
| `packBook` | `shelf`: `tricks`, `cast` or `lines` | `{shelf, book}` |
| `pairBook` | | `{elements, clips, programs, devices}` |
| `pairProgram` | `program` | `{program, programs}` (sixteen saved at most) |
| `packCharacter` | `id` or null | `{character}` |
| `packPractise` | trick `id` or null | `{practise}`; an error if that element has no route |
| `packExport` | | `{path}` to `fx-pack-v1.json` |

`packExport` writes every table as one file (`format: "edgework-fx/1"`: `tricks`, `cast`, `lines`, `pairs`), for
an engine or a tool that wants the data without running the TypeScript.

Start options: `contact` is `standard` or `soft`; `mode: "pairevent"` also takes `discipline` (`pairs`,
`dance`) and `pairProgram`; `venue` is honoured for free skating and the pairs event.

### What each frame adds

| Field | Contents | Type |
| --- | --- | --- |
| `boost` | level, flow, aiming, guide, easing, latched, `breath`, `swing` | `BoostView` (`game/boost.ts`) |
| `boost.breath` | reserve, net, mood, exhale, breaths, rate, spent, spinLeft | `BreathView` (`game/breath.ts`) |
| `pack` | pose, from, line, felt, route, embellish, ledger, cut; null when off | `PackView` (`game/pack-types.ts`) |
| `pairEvent`, `pairPartner` | the event and the partner; null outside it | `game/pair-event.ts` |
| `contact` | up to 12 hits `{kind, x, y, nx, ny, speed, glance, fall, tick}`, or null | `ContactHit` (`game/contact.ts`) |
| `recordable` | false when the run cannot be replayed | bool |

Three things to get right in a new client:

1. **`pack.route.points` is not sent every frame.** It comes when `route.id` changes and every 90 frames after.
   Keep your own copy. Six numbers a point: x, y, z, speed, curve, phase.
2. **`pack.pose` names only the parts it moves** (`{weight, rate, twist, seg}`). Ease each toward its
   direction, nearest the body first, and never move the skating leg.
3. **`embellish.flourish.id` counts up.** Play each id once.

### Clips

`{id, name, category, duration, loop, tags, note, keys:[{t, ease?, pose:{pelvis?, pelvisRight?, pelvisUp?,
twist?, seg:{part:[x,y,z]}}}]}`, directions to three decimals.

## Saves

| File | Holds |
| --- | --- |
| `pack-v1.json` | chosen character, route rung, trick record |
| `pair-programmes-v1.json` | saved pair programmes |
| `fx-settings.cfg` (client) | picture tier, pad settings, soft contact |

All are optional. A missing or unreadable one is an empty one.

## The client, module by module

Each can be rewritten and dropped in on its own. `fx/README.md` has the wiring.

| Godot module | Job | Fed by |
| --- | --- | --- |
| `pose_layer`, `body_physics`, `rig` | pose over the skating, weight on springs | `pack.pose`, the skeleton |
| `breath_plume`, `breath_meter` | the breath as stamina bar | `boost.breath` |
| `boost_fx` | what a boost looks like | `boost` |
| `blade_route` | the line on the ice | `pack.route` |
| `character_fx` | motifs, trails, flourishes | `pack.embellish` |
| `deep_cut` | groove, shavings, bite | `pack.cut`, `state` |
| `boards_fx` | boards and body hits | `contact` |
| `venues/*` | the eight national rooms | `venue`, the clock |
| `ui/*`, `pairs/*` | screens and pairs HUD | the shelves, `pairEvent` |
| `quality` | render tiers and frame-rate hold | `quality_tiers.json` |

Shaders are Godot's and are the part that cannot be carried over. Each sits beside its script and is small.

## Rules that keep replays honest

- The pack reads solver state and writes none of it. Its one effect on a run is the breath a flourish costs.
- The boost changes only input and params, and the recorder keeps what was handed on.
- Nothing that can reach the solver may use randomness or the wall clock. Clients may.
- Soft contact changes what the boards do, so those runs are marked not recordable rather than recorded wrong.

## Budgets to design against

Authored targets, not measurements. Per venue: under 120 draw calls, under 250k triangles, six lights at most;
camera far plane 170 m with sky domes at 150 m. Tiers in `quality_tiers.json`:

| Tier | Target |
| --- | --- |
| Handheld | 720 lines, 60 fps |
| Console | up to 1080 lines, 60 fps, render scale 0.75–1.0 |
| Console, best picture | 1080 lines, 30 fps |
| PC | native resolution, 60 fps |
| Next generation | 1440–2160 lines, render scale from 0.67 |

## Order to port in

1. Wire protocol, `SimSpace`, one skater following `state`.
2. `pack.pose` and the clip format: this is what makes it look like skating.
3. Route, breath and HUD: what makes it playable.
4. Venues, effects, screens.
5. Tiers last, measured on the target hardware.

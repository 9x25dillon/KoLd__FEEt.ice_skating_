# fx: the client side of the pack

**Status, 2026-12-25: runs.** Every script loads and every shader compiles. What has and has not been seen on
screen is in `docs/console-beta.md`.

Design: `docs/boost-and-tricks.md`. Data contract: `docs/next-gen-port.md`.

## Running it

From the repository root, `npm start`; or

```bash
node games/ice-run-godot/tools/prepare.mjs
```

```bash
godot4 --editor --path games/ice-run-godot
```

`runtime/` must be rebuilt after pulling this: the engine now imports `game/contact.ts`.

## How it hangs on the game

`scripts/main.gd` loads `fx/fx_pack.gd` as one child node and calls `setup`, `page_built`, `start_options`,
`add_controls` and `screen_open` on it. The pack listens to the bridge's replies itself.

| Flag | Effect |
| --- | --- |
| `--no-fx` | the game without the pack |
| `--fx` | keeps the pack on in `--smoke-test` and capture runs, which skip it otherwise |

Every module is loaded by path and may be missing or broken: the game then skates without that one, and a
single `fx pack:` warning lists which. On the engine side `bridge/pack.mjs` does the same and reports through
`catalog.fx.problems`.

## Where things live

| Under | What |
| --- | --- |
| the skater | `pose_layer`, then `body_physics` (order matters: the pose first, the weight on top), and `hair` last: a ponytail or braid that swings from where the head ended up. The partner has it too, and so does every skater the game adds later: the warm-up group, the kiss-and-cry and the podium (`hair_for_all`) |
| `main.deck` | breath cloud, boost effects, route, cut, character effects, boards |
| the black-ice rink | `light_ink`: her way across the ice as light, kept for the finale's view from above |
| `routine/` | a routine measured from video, in wireframe and rendered (`docs/video-routine.md`); its frames are in `routines/` |
| `main.root` | coach HUD, breath meter, pair HUD |
| `user://fx-settings.cfg` | picture tier, pad settings, soft contact |

## Menus it adds

Learn & Books: Trick book, A way of moving, Skated from video. Play: Pairs event. Settings: Controller workshop, Picture and
effects, Soft boards and body contact. Free-skate buttons for the national venues are on the exhibition page.

The breath is one cloud a breath: clear when she is fresh, then opaque, then white, then a dim grey-white when
she is spent (`breath_plume.gd`). `breath_scarf.gdshader` is the streaming look it replaced and is not used.

A screen of the pack's own takes the input while it is up (`screen_open()`); F11 still works.

## Adding an effect

1. A new script here, with `drive(...)` for a live frame and a way to clear itself. Keep time from what
   `drive` is given, so a paused game holds still.
2. Make it in `fx_pack.setup` through `make(path)`, and call it from `drive_world` or `drive_layers`, and
   from `rest_layers` and `clear_effects`.
3. Take flashes and motion from the arena's `flash_policy`, and ask `quality` for a particle share.

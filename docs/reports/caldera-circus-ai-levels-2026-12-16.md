# Three New Original Levels: Obsidian Caldera, Big Top Circus & AI on Ice Special — 2026-12-16

- **Base commit:** `3fcaffd` (`origin/main` after PR `#226` `feat/godot-fjord-aurora`)
- **Worktree / branch:** `/home/kill/Work(EdgeWork)/ew-obsidian-caldera` on `feat/obsidian-caldera`
- **Porter session:** `antigravity-client-fe51`
- **Additive-only invariant:** **All 12 existing venues and features remain 100% intact.** Zero `tools/ice-lab/sim/**`, scoring, career rule, or replay contract (`/39`) changes. `README.md`, `REPORT.md`, and `games/ice-run-unreal/tests/project.test.mjs` left untouched for clean merges with `#227`/`#228`.

## What Was Added (Venues #13, #14, #15 — 15 Total Venues)

All numeric geometry, lighting, shader, and acoustic values below are **AUTHORED**.

1. **The Obsidian Caldera (`"obsidian-caldera"`, `caldera: true`)**
   - Polar-twilight frozen volcanic crater lake with obsidian mirror ice (`caldera_mode` in `ice.gdshader`, outside `river_mode`), 144 hexagonal basalt organ-pipe cliff columns (seed `8401`), 360° snow-dusted caldera rim peaks, 8 recessed glowing magma fissures, warm volcanic rim glow, and 3 clustered hexagonal basalt spires on the sheet (`(-10.5, 16)`, `(11.0, 20)`, `(0.5, 34)`).
   - Shared acoustic profile (`reverbTailSec: 1.55`, `reverbWet: 0.24`), Unreal crater resonance DSP (`VKind == 6`), and `"caldera"` SVG line-poster theme.
   - Playable in Free Skate in both Godot (`main.gd`) and Unreal 5.8 (`IceRunMenus.cpp`, `IceRunModes.cpp`).

2. **The Big Top Circus (`"big-top-circus"`, `circus: true`)**
   - Vintage crimson-and-cream striped 36-panel conical Big Top circus tent canopy overhead with 4 gilded king-poles outside the 56 m sheet, 4 stepped concentric wooden bleacher tiers, 48 glowing carnival bunting fairy bulbs, crimson-and-gold padded ring curb, painted three-ring show ice (`circus_mode` in `ice.gdshader`, outside `river_mode`), and 3 gilded circus ring pedestals with acrobatic hoops / Ringmaster's star crown (`(-11.0, 17)`, `(11.0, 19)`, `(0.0, 35)`).
   - Shared acoustic profile (`reverbTailSec: 1.85`, `reverbWet: 0.30`, `homeWarmth: 0.80`), Unreal warm circus organ fifth shimmer (`VKind == 7`), and `"circus"` SVG line-poster theme.
   - Playable in Free Skate in both Godot (`main.gd`) and Unreal 5.8 (`IceRunMenus.cpp`, `IceRunModes.cpp`).

3. **AI on Ice Special (`"ai-on-ice"`, `aiSpecial: true`)**
   - Prime-time "AI on Ice" TV broadcast spectacular: deep obsidian-indigo neural token-grid & concentric attention-ring mirror ice (`ai_mode` in `ice.gdshader`, outside `river_mode`), 24 matte-obsidian accelerator server monolith towers with cyan/violet/gold LED strips (seed `9201`), north broadcast proscenium stage arch with `"AI ON ICE · LIVE SPECIAL"` 3D marquee (`AiMarquee` in Godot), suspended overhead 3D neural-network attention rings + 28 glowing neural token nodes, and 3 glowing Attention Core / Attention Beacon / Mainframe Monolith set pieces (`(-10.0, 17)`, `(10.5, 19)`, `(-0.5, 34.5)`).
   - Shared acoustic profile (`reverbTailSec: 2.35`, `reverbWet: 0.34`, `homeWarmth: 0.55`), Unreal neural harmonic chord shimmer (`VKind == 8`), and `"ai-special"` SVG line-poster theme.
   - Playable in Free Skate in both Godot (`main.gd`) and Unreal 5.8 (`IceRunMenus.cpp`, `IceRunModes.cpp`).

## Verification (Commands Run & Counts)

1. **Ice Lab full suite & replay verifier:**
   ```sh
   (cd tools/ice-lab && node --test test/*.test.ts && node replay/verify.ts test/fixtures/replay-v1.json)
   ```
   - **1390 tests: 1389 pass, 0 fail, 1 known `todo`** (`test/discretisation.test.ts:332`)
   - Replay verifier: `{"verified":true,"ticks":240}`

2. **Godot live headless probes (all 3 new levels + fjord + aurora):**
   ```sh
   node games/ice-run-godot/tools/prepare.mjs --engine-only
   node --test games/ice-run-godot/tests/obsidian-caldera.test.mjs \
               games/ice-run-godot/tests/big-top-circus.test.mjs \
               games/ice-run-godot/tests/ai-on-ice.test.mjs \
               games/ice-run-godot/tests/glacier-fjord.test.mjs \
               games/ice-run-godot/tests/aurora-lake.test.mjs
   ```
   - **10 tests: 10 pass, 0 fail, 0 skipped** (all 3 new levels verified in live headless Godot: nodes built, shader modes active, all 3 props at exact `Venue.stones` coordinates, zero non-prop vertices inside the skatable sheet).

3. **Godot full bridge suite (without Godot binary):**
   ```sh
   GODOT_BIN=/nonexistent node --test --test-isolation=none games/ice-run-godot/tests/*.test.mjs
   ```
   - **153 tests: 137 pass, 0 fail, 16 skipped**

4. **Unreal 5.8.4 C++ build, live venue boot checks, and live smoke regression checks:**
   ```sh
   UE_ROOT=/home/kill/UnrealEngine/Linux_Unreal_Engine_5.8.4 node games/ice-run-unreal/tools/prepare.mjs
   # Sequential -nullrhi boot checks for obsidian-caldera, big-top-circus, ai-on-ice
   UE_ROOT=/home/kill/UnrealEngine/Linux_Unreal_Engine_5.8.4 node --test --test-name-pattern="live engine" games/ice-run-unreal/tests/project.test.mjs
   ```
   - UBT/Clang `IceRunEditor` Linux Development: **0 compiler warnings, 0 errors**
   - Live `-nullrhi` boot checks: `obsidian-caldera` exit `0`, `big-top-circus` exit `0`, `ai-on-ice` exit `0` (`0` errors)
   - Live regression smokes (`-IceSmoke` & `-IceMenuTest`): **2/2 pass** (`UNREAL_SMOKE_PASS` & `UNREAL_MENUS_PASS`)

## Open Questions for the Owner

- Visual GPU screenshots (Vulkan Forward+ / Unreal `-RenderOffscreen`) were not captured in this pass; run `godot4 --path games/ice-run-godot -- --capture --capture-venues --capture-only=<venue>` or launch Free Skate in Godot/Unreal to inspect the lighting and shaders visually.
- When ready to land onto `main` (which advanced past `3fcaffd` via `#227`/`#228`), rebase `feat/obsidian-caldera` onto `origin/main` and refresh the `README.md` status block with `status.mjs --write`.

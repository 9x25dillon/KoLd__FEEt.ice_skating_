# Godot scenery: The Glacier Fjord & Alaskan Aurora Borealis Night Lake

Branch `feat/godot-fjord-aurora`, worktree `/home/kill/Work(EdgeWork)/ew-godot-fjord-aurora`,
base `origin/main` @ `5de0830`. Delivery brief: `.delivery/briefs` (rules: `_rules.md`).
Porter session `qwen-fjord-aurora-7117`; claimed `games/ice-run-godot/scripts/arena.gd`,
`games/ice-run-godot/scripts/main.gd`, the two new tests and this report.

## What changed

- `games/ice-run-godot/scripts/arena.gd` (+392/−12)
  - `apply_venue()` learns `fjord` / `aurora` venue flags: hides boards + floor slab, sizes the
    fjord sheet 640×300 m (like the frozen river) and keeps the lake's 56 m clearing, sets the
    Unreal sun angles (fjord −16/−34, aurora −24/42), builds a cached procedural sky per venue,
    and skips the generic outdoor pine/star ring for both.
  - Fjord ice wears the existing river shader at tarn tint with `river_depth` 3.4 and the three
    stones in the shader's stone uniforms (Unreal §3 parity). No shader file was modified.
  - New section "The Glacier Fjord": `add_fjord`, `add_fjord_glacier_wall` (29 serac columns,
    calving faces, snow caps, brash floes; Unreal seed 7701), `add_fjord_cliffs` (both shores,
    snow ledges), `add_fjord_iceberg` (collar, spire, spur, snow shelf at each `Venue.stones`
    coordinate via `SimSpace.point`), `fjord_cone_mesh`. All under `dressing`, rebuilt by
    `apply_venue()`, mirror-layered like the tarn's scenery.
  - New section "Alaskan Aurora Borealis Night Lake": `add_aurora_lake`, `add_aurora_apron`,
    `add_aurora_shore` (snow bank + emerald trim on the rounded outline), `add_aurora_peaks`
    (360° range), `add_aurora_spruce` (180, seed 2049), `add_aurora_stars` (520, seed 907),
    `add_aurora_curtains` (three additive double-sided ribbons at phase 0), `add_aurora_glow`
    (three omni lights). All under `dressing`.
  - No collision added anywhere in GDScript; stones reach the sim only through the bridge.
- `games/ice-run-godot/shaders/ice.gdshader` (follow-up): `fjord_mode` / `aurora_mode`
  presentation-only uniforms; see "Follow-ups delivered".
- `games/ice-run-godot/scripts/main.gd` (+2): free-skate buttons "The Glacier Fjord" and
  "Alaskan Aurora Borealis Night Lake" immediately after The Glacial Tarn.
- `games/ice-run-godot/tests/glacier-fjord.test.mjs` (new): static parity checks + headless
  Godot probe that builds the venue and asserts scenery nodes exist, icebergs stand at the exact
  `venues.ts` stone coordinates at their stone height, and no vertex pierces the ice inside the
  clearing (iceberg roots allowed to −0.4 m, the boulder convention; everything else ≥ −0.06 m).
- `games/ice-run-godot/tests/aurora-lake.test.mjs` (new): same pattern; asserts apron/shore/
  peaks/spruce/stars/curtains/glow exist, 180 spruce + 520 stars + 3 glow lights, nothing pierces
  the ice, peaks/spruce stay out of the clearing, curtains overhead (min y > 40 m).
  - Probe technique: the headless dummy RenderingServer discards MultiMesh instance transforms
    (measured: `get_instance_transform` reads back identity), so the probe subclasses arena.gd
    and records transforms at the `instances()` boundary; clearing checks are vertex-level
    (mesh data is readable headless), gated below 2 m so sky scenery overhead is not an
    obstruction. Test tolerances (−0.06 m, −0.4 m, 2 m gate, 0.3 m position, 0.9× height) are
    authored test thresholds, not scenery numbers.

## Commands run (from the worktree)

Setup: `git fetch origin`; `git worktree add … -b feat/godot-fjord-aurora origin/main`;
`node games/ice-run-godot/tools/prepare.mjs`; `godot4 --headless --path games/ice-run-godot --import`.
No physical gamepad is connected on this machine (checked `/dev/input/by-id`), so nothing needed
unplugging; every Godot launch ran solo.

- Baseline Godot suite (before edits):
  `node --test --test-isolation=none --test-reporter=tap games/ice-run-godot/tests/*.test.mjs`
  → **143 tests, 143 pass, 0 fail, 0 skipped**.
- After edits: same command → **147 tests, 147 pass, 0 fail, 0 skipped** (143 baseline + 4 new).
  Re-ran smoke (6/6 `_PASS`) and the two new tests (4/4) on the final file state afterwards.
- `godot4 --headless --path games/ice-run-godot -- --smoke-test` → 6/6 `_PASS` markers
  (SMOKE, KISSCRY, PODIUM, PLANNING, PROTOCOL, PAIRS).
- Ice Lab (untouched by this lane): `(cd tools/ice-lab && node --test test/*.test.ts)` →
  **1345 tests, 1344 pass, 0 fail**; the single `not ok` is a known TODO (fidelity-gate residual,
  docs/fidelity-gate.md §5.3), not a failure. `node replay/verify.ts test/fixtures/replay-v1.json`
  → `{"verified":true,"ticks":240}` — replay digest unchanged.
- `node games/ice-run-godot/tools/prepare.mjs --engine-only` → ok.
- New tests alone: `node --test … glacier-fjord.test.mjs aurora-lake.test.mjs` → 4/4 pass.
- Stills (rendered, solo, sequential):
  `godot4 --path games/ice-run-godot -- --capture --capture-venues --capture-only=glacier-fjord`
  and `… --capture-only=aurora-lake` → `GODOT_VENUE_CAPTURE` + `GODOT_CAPTURE_PASS` each.
- Typecheck: not run — no TypeScript changed in this lane (GDScript + .mjs only).

## Stills (NOT committed)

- `docs/presentation/venues/glacier-fjord-high.png`
- `docs/presentation/venues/glacier-fjord-ice.png`
- `docs/presentation/venues/aurora-lake-high.png`
- `docs/presentation/venues/aurora-lake-ice.png`

Reviewed visually: fjord shows the calving wall north, cliffs both shores, three icebergs on
black glass; aurora shows curtains overhead, stars, spruce shoreline, snow peaks, glowing shore
trim and coloured glow on the ice.

## Every AUTHORED number (scenery)

Unreal-parity numbers (seeds 7701/2049/907, sizes, colours, angles, counts) are copied from
`games/ice-run-unreal/Source/IceRun/IceRinkSpecialVenues.cpp` and `venues.ts`, not authored.
Invented or adapted numbers, all commented `# AUTHORED` in arena.gd:

| Where | Value | Why |
|---|---|---|
| fjord sky | ground_bottom `141f2b`, sky_curve `.22` | below-horizon tint / curve not in Unreal dome |
| aurora sky | ground_bottom `01040a`, sky_curve `.22`, sun_angle_max `6.0` | night sky params |
| fjord glacier mats | emission `.6` (deep), `1.0` (turq) | arena-scale conversion of Unreal 45/85 nits |
| `fjord_cone_mesh` | radial_segments `20` | cone tessellation |
| aurora shore trim | emission `1.6` | conversion of Unreal 220 nits |
| aurora peaks | outer foot radius `158.0` | pulled in from Unreal 185 m to fit camera.far 170 |
| aurora stars | distance `155.0`, dot scale `.2..55`, emission `3.0` | Unreal hangs stars 2400 m out; far plane is 170 m |
| aurora curtains | ribbon z `-90/-59/-121`, freq `.027/.034/.023`, span `±180`, arch `16.0`, wave amps `11.2/5.3` | horizontal compression of Unreal ribbons (−145/−95/−195, ±290, arch 26, amps 18/8.5) into the 170 m far plane; heights/colours/offsets stay Unreal's |
| aurora glow | energies `3.2/2.6/2.4`, volumetric fog `.4` | arena-scale conversion of Unreal 24000/19000/18000 cd |

## Follow-ups delivered (owner go-ahead, 2026-12-16)

The owner read the review personally and authorized both visual follow-ups plus push + PR
(overriding the brief's no-push/PR/merge rule for this lane).

- `games/ice-run-godot/shaders/ice.gdshader`: two new presentation-only uniforms,
  `fjord_mode` and `aurora_mode` (default 0.0; no sim, scoring or replay path touched).
  - **Fjord sea ice**: the tidewater stays deep under the whole 640×300 sheet (no radial
    shoaling, which previously left far ice reading as matte shallow bed), sapphire sea-water
    absorption over a basalt-silt floor, wind-scoured snow instead of the tarn's continuous
    mantle, cool snow tint, a low Arctic sun glint, and no methane columns (sea ice traps brine).
  - **Aurora night ice**: the lake now runs the black-ice branch (`river_mode` 1, `aurora_mode` 1,
    tarn 0) over a 2 m boreal basin with cold dark silt, near-black water, a static emerald/violet
    aurora sheen at grazing angles, and no sun glint — the high camera now reads the same black
    glass as the ice-level view.
- `games/ice-run-godot/scripts/arena.gd`: sets the two uniforms per venue; aurora joins
  `on_natural_ice`, `river_mode`, and the .08 tracing strength; `river_depth` 2.0 for the lake.
- Tests: both headless tests now also assert the shader uniforms exist, arena wires them, and the
  probe reports the live ice parameters (fjord {river 1, tarn 1, fjord 1, aurora 0, depth 3.4};
  aurora {river 1, tarn 0, fjord 0, aurora 1, depth 2}).
- All four stills re-captured and reviewed: fjord high view is dark sea ice with pressure cracks
  and scoured snow patches; aurora high view is black glass with aurora sheen; ice-level views
  keep their reflections, the fjord gains a sun-glint path.
- Verification after the follow-ups: Godot suite **147 tests, 147 pass, 0 fail, 0 skipped**;
  smoke 6/6 `_PASS`; Ice Lab 1345 tests / 1344 pass / 0 fail (1 known TODO); replay
  `{"verified":true,"ticks":240}`; `prepare.mjs --engine-only` ok.

Additional AUTHORED numbers (commented in ice.gdshader / arena.gd):

| Where | Value | Why |
|---|---|---|
| fjord sea floor | silt `vec3(.05,.07,.09)` at mix `.8` | basalt silt, not river gravel |
| fjord water | absorb `vec3(.95,.38,.26)`, deep `vec3(.004,.030,.052)` | sapphire tidewater |
| fjord sun | dir `vec3(.50,.28,.82)`, glint colour `vec3(1.0,.94,.82)` | low Arctic sun matching key (−16,−34) |
| aurora lake bed | silt `vec3(.10,.12,.14)` at mix `.6` | cold boreal silt |
| aurora water | absorb `vec3(.9,.55,.4)`, deep `vec3(.004,.010,.016)` | midnight black water |
| aurora sheen | emerald `vec3(.24,.96,.77)` / violet `vec3(.54,.49,1.0)`, spatial freq `.05/.04`, strength `.12` | static curtain glow on the ice (no TIME term: photosensitivity-safe) |
| aurora depth | `river_depth` 2.0 | AUTHORED boreal lake depth (Unreal sets none) |

## Decisions

- **2026-12-16, owner: keep the aurora curtains static at phase 0.** Unreal animates them per
  frame (`UpdateSpecialVenue`); Godot motion would need a per-frame rebuild or a shader and is
  deferred. The scenery stays as delivered in `adf0492`.

## Open questions for the owner

None remaining from the first delivery: both visual follow-ups (dedicated fjord sea-ice look,
aurora high-camera brightness) were implemented under the owner's 2026-12-16 go-ahead — see
"Follow-ups delivered" above.

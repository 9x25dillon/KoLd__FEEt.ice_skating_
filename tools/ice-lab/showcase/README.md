# EDGEWORK — One-Click Presentation Showcase

A zero-install, broadcast-styled browser entry point built directly on top of the real
120 Hz `sim/solver.ts` blade–ice engine, `game/elementstats.ts` telemetry cards,
`sim/score.ts` ISU tables, and `sim/spinLevel.ts` spin-level tracker.

Nothing is pre-baked or faked: the showcase runs live 120 Hz physics on frame 1 and lets any
visitor watch or take control with a single click using keyboard, mouse/touch controls, or a
USB/Xbox gamepad.

## Run locally (one command)

From the repository root (Node 24.19+ or 26, zero npm packages to install):

```sh
npm run start:showcase
```

Opens at **http://localhost:8123/showcase/**.

## Static deployment (GitHub Pages)

`node tools/ice-lab/app/build.mjs` builds `tools/ice-lab/build/showcase/` alongside `/game/`
and `/app/`, and sets `build/index.html` to open `./showcase/` first (with direct links to
the full browser game and Ice Lab physics instrument).

## What is included

1. **01 · Carve & Trace:** live figure-eight edge carving showing outside (blue) vs inside (coral)
   blade traces and equilibrium lean balance.
2. **02 · Triple Toe Loop (3T):** deterministic no-jump-button takeoff from a right back outside
   edge with slow-motion (`0.25×` / `0.5×` / `1×`), live broadcast element card, and ISU Base Value + GOE.
3. **03 · Spin & Inertia:** upright-to-sit spin demonstrating conservation of angular momentum as
   pulling the arms in lowers `I_z` and raises `rev/s`, with live spin-level detection.
4. **04 · Free Skate:** immediate open-ice sandbox with one-click switching between **Blade Explorer**
   (assisted) and **Simulation** (manual two-blade control).

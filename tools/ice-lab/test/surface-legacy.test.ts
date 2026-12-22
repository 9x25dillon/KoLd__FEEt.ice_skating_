// Legacy surface debt, pinned (owner, 2026-12-21, D2 item 1): the floating
// rink's precessing tilt (rinkTilt, game/floating.ts) and the lab's crown/bowl
// relief (rinkRelief, app/lab.ts) are figure-side slopes that do NOT go through
// sim/surface.ts. They keep their along-travel pull exactly as before D2;
// moving them is a separate, owner-approved figure-side change, never a Serac
// side effect. And D2b's curvature term is a no-op where the ice does not
// curve or nothing moves.
//
// The digests below were produced by running test/surface-scenarios.ts against
// git-archived trees (2026-12-21):
//   LEGACY  on 8ae029c, the parent of D2 (dcc37e5): before any surface code.
//           The same digests also came out of dcc37e5 itself.
//   PARITY  on dcc37e5 (D2, solver /40), the observability field
//           bodyCarveNeed left out (it is not physics).
// To re-derive one: git archive <rev> tools/ice-lab | tar -x -C <dir>, then
// call the scenario with that tree's modules.
//
// Re-derived 2026-12-22 (containment): the first pins were recorded on
// CachyOS's /usr/bin/node, whose Math.sin rounds differently in the last bit
// from the official Node build CI runs. The scenario's pad input called
// Math.sin, so CI got other digests (floating rink under Simulation, lab relief
// under the public setup) while the solver itself agreed bit for bit. The
// inputs are now exact arithmetic (wave() in surface-scenarios.ts), and every
// digest below came out identical from 8ae029c, dcc37e5, a103369 and the
// containment tree, on both CachyOS Node 26.15.0 and official Node 26.15.0.
// The no-op claims stand as before: each tree gives the same digests.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createState, step } from "../sim/solver.ts";
import { replayDigest } from "../sim/replay.ts";
import { NEUTRAL_INPUT } from "../sim/types.ts";
import { PRESETS, RINKS } from "../sim/params.ts";
import { setupParams } from "../game/setups.ts";
import { floatingParams } from "../game/floating.ts";
import { floatingRink, labRelief, d2Parity, crossLetGo, wave, type Mods } from "./surface-scenarios.ts";
import { readFileSync } from "node:fs";

const M: Mods = { createState, step, replayDigest, NEUTRAL_INPUT, setupParams, floatingParams, PRESETS, RINKS };

const LEGACY = {
  floatingRink: { simulation: 2793905442, explorer: 1637510152 },
  labRelief: { public: 2910910694, barn: 2964868577 },
};
const PARITY = { planeBank: 4135159236, coneFromRest: 3085577489 };
// On a103369 (D2b, solver /41), before closure C3 made the let-go radius one function.
const LET_GO = { bank: 858623557 };

test("the floating rink's tilt, over one whole precession, skates as it did before any surface code", () => {
  assert.deepEqual(floatingRink(M), LEGACY.floatingRink);
});

test("the lab's crown and bowl relief skate as they did before any surface code", () => {
  assert.deepEqual(labRelief(M), LEGACY.labRelief);
});

test("curved-ice D2b reads as D2 where the ice does not curve (a plane bank) or nothing moves (from rest)", () => {
  assert.deepEqual(d2Parity(M), PARITY);
});

test("a crossover letting go on a bank, the push and the slope both helping, opens as it did before closure C3", () => {
  assert.deepEqual(crossLetGo(M), LET_GO);
});

test("the pinned scenarios call no libm: a pin must come out the same on every Node build", () => {
  const src = readFileSync(new URL("./surface-scenarios.ts", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  const raw = src.match(/Math\.(sin|cos|tan|asin|acos|atan2?|exp|expm1|log1p|log2|log10|log|pow|hypot|cbrt|sinh|cosh|tanh|asinh|acosh|atanh)\b/g) ?? [];
  assert.deepEqual(raw, []);
  assert.ok(!/\*\*/.test(src), "the ** operator is pow");
  // The wave is smooth and bounded: zero at the ends, ±1 at the quarter points.
  assert.equal(wave(0, 565), 0);
  assert.equal(wave(400, 400), 0);
  assert.equal(wave(100, 400), 1);
  assert.equal(wave(300, 400), -1);
});

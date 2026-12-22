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
//           Uses sim/math.ts sin() in input() because raw Math.sin() diverged
//           between local CachyOS and ubuntu-latest CI (PR #260 main failure).
//   PARITY  on dcc37e5 (D2, solver /40), the observability field
//           bodyCarveNeed left out (it is not physics); uses sim/math.ts sin()
//           in input() like LEGACY.
// To re-derive one: git archive <rev> tools/ice-lab | tar -x -C <dir>, then
// call the scenario with that tree's modules.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createState, step } from "../sim/solver.ts";
import { replayDigest } from "../sim/replay.ts";
import { NEUTRAL_INPUT } from "../sim/types.ts";
import { PRESETS, RINKS } from "../sim/params.ts";
import { sin } from "../sim/math.ts";
import { setupParams } from "../game/setups.ts";
import { floatingParams } from "../game/floating.ts";
import { floatingRink, labRelief, d2Parity, crossLetGo, type Mods } from "./surface-scenarios.ts";

const M: Mods = { createState, step, replayDigest, NEUTRAL_INPUT, setupParams, floatingParams, PRESETS, RINKS, sin };

const LEGACY = {
  floatingRink: { simulation: 3810240044, explorer: 3955597047 },
  labRelief: { public: 229348992, barn: 1589968702 },
};
const PARITY = { planeBank: 3780874695, coneFromRest: 3085577489 };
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

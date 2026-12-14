// tools/ice-lab/test/carvefeel.test.ts — verifies the 30-second Figure-Eight
// Carving Feel Test geometry, scoring, and continuous sensory feedback channels.

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { PRESETS, SIM_DT } from "../sim/params.ts";
import { createState, step } from "../sim/solver.ts";
import { NEUTRAL_INPUT } from "../sim/types.ts";
import { JUMP_PHASE } from "../sim/jump.ts";
import {
  CARVE_CENTRES,
  CARVE_FEEL_SECONDS,
  CARVE_RADIUS,
  FigureEightChallenge,
  figureEightDeviation,
  patchTierRecommendation,
  sensoryFeedback,
} from "../game/carvefeel.ts";

test("figure-eight circles sit inside rink bounds and touch cleanly at (0,0) and (0,12)", () => {
  assert.equal(CARVE_FEEL_SECONDS, 30);
  assert.equal(CARVE_RADIUS, 6);
  // Start (0,0) lies on lower circle (0,6); crossing (0,12) lies on both circles.
  assert.ok(figureEightDeviation(0, 0) < 1e-9);
  assert.ok(figureEightDeviation(0, 12) < 1e-9);
  assert.ok(figureEightDeviation(0, 24) < 1e-9);
  // Both circles stay well inside rink y in [-10, 46] and x in [-28, 28].
  for (const c of CARVE_CENTRES) {
    assert.ok(c.y - CARVE_RADIUS >= 0);
    assert.ok(c.y + CARVE_RADIUS <= 30);
  }
  assert.equal(patchTierRecommendation(0.20), "Senior");
  assert.equal(patchTierRecommendation(0.60), "Novice");
  assert.equal(patchTierRecommendation(1.20), "Club");
});

test("FigureEightChallenge counts down 30 s and tracks clean LFO carving", () => {
  const p = { ...PRESETS.responsive, jumpMode: 0, movesMode: 0 };
  const s = createState(p, 4.5, 0);
  const ch = new FigureEightChallenge(s);
  const events = [];

  // Three seconds on a left lean (lean + = left, weight 0 = all left foot). The sim rate-limits
  // lean, so the first second is mostly the lean building; by three the blade is carving LFO
  // round lobe 1 (measured 2026-12-13: progress 0.13, edgeShare 0.89, no falls).
  for (let i = 0; i < 360; i++) {
    events.length = 0;
    step(s, { ...NEUTRAL_INPUT, lean: 0.32, weight: 0 }, p, SIM_DT, events);
    ch.sample(s, SIM_DT);
  }
  const snap = ch.snapshot(s);
  assert.ok(snap.seconds > 26.9 && snap.seconds < 27.1);
  assert.equal(snap.requiredEdge, "LFO");
  assert.ok(snap.progress > 0.05);
  assert.ok(snap.edgeShare > 0.5);
  assert.equal(snap.falls, 0);
});

test("sensoryFeedback reports knee load, takeoff pop, weight shift, and pre-skid chatter", () => {
  const p = { ...PRESETS.responsive, jumpMode: 2, movesMode: 0 };
  const s = createState(p, 5.0, 0);
  const events = [];

  // Deep left outside edge (lean + = left, weight 0 = all left foot) -> left weightShift, outside edge, non-zero bite rumble.
  for (let i = 0; i < 60; i++) {
    events.length = 0;
    step(s, { ...NEUTRAL_INPUT, lean: 0.45, weight: 0, knee: 0.7 }, p, SIM_DT, events);
  }
  const carved = sensoryFeedback(s, p, JUMP_PHASE.None);
  assert.ok(carved.weightShift < -0.5);
  assert.equal(carved.edgeState, "outside");
  assert.ok(carved.edgeDepth > 0.2);
  assert.ok(carved.kneeLoad > 0.5);
  assert.ok(carved.rumbleWeak > 0);
  assert.ok(carved.rumbleStrong > 0);

  // Simulated takeoff transition triggers crisp takeoffPop and strong impulse rumble.
  const airState = { ...s, jump: { ...s.jump, phase: JUMP_PHASE.Air } };
  const popped = sensoryFeedback(airState, p, JUMP_PHASE.Load);
  assert.equal(popped.takeoffPop, 1);
  assert.equal(popped.edgeState, "air");
  assert.ok(popped.rumbleStrong >= 0.8);
});

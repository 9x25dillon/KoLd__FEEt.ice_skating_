// Unit tests for the boost controller and its param layers (game/boost.ts).
// Uses exact arithmetic and sim/math.ts only (never libm Math.sin/cos/tan).
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { PRESETS, SIM_DT } from "../sim/params.ts";
import { createState } from "../sim/solver.ts";
import { NEUTRAL_INPUT } from "../sim/types.ts";
import { effectiveRocker } from "../sim/blade.ts";
import { tan } from "../sim/math.ts";
import { GAME_PARAMS } from "../game/controls.ts";
import {
  BOOST_ATTACK,
  BOOST_RELEASE,
  BOOST_TAP,
  EFFORT,
  FLUID,
  FLOW_IN,
  FLOW_OUT,
  NO_HELP,
  Boost,
  boostHelp,
  boostLevelOf,
  boostParams,
  edgeHold,
} from "../game/boost.ts";

const tickFor = (b: Boost, held: boolean, seconds: number, s = createState(GAME_PARAMS)): void => {
  const n = Math.round(seconds / SIM_DT);
  for (let i = 0; i < n; i++) b.press(held, s);
};

test("boostHelp maps setups and tiers cleanly, with minimal setups receiving no help", () => {
  assert.deepEqual(boostHelp({ easy: true, beginner: false, tier: "senior", minimal: true }), { guide: 1, flow: 1 });
  assert.deepEqual(boostHelp({ easy: false, beginner: true, tier: "senior", minimal: false }), { guide: 1, flow: 1 });
  assert.deepEqual(boostHelp({ easy: false, beginner: false, tier: "club", minimal: true }), NO_HELP);
  assert.deepEqual(boostHelp({ easy: false, beginner: false, tier: "senior", minimal: false }), { guide: 0.4, flow: 0 });
  assert.deepEqual(boostHelp({ easy: false, beginner: false, tier: "club", minimal: false }), { guide: 1, flow: 1 });
  assert.deepEqual(boostHelp({ easy: false, beginner: false, tier: "novice", minimal: false }), { guide: 0.85, flow: 1 });
});

test("boostParams returns the exact input object when inactive", () => {
  const base = { ...GAME_PARAMS };
  assert.equal(boostParams(base, 0, 0, false), base);
});

test("boostParams applies effort multipliers up to their caps and respects armsWhipMode sharpness gate", () => {
  const withoutWhip = { ...GAME_PARAMS, armsWhipMode: 0 };
  const pNoWhip = boostParams(withoutWhip, 1, 0, false);
  assert.equal(pNoWhip.sharpness, withoutWhip.sharpness, "sharpness stays untouched when armsWhipMode < 1");
  assert.ok(pNoWhip.strokePower > withoutWhip.strokePower);
  assert.ok(pNoWhip.strokePower <= Math.max(withoutWhip.strokePower, EFFORT.strokePower.most));
  assert.ok(pNoWhip.jumpImpulse <= Math.max(withoutWhip.jumpImpulse, EFFORT.jumpImpulse.most));
  assert.ok(pNoWhip.jumpWhip <= Math.max(withoutWhip.jumpWhip, EFFORT.jumpWhip.most));
  assert.ok(pNoWhip.inertiaPullRate <= Math.max(withoutWhip.inertiaPullRate, EFFORT.inertiaPullRate.most));
  assert.ok(pNoWhip.spinDecay < withoutWhip.spinDecay);

  const withWhip = { ...GAME_PARAMS, armsWhipMode: 1, sharpness: 1 };
  const pWhip = boostParams(withWhip, 1, 0, false);
  assert.equal(pWhip.sharpness, EFFORT.sharpness.most);
});

test("boostParams flow eases only toward easier values and guided zeroes jumpAssist", () => {
  const hard = { ...PRESETS.simulation, controlLatency: 0.12, landingShock: 0.9, fallError: 0.2, muGlide: 0.01, jumpAssist: 0.6 };
  const eased = boostParams(hard, 0, 1, true);
  // A full ease is still a lerp, so it lands a rounding step from the target: 0.12 to 0.02 gives 0.020000000000000004.
  const near = (got: number, want: number, name: string) => assert.ok(Math.abs(got - want) < 1e-12, `${name}: ${got}, wanted ${want}`);
  near(eased.controlLatency, Math.min(hard.controlLatency, FLUID.controlLatency), "controlLatency");
  near(eased.landingShock, Math.min(hard.landingShock, FLUID.landingShock), "landingShock");
  near(eased.fallError, Math.max(hard.fallError, FLUID.fallError), "fallError");
  near(eased.muGlide, Math.min(hard.muGlide, FLUID.muGlide), "muGlide");
  assert.equal(eased.jumpAssist, 0);

  const alreadyEasier = { ...hard, controlLatency: 0.005, fallError: 0.95 };
  const kept = boostParams(alreadyEasier, 0, 1, false);
  assert.equal(kept.controlLatency, 0.005, "never makes controlLatency harder");
  assert.equal(kept.fallError, 0.95, "never makes fallError harder");
});

test("edgeHold matches solver.ts pivotGrip capacity formula", () => {
  const s = createState(GAME_PARAMS);
  s.blade[0].inContact = true;
  s.blade[0].normalLoad = 620;
  s.blade[0].tilt = 0.28;
  s.blade[0].contactS = 0.04;
  s.blade[0].biteCapacity = 1.15;
  s.blade[1].inContact = true;
  s.blade[1].normalLoad = 180;
  s.blade[1].tilt = -0.15;
  s.blade[1].contactS = -0.02;
  s.blade[1].biteCapacity = 0.85;
  const p = { ...GAME_PARAMS };
  let expected = 0;
  for (const b of s.blade) {
    if (!b.inContact) continue;
    const area = p.contactDepth * p.rutWidth * (b.normalLoad / p.rutLoad);
    const depth = Math.max(area / p.rutWidth, Math.sqrt(2 * area * Math.abs(tan(b.tilt))));
    const chord = 2 * Math.sqrt(2 * effectiveRocker(b.contactS, p) * depth);
    expected += b.biteCapacity * chord / 4;
  }
  assert.equal(edgeHold(s, p), expected);
});

test("Boost supports tap-latch, second-tap release, and hold ramp timing", () => {
  const s = createState(GAME_PARAMS);
  const b = new Boost();
  b.help = { guide: 1, flow: 1 };

  // Quick tap latches on.
  tickFor(b, true, BOOST_TAP * 0.5, s);
  b.press(false, s);
  assert.equal(b.latched, true);

  // Stays latched and ramps level & flow to 1.
  tickFor(b, false, Math.max(BOOST_ATTACK, FLOW_IN) + 0.1, s);
  assert.equal(b.level, 1);
  assert.equal(b.flow, 1);

  // Second press clears latch without re-latching on release.
  b.press(true, s);
  b.press(false, s);
  assert.equal(b.latched, false);

  tickFor(b, false, BOOST_RELEASE + 0.05, s);
  assert.equal(b.level, 0);
  tickFor(b, false, FLOW_OUT + 0.1, s);
  assert.equal(b.flow, 0);
});

test("Boost stops and requires a fresh press when breath is spent", () => {
  const s = createState(GAME_PARAMS);
  const b = new Boost();
  b.breath.reserve = 0;
  b.breath.spent = true;
  tickFor(b, true, 0.25, s);
  assert.equal(b.latched, false);
  assert.equal(b.level, 0);

  // Even if breath recovers while still held, button must be released once.
  b.breath.reserve = 1;
  b.breath.spent = false;
  tickFor(b, true, 0.25, s);
  assert.equal(b.level, 0);

  b.press(false, s);
  tickFor(b, true, BOOST_ATTACK + 0.05, s);
  assert.equal(b.level, 1);
});

test("boostLevelOf recovers the quantized boost level from recorded params", () => {
  const base = { ...GAME_PARAMS };
  assert.equal(boostLevelOf(base, base), 0);
  const half = boostParams(base, 0.5, 0, false);
  assert.equal(boostLevelOf(half, base), 0.5);
  const full = boostParams(base, 1, 0, false);
  assert.equal(boostLevelOf(full, base), 1);
});

test("Boost reset clears latch, level, flow, and breath state", () => {
  const s = createState(GAME_PARAMS);
  const b = new Boost();
  b.help = { guide: 1, flow: 1 };
  b.breath.reserve = 0.2;
  b.breath.spent = true;
  b.latched = true;
  b.level = 0.8;
  b.flow = 0.6;
  b.reset();
  assert.equal(b.breath.reserve, 1);
  assert.equal(b.breath.spent, false);
  assert.equal(b.latched, false);
  assert.equal(b.level, 0);
  assert.equal(b.flow, 0);
  assert.deepEqual(b.shape(NEUTRAL_INPUT, s, GAME_PARAMS), NEUTRAL_INPUT);
});

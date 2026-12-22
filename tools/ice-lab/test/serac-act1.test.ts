// The Act I generator (D1, 2026-12-21): what it generates keeps to the owner's
// locked envelope, its banks solve the D2b balance, its LUT is the exact
// clothoid-blend geometry. Act I v1 itself is quarantined evidence (containment,
// 2026-12-22): no golden test regenerates it, because its bytes came from
// CachyOS Node's Math and do not regenerate on the official build CI runs; its
// bytes are checked against the registry hash in serac-tracks.test.ts.

import { test } from "node:test";
import assert from "node:assert/strict";
import { ACT1, balancedBank, trackBank, fallLineSurface, generateAct1, gradeAt, iceCurvature } from "../game/serac-act1.ts";
import { validateSurface } from "../sim/surface.ts";
import { act1Audit, ACT1_SEED } from "../bench/serac-act1.ts";

const DEG = Math.PI / 180;
const audit = act1Audit();
const { track } = audit;

test("the generator repeats itself within a run: the same seed gives the same track", () => {
  assert.equal(track.seed, ACT1_SEED);
  assert.equal(JSON.stringify(generateAct1(ACT1_SEED).track), audit.json, "the generator is not deterministic");
});

test("Act I keeps to the locked envelope: radii 30–43 m, a straight launch to 10 m and 5 m/s, banks 0–10°", () => {
  assert.deepEqual(audit.problems, []);
  assert.ok(track.turns.length >= 3, `${track.turns.length} turns`);
  assert.ok(track.launchAt >= ACT1.launchMin);
  for (const t of track.turns) {
    assert.ok(t.radius >= 30 && t.radius <= 43, `turn ${t.index}: ${t.radius}`);
    assert.ok(t.from >= track.launchAt && t.entryGlide >= 5, `turn ${t.index}: from ${t.from}, glide ${t.entryGlide}`);
    assert.ok(t.bank >= 0 && t.bank <= 10, `turn ${t.index}: bank ${t.bank}`);
  }
  // No curvature at all before the launch point, nor anywhere tighter than 30 m.
  for (const smp of track.lut) {
    if (smp.s < track.launchAt) assert.equal(smp.kappa, 0, `curved at s ${smp.s}`);
    assert.ok(Math.abs(smp.kappa) <= 1 / 30 + 1e-12, `s ${smp.s}: radius ${1 / Math.abs(smp.kappa)}`);
  }
  // The approved Act I: 250 m of track, about 26 m of drop, grade 5° → 7°.
  const last = track.lut[track.lut.length - 1];
  assert.ok(Math.abs(last.s - 250) < 1e-9);
  assert.ok(Math.abs(-last.z - 26) < 0.5, `drop ${-last.z}`);
  assert.ok(Math.abs(track.lut[0].grade - 5 * DEG) < 1e-12 && Math.abs(last.grade - 7 * DEG) < 1e-12);
});

test("gate (d): no turn is tighter than the race blade's carve limit", () => {
  for (const a of audit.gateD) {
    assert.equal(a.violations.length, 0);
    assert.ok(a.minRadius >= a.carveLimit);
  }
});

test("banks solve the D2b balance β = φ − asin(ρ cos β / r), not T4's explicit form", () => {
  const g = 9.81, rho = 22;
  for (const [v, r] of [[18, 30], [18, 43], [15, 36], [12, 40], [24, 40]] as const) {
    const b = balancedBank(v, r, rho, g), phi = Math.atan2(v * v, g * r);
    assert.ok(Math.abs(b - (phi - Math.asin(rho * Math.cos(b) / r))) < 1e-12, `${v} m/s r ${r}: residual`);
    // The same balance from D2b's side: v² = g r (tan β + tan τ) / (1 − tan τ tan β), sin τ = ρ cos β / r.
    const tau = Math.asin(rho * Math.cos(b) / r);
    const v2 = g * r * (Math.tan(b) + Math.tan(tau)) / (1 - Math.tan(tau) * Math.tan(b));
    assert.ok(Math.abs(v2 - v * v) < 1e-9 * v * v, `${v} m/s r ${r}: v² ${v2}`);
    // And it is not T4's φ − asin(ρ / r), which ignores the unrolled radius (they part where the bank is real).
    if (Math.abs(b) > 2 * DEG) assert.ok(Math.abs(b - (phi - Math.asin(rho / r))) > 1e-3, `${v} m/s r ${r}: reads as T4`);
  }
  // The built bank is the balanced one, never off-camber, never past 10°.
  assert.equal(trackBank(5, 40, rho, g), 0);
  assert.equal(trackBank(40, 30, rho, g), 10 * DEG);
  for (const t of track.turns) assert.ok(Math.abs(t.bankAtCap - balancedBank(18, t.radius, rho, g) / DEG) < 1e-12);
});

test("the LUT is the exact clothoid blend: arcs at their radius to the bit, curvature continuous, in-plane curvature unrolled", () => {
  let maxJump = 0;
  for (let k = 1; k < track.lut.length; k++) maxJump = Math.max(maxJump, Math.abs(track.lut[k].kappa - track.lut[k - 1].kappa));
  // A spiral of L m ramps 1/r over L: per 0.5 m sample, at most 0.5 / (r L) for the tightest turn and shortest spiral.
  // The spiral each turn should have (min(8 m, half the turn)), not the one the design reports.
  const ramp = Math.max(...track.turns.map((t) => 0.5 / (t.radius * Math.min(ACT1.spiral, 0.5 * t.radius * t.degrees * DEG))));
  assert.ok(maxJump <= ramp + 1e-12, `curvature jumps ${maxJump} per sample (ramp ${ramp})`);
  for (const t of audit.gen.design.turns) {
    const arc = audit.gen.design.pieces.find((p) => p.turn === t.index && p.kind === "arc")!;
    assert.equal(Math.abs(arc.k0), 1 / t.radius);
  }
  for (const smp of track.lut) assert.equal(smp.kappaIce, smp.kappa * Math.cos(smp.bank));
  // Every Act I bank is 0°, so check the unrolling where it bites: r 30 m on 8° reads 30 / cos 8° in the ice's plane.
  assert.ok(Math.abs(1 / iceCurvature(1 / 30, 8 * DEG) - 30 / Math.cos(8 * DEG)) < 1e-12);
});

test("the spline decision is on record: Catmull-Rom at 3 m misses the 0.5% rule, so the centreline is the clothoid blend", () => {
  assert.equal(track.representation, "clothoid-blend");
  assert.equal(track.splineCheck.controlSpacing, 3);
  assert.ok(track.splineCheck.lineArcWorst > ACT1.splineTolerance && track.splineCheck.clothoidWorst > ACT1.splineTolerance);
});

test("the fall line Act I's speeds were measured on is a valid surface, its curvature stated", () => {
  validateSurface(fallLineSurface(), [{ x: 20, y: 0 }, { x: 125, y: 3 }, { x: 230, y: -2 }]);
  assert.ok(Math.abs(Math.atan(-fallLineSurface().gradient({ x: 125, y: 0 }).x) - gradeAt(125)) < 1e-12);
});

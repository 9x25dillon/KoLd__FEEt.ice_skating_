// The Serac Descent corridor LUT (game/serac-corridor.ts, T3) and the turn
// physics its gates read (T4). Synthetic tracks only: no Act I planform has
// been approved yet.
//
// Tolerances, locked from the measured baseline (2026-12-21, docs §6.7):
//   placement   every sample's arc length, re-measured by an independent dense
//               chord sum, within 1e-6 m of its nominal s. Measured worst:
//               5.5e-8 m, the reference's own resolution. Timing needs far less
//               than this: the photo finish is ±0.001 s, 18 mm at 18 m/s.
//   chord       consecutive samples sit a chord, not an arc, apart: the deficit
//               is geometry, spacing³ / (24 r²). Locked at 1.25x that floor;
//               measured 0.91-0.95x.

import { strict as assert } from "node:assert";
import { test } from "node:test";

import {
  buildCorridor, lutError, auditRadii, balanceLean, requiredBank, flatBalancedRadius,
} from "../game/serac-corridor.ts";
import type { ControlPoint } from "../game/serac-corridor.ts";
import { DEFAULT_PARAMS } from "../sim/params.ts";
import { RACE_ROCKER } from "../game/serac.ts";

const DEG = Math.PI / 180;
const G = DEFAULT_PARAMS.gravity;

const straight = (): ControlPoint[] =>
  Array.from({ length: 11 }, (_, i) => ({ x: i * 25, y: 0, z: -i * 25 * Math.tan(6 * DEG) }));
function arc(r: number, spacing = 12, turn = 0.75): ControlPoint[] {
  const n = Math.ceil(2 * Math.PI * r / spacing);
  return Array.from({ length: Math.floor(n * turn) + 1 }, (_, i) => {
    const a = 2 * Math.PI * i / n;
    return { x: r * Math.sin(a), y: r - r * Math.cos(a), z: -i };
  });
}
const sine = (): ControlPoint[] =>
  Array.from({ length: 21 }, (_, i) => ({ x: i * 12.5, y: 8 * Math.sin(2 * Math.PI * i * 12.5 / 125), z: -i * 12.5 * 0.104 }));
const minRadius = (c: ReturnType<typeof buildCorridor>): number =>
  Math.min(...c.lut.map(s => (Math.abs(s.kappa) > 1e-12 ? 1 / Math.abs(s.kappa) : Infinity)));

test("a straight sloped corridor: exact length, zero curvature, the grade it was built with", () => {
  const c = buildCorridor(straight());
  assert.ok(Math.abs(c.length - 250 / Math.cos(6 * DEG)) < 1e-9, `length ${c.length}`);
  for (const s of c.lut) {
    assert.ok(Math.abs(s.kappa) < 1e-12);
    assert.ok(Math.abs(s.grade - 6 * DEG) < 1e-12);
  }
});

test("curvature is true: a densely drawn 60 m circle reads 60 m within 0.5% away from its ends", () => {
  // 2 m control spacing: measured 59.95-60.03 m. (At the doc's 12 m chicane
  // density uniform Catmull-Rom ripples 58.3-60.9 m between knots: §6.7.)
  const r = 60, n = Math.ceil(2 * Math.PI * r / 2);
  const pts = Array.from({ length: n + 1 }, (_, i) => {
    const a = 2 * Math.PI * i / n;
    return { x: r * Math.sin(a), y: r - r * Math.cos(a), z: 0 };
  });
  const c = buildCorridor(pts);
  for (const smp of c.lut) {
    if (smp.s < 30 || smp.s > c.length - 30) continue;
    const rad = 1 / Math.abs(smp.kappa);
    assert.ok(Math.abs(rad - r) / r < 0.005, `radius ${rad.toFixed(3)} m at s ${smp.s}`);
  }
});

test("the LUT sits at exact 0.5 m steps of arc length, end to end", () => {
  for (const pts of [straight(), arc(25), arc(60), sine()]) {
    const c = buildCorridor(pts);
    c.lut.forEach((s, k) => assert.equal(s.s, k * 0.5));
    assert.ok(c.lut[c.lut.length - 1].s <= c.length && c.length - c.lut[c.lut.length - 1].s < 0.5);
  }
});

test("LUT error against the spline is inside the locked tolerances", () => {
  for (const [name, pts] of [["straight", straight()], ["arc 25", arc(25)], ["arc 30", arc(30)], ["arc 60", arc(60)], ["sine", sine()]] as const) {
    const c = buildCorridor(pts);
    const e = lutError(c);
    assert.ok(e.maxArcPlacement < 1e-6, `${name}: placement ${e.maxArcPlacement} m`);
    const floor = Math.pow(c.spacing, 3) / (24 * Math.pow(minRadius(c), 2));
    assert.ok(e.maxChordDeficit <= 1.25 * floor + 1e-12, `${name}: chord deficit ${e.maxChordDeficit} m vs floor ${floor} m`);
  }
});

test("gate (d) audit: turns tighter than rho / sin(tilt_max) are flagged unless tagged a skid feature", () => {
  const tiltMax = DEFAULT_PARAMS.maxLean;
  const carveLimit = RACE_ROCKER / Math.sin(tiltMax);
  assert.ok(Math.abs(carveLimit - 24.33) < 0.01, `carve limit ${carveLimit}`);
  const tight = buildCorridor(arc(16, 8, 0.5));
  const [act] = auditRadii(tight, [{ name: "test", from: 0, to: tight.length }], RACE_ROCKER, tiltMax);
  assert.ok(act.minRadius < carveLimit && act.violations.length > 0, `min ${act.minRadius} m, ${act.violations.length} violations`);
  const [tagged] = auditRadii(tight, [{ name: "test", from: 0, to: tight.length }], RACE_ROCKER, tiltMax,
    [{ from: 0, to: tight.length, why: "designed skid hairpin" }]);
  assert.equal(tagged.violations.length, 0);
  const wide = buildCorridor(sine());
  const [ok] = auditRadii(wide, [{ name: "sine", from: 0, to: wide.length }], RACE_ROCKER, tiltMax);
  assert.equal(ok.violations.length, 0, `sine min radius ${ok.minRadius} m`);
});

test("T4 anchor: rho 22 balances flat at 48.2 deg on 29.5 m at 18 m/s, and nothing balances flat below sqrt(g rho)", () => {
  const r = flatBalancedRadius(18, RACE_ROCKER, G);
  assert.ok(Math.abs(r - 29.50) < 0.01, `flat radius ${r}`);
  assert.ok(Math.abs(balanceLean(18, r, G) / DEG - 48.23) < 0.01, `lean ${balanceLean(18, r, G) / DEG}`);
  assert.ok(Math.abs(requiredBank(18, r, RACE_ROCKER, G)) < 1e-9, "the flat balanced radius needs no bank");
  assert.equal(flatBalancedRadius(Math.sqrt(G * RACE_ROCKER) - 1e-6, RACE_ROCKER, G), Infinity);
});

test("T4 bank table at the provisional 18 m/s cap: wide turns bank in by under 8 deg, tight turns need off-camber", () => {
  let maxBank = -Infinity;
  for (let r = 30; r <= 2000; r += 1) maxBank = Math.max(maxBank, requiredBank(18, r, RACE_ROCKER, G));
  assert.ok(maxBank / DEG > 7 && maxBank / DEG < 8, `max bank ${(maxBank / DEG).toFixed(2)} deg`);
  assert.ok(maxBank < 50 * DEG, "the owner's STOP line");
  assert.ok(requiredBank(18, 25, RACE_ROCKER, G) < 0, "r 25 at 18 m/s needs an off-camber bank: not buildable as a berm");
  assert.ok(Number.isNaN(requiredBank(18, 20, RACE_ROCKER, G)), "below rho the blade cannot carve the turn at all");
});

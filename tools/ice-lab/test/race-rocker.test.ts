// The race blade (Serac Descent, owner decision D0, 2026-12-21): does a long
// speed-skate rocker carve and let go where the geometry says it should?
//
// The downhill race keeps biteC1 at 3.5 and gets its speed range from the
// blade alone: a long-track rocker of rho = 22 m (Bont's long-track rockering
// service grinds 22/23 m; the long-track band is 21-25 m). This file is the
// rig that accepted that choice, committed so the claim stays checked:
//
//   carve   the radius fitted to INTEGRATED positions (three points on the
//           path, as test/carve.test.ts does) is rho / sin(tilt) within 1%,
//           at the tilt the blade actually holds, for tilts 10-48 deg;
//   onset   the lowest speed at which the support blade is in Skid matches
//           skidOnsetSpeed, sqrt(g rho (c0 + c1 sin t) / sin t), within 5%
//           at 30-48 deg.
//
// Onset is checked against the formula at 30-48 deg ONLY. Below 30 deg the sim
// is not compared with the formula: the held-lean probe's blade goes flat
// there (docs/serac-descent-design.md §13), and the test below locks that
// observed behaviour instead.
//
// Every case is deterministic: fixed inputs, no randomness, and the first
// case is run twice and must repeat to the bit.

import { strict as assert } from "node:assert";
import { test } from "node:test";

import { DEFAULT_PARAMS } from "../sim/params.ts";
import type { Params } from "../sim/params.ts";
import { createState, run } from "../sim/solver.ts";
import { NEUTRAL_INPUT, FALL, REGIME } from "../sim/types.ts";
import type { SkatingInput } from "../sim/types.ts";
import { effectiveRocker, skidOnsetSpeed } from "../sim/blade.ts";
import type { Vec2 } from "../sim/math.ts";
import { RACE_ROCKER } from "../game/serac.ts";

const DEG = Math.PI / 180;
/** The race rocker D0 fixed, as game/serac.ts ships it: 22 m, the D1 anchor (48 deg balances near 18 m/s). */
const RACE_RHO = RACE_ROCKER;

/** Strip every dissipative term so the edge can be examined alone. */
function frictionless(over: Partial<Params> = {}): Params {
  return { ...DEFAULT_PARAMS, muGlide: 0, muEdgeGain: 0, cdA: 0, controlLatency: 0, ...over };
}

const holding = (lean: number): SkatingInput => ({ ...NEUTRAL_INPUT, lean, weight: 1 });

/** Radius of the circle through three points. Independent of the solver. */
function circumradius(a: Vec2, b: Vec2, c: Vec2): number {
  const ax = a.x - c.x, ay = a.y - c.y, bx = b.x - c.x, by = b.y - c.y;
  const cross = ax * by - ay * bx;
  if (Math.abs(cross) < 1e-12) return Infinity;
  const la = ax * ax + ay * ay, lb = bx * bx + by * by;
  const ux = (by * la - ay * lb) / (2 * cross);
  const uy = (ax * lb - bx * la) / (2 * cross);
  return Math.sqrt(ux * ux + uy * uy);
}

/** Hold a tilt at the speed that balances it on the blade's own arc, then fit the path. */
function carve(rho: number, deg: number) {
  const p = frictionless({ rocker: rho });
  const t = deg * DEG;
  const vBal = Math.sqrt(p.gravity * (rho / Math.sin(t)) * Math.tan(t));
  const s = createState(p, vBal, t);
  const cmd = t / p.maxLean;
  run(s, holding(cmd), p, 120);
  const pts: Vec2[] = [];
  for (let i = 0; i < 3; i++) { run(s, holding(cmd), p, 30); pts.push({ ...s.pos }); }
  const b = s.blade[1];
  return {
    vBal, fall: s.fallReason, regime: b.regime, pts,
    measured: circumradius(pts[0], pts[1], pts[2]),
    expected: effectiveRocker(b.contactS, p) / Math.abs(Math.sin(b.tilt)),
    rhoEff: effectiveRocker(b.contactS, p),
  };
}

/** Lowest start speed at which the support blade is skidding six ticks in (bisection). */
function measuredOnset(rho: number, deg: number): number {
  const p = frictionless({ rocker: rho });
  const t = deg * DEG, cmd = t / p.maxLean;
  const skids = (v: number): boolean => {
    const s = createState(p, v, t);
    run(s, holding(cmd), p, 6);
    return s.blade[1].regime === REGIME.Skid;
  };
  let lo = 0.5, hi = 80;
  assert.ok(skids(hi), `no skid at ${hi} m/s, ${deg} deg: the bisection has no upper bracket`);
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (skids(m)) hi = m; else lo = m; }
  return hi;
}

test("the race rocker traces rho / sin(tilt) within 1% from 10 to 48 deg", () => {
  for (const rho of [20, RACE_RHO, 25]) {
    for (const deg of [10, 20, 30, 40, 48]) {
      const c = carve(rho, deg);
      assert.equal(c.fall, FALL.None, `fell holding ${deg} deg at ${c.vBal.toFixed(2)} m/s, rho ${rho}`);
      assert.ok(c.regime === REGIME.Edge || c.regime === REGIME.Carve,
        `rho ${rho}, ${deg} deg: support blade in regime ${c.regime}, not on an edge`);
      // The contact stays off the toe, so the radius in play is the race rocker itself.
      assert.ok(Math.abs(c.rhoEff - rho) / rho < 0.01, `rho ${rho}, ${deg} deg: effective rocker ${c.rhoEff.toFixed(3)} m`);
      const err = Math.abs(c.measured - c.expected) / c.expected;
      assert.ok(err < 0.01,
        `rho ${rho}, ${deg} deg: fitted ${c.measured.toFixed(3)} m vs rho/sin(tilt) ${c.expected.toFixed(3)} m (${(err * 100).toFixed(2)}%)`);
    }
  }
});

test("the race rocker carve is deterministic to the bit", () => {
  const a = carve(RACE_RHO, 30), b = carve(RACE_RHO, 30);
  assert.deepEqual(b.pts, a.pts);
});

test("the race rocker lets go at sqrt(g rho (c0 + c1 sin t) / sin t) within 5%, 30-48 deg only", () => {
  const p = frictionless({ rocker: RACE_RHO });
  for (const rho of [20, RACE_RHO, 25]) {
    for (const deg of [30, 40, 48]) {
      const q = frictionless({ rocker: rho });
      const pred = skidOnsetSpeed(deg * DEG, rho, q);
      const meas = measuredOnset(rho, deg);
      const err = Math.abs(meas - pred) / pred;
      assert.ok(err < 0.05,
        `rho ${rho}, ${deg} deg: measured onset ${meas.toFixed(2)} m/s vs predicted ${pred.toFixed(2)} m/s (${(err * 100).toFixed(2)}%)`);
    }
  }
  // The D1 anchor: rho 22 at 48 deg balances just under the 18 m/s cap, and the
  // edge holds well past it. The margin is what gate (a) builds on.
  const t = 48 * DEG;
  const vBal = Math.sqrt(p.gravity * (RACE_RHO / Math.sin(t)) * Math.tan(t));
  assert.ok(vBal > 17.5 && vBal < 18.5, `48 deg on rho 22 balances at ${vBal.toFixed(2)} m/s`);
  assert.ok(measuredOnset(RACE_RHO, 48) > 1.5 * 18, "the 48 deg edge must hold to 1.5x the 18 m/s cap");
});

test("below 30 deg the sim's observed behaviour is locked: the held-lean blade goes flat, not skidding", () => {
  // Observed 2026-12-21 on a 1 m/s grid, 6 ticks per start (design doc §13).
  // The probe holds body LEAN; off balance the blade's own TILT is far smaller
  // and falls with speed until it is under flatThreshold, where the blade is
  // flat (Glide) and carries no lateral demand at all. That, not grip, is why
  // shallow leans "never skid" at speed: the formula assumes the blade holds
  // its tilt, and here it does not. Locked as observed, with the ratios'
  // observed extremes (first skid 1.09-1.12x, last 1.27-1.29x the formula's
  // onset) rounded out to 1.15 and 1.35.
  for (const rho of [20, RACE_RHO, 25]) {
    const p = frictionless({ rocker: rho });
    for (const deg of [10, 15, 20]) {
      const t = deg * DEG, cmd = t / p.maxLean, pred = skidOnsetSpeed(t, rho, p);
      const skidAt: number[] = [];
      for (let v = 1; v <= 80; v++) {
        const s = createState(p, v, t);
        run(s, holding(cmd), p, 6);
        const b = s.blade[1];
        if (b.regime === REGIME.Skid) { skidAt.push(v); continue; }
        if (v >= 1.4 * pred) {
          assert.ok(b.regime === REGIME.Glide && Math.abs(b.tilt) < p.flatThreshold,
            `rho ${rho}, ${deg} deg, ${v} m/s: blade should be flat, tilt ${(b.tilt / DEG).toFixed(2)} deg regime ${b.regime}`);
        }
      }
      if (deg < 20) {
        assert.deepEqual(skidAt, [], `rho ${rho}, ${deg} deg: skids at ${skidAt.join(",")} m/s`);
      } else {
        assert.ok(skidAt.length > 0, `rho ${rho}, 20 deg: the skid band near onset has gone`);
        const first = skidAt[0] / pred, last = skidAt[skidAt.length - 1] / pred;
        assert.ok(first >= 1.0 && first <= 1.15, `rho ${rho}, 20 deg: first skid at ${first.toFixed(3)}x onset`);
        assert.ok(last <= 1.35, `rho ${rho}, 20 deg: last skid at ${last.toFixed(3)}x onset`);
      }
    }
  }
});

test("the figure blade is untouched: DEFAULT_PARAMS keeps its 2.05 m rocker and biteC1 3.5", () => {
  assert.equal(DEFAULT_PARAMS.rocker, 2.05);
  assert.equal(DEFAULT_PARAMS.biteC1, 3.5);
});

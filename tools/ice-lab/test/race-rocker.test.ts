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
//           at the tilt the blade actually holds, for tilts 10-55 deg;
//   onset   the lowest speed at which the support blade is in Skid matches
//           skidOnsetSpeed, sqrt(g rho (c0 + c1 sin t) / sin t), within 5%,
//           holding body LEAN 30-55 deg.
//
// LEAN IS NOT BLADE TILT in the onset probe (found 2026-12-22): at the ~28
// m/s onset speed the blade sits about 20 deg under the held lean, so leans
// of 30-55 deg put the blade at 10-35 deg. The onset case was labelled by
// lean until then; it validated the grip law at blade tilts of 10-28 deg, not
// "30-48 deg". The formula still matched because at c1 3.5 the onset speed
// barely moves with tilt. The carve probe is balanced, and there the blade
// holds the commanded tilt (asserted below).
//
// 48-55 deg BLADE tilt (owner ruling on the Act I v2 lock, 2026-12-22: the
// turning pilot's blade reached 54 deg in ramp transients) is covered by a
// probe that PLACES the blade at the tilt (searching the lean) before asking
// whether it skids:
//   - on the race bite (c1 3.5) the blade cannot be at 48-55 deg above about
//     24 m/s (the lean saturates at maxLean), and below that it holds: no
//     onset at race speeds, up to 1.5x the 18 m/s cap;
//   - with the bite lowered (c1 0.6-1.5, a law check only) the onset comes
//     into reach and lands on the formula at the blade's true tilt.
//
// Onset is checked against the formula at 30-55 deg ONLY. Below 30 deg the sim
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
    vBal, fall: s.fallReason, regime: b.regime, pts, tilt: Math.abs(b.tilt),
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

test("the race rocker traces rho / sin(tilt) within 1% from 10 to 55 deg", () => {
  for (const rho of [20, RACE_RHO, 25]) {
    for (const deg of [10, 20, 30, 40, 48, 50, 52, 54, 55]) {
      const c = carve(rho, deg);
      assert.equal(c.fall, FALL.None, `fell holding ${deg} deg at ${c.vBal.toFixed(2)} m/s, rho ${rho}`);
      // Balanced, the blade is where the label says (observed within 0.6 deg).
      assert.ok(Math.abs(c.tilt - deg * DEG) < 1 * DEG, `rho ${rho}, ${deg} deg: blade at ${(c.tilt / DEG).toFixed(2)} deg`);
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

test("holding LEAN 30-55 deg (blade 10-35 deg), the race rocker lets go at sqrt(g rho (c0 + c1 sin t) / sin t) within 5%", () => {
  const p = frictionless({ rocker: RACE_RHO });
  for (const rho of [20, RACE_RHO, 25]) {
    for (const deg of [30, 40, 48, 50, 52, 54, 55]) {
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

/** The support blade one tick after a start at `v` holding `lean`. */
function bladeAfterTick(p: Params, v: number, lean: number) {
  const s = createState(p, v, lean);
  run(s, holding(lean / p.maxLean), p, 1);
  return s.blade[1];
}

/** The lean that puts the blade at tilt `t` one tick in at `v`, or null when even maxLean leaves it short. */
function placeBlade(p: Params, v: number, t: number): number | null {
  let lo = 0, hi = p.maxLean;
  if (Math.abs(bladeAfterTick(p, v, hi).tilt) < t) return null;
  for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (Math.abs(bladeAfterTick(p, v, m).tilt) < t) lo = m; else hi = m; }
  return hi;
}

/** With the blade placed at `t`: whether it skids at `v` (null: the blade cannot be at `t` at that speed). */
function skidsAtTilt(p: Params, v: number, t: number): boolean | null {
  const lean = placeBlade(p, v, t);
  if (lean === null) return null;
  const b = bladeAfterTick(p, v, lean);
  assert.ok(Math.abs(Math.abs(b.tilt) - t) < 0.01 * DEG, `placed blade at ${(b.tilt / DEG).toFixed(3)} deg, not ${(t / DEG).toFixed(3)}`);
  return b.regime === REGIME.Skid;
}

test("48-55 deg BLADE tilt on the race bite: no onset at race speeds (the owner's stop condition)", () => {
  // Every whole degree, every quarter m/s up to 1.5x the 18 m/s cap: the blade
  // is either unreachable at that tilt (lean saturated) or holding.
  const p = frictionless({ rocker: RACE_RHO });
  for (let deg = 48; deg <= 55; deg++) {
    let reachedTo = 0;
    for (let v = 2; v <= 1.5 * 18; v += 0.25) {
      const r = skidsAtTilt(p, v, deg * DEG);
      if (r === null) continue;
      assert.equal(r, false, `rho 22, blade ${deg} deg: skids at ${v} m/s`);
      reachedTo = v;
    }
    // Observed 2026-12-22: reachable to 23.65-24.85 m/s; the formula's onset is 27.86-27.90.
    assert.ok(reachedTo >= 20 && reachedTo < skidOnsetSpeed(deg * DEG, RACE_RHO, p),
      `rho 22, blade ${deg} deg: reachable to ${reachedTo} m/s`);
  }
});

test("48-55 deg BLADE tilt, bite lowered as a law check: onset lands on the formula at the blade's true tilt", () => {
  for (const c1 of [0.6, 1.0, 1.5]) {
    const q = frictionless({ rocker: RACE_RHO, biteC1: c1 });
    for (const deg of [48, 50, 52, 55]) {
      const t = deg * DEG, pred = skidOnsetSpeed(t, RACE_RHO, q);
      assert.equal(skidsAtTilt(q, 0.9 * pred, t), false, `c1 ${c1}, ${deg} deg: skids at 0.9x the formula`);
      assert.equal(skidsAtTilt(q, 1.1 * pred, t), true, `c1 ${c1}, ${deg} deg: holds at 1.1x the formula`);
      let lo = 0.9 * pred, hi = 1.1 * pred;
      for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (skidsAtTilt(q, m, t)) hi = m; else lo = m; }
      const err = Math.abs(hi - pred) / pred;
      assert.ok(err < 0.01, `c1 ${c1}, blade ${deg} deg: onset ${hi.toFixed(3)} m/s vs formula ${pred.toFixed(3)} (${(err * 100).toFixed(2)}%)`);
    }
  }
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

// Surface-frame gravity (owner decision D2, 2026-12-21; sim/surface.ts).
//
// What is pinned here:
//   1. No surface and a level surface are the same solver to the bit, in every
//      setup and under the race overlay; the committed replay still verifies.
//   2. With no grip, the body's in-plane acceleration IS gravity's in-plane
//      part, -g G / N (magnitude g sin θ, straight downhill), whatever the
//      heading, on both the slip-off and the slip-on paths.
//   3. Within grip: a flat blade whose bite covers the pull holds the traverse
//      (no sideways speed) and the lean settles where the hold balances it,
//      the body vertical (lean from the surface normal = the bank). Where the
//      bite does not cover it, the first tick slides by exactly the excess:
//      m Δv = (m_blade g sin β - bite) dt.
//   4. A balanced carve on a banked turn (a cone, high side outward) matches
//      the gradient-only analytic condition: blade tilt = lean = L at
//      v² = R (g cos β tan L + g sin β), R = ρ / sin L, as close as the same
//      carve on flat ice matches its own (v² = R g tan L).
//   5. A replay recorded before the change (solver ice-lab-f64/39) is refused
//      by name: by parseReplay, and by the race-ghost loader as `simVersion`.
//
// Every test here was mutation-checked when written (see the commit message).

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_PARAMS } from "../sim/params.ts";
import type { Params } from "../sim/params.ts";
import { createState, step, bodyCarveDemand, edgeLetGoRadius } from "../sim/solver.ts";
import { JUMP_PHASE } from "../sim/jump.ts";
import { NEUTRAL_INPUT, FALL, REGIME, EVENT, MOVE } from "../sim/types.ts";
import type { EdgeEvent, SkatingInput } from "../sim/types.ts";
import { planeSurface, bankedTurnSurface, validateSurface, SurfaceRejected, CONE_MIN_RADIUS } from "../sim/surface.ts";
import type { Surface } from "../sim/surface.ts";
import { parseReplay, verifyReplay, REPLAY_SOLVER } from "../sim/replay.ts";
import { SETUPS, setupParams } from "../game/setups.ts";
import { downhillParams } from "../game/serac.ts";
import { makeRaceGhost, parseRaceGhost, RaceGhostRejected } from "../game/serac-ghost.ts";

const D = Math.PI / 180, DT = 1 / 120;
const FIXTURE = readFileSync(new URL("./fixtures/replay-v1.json", import.meta.url), "utf8");
const lossless = (p: Params): Params => ({ ...p, muGlide: 0, muEdgeGain: 0, cdA: 0, controlLatency: 0 });
const allParams = (): [string, Params][] => [
  ["default", DEFAULT_PARAMS], ["default+race", downhillParams(DEFAULT_PARAMS)],
  ...SETUPS.flatMap(({ id }) => [[id, setupParams(id)], [`${id}+race`, downhillParams(setupParams(id))]] as [string, Params][]),
];

test("a level surface is no surface at all, to the bit, in every setup; the fixture verifies over one", () => {
  for (const [name, p] of allParams()) {
    const go = (surface?: Surface) => {
      const s = createState(p, 6, 0), ev: EdgeEvent[] = [];
      for (let k = 0; k < 900; k++) {
        const input: SkatingInput = {
          ...NEUTRAL_INPUT, lean: 0.35 * Math.sin(k / 70), knee: 0.3 + 0.2 * Math.sin(k / 45),
          weight: k % 240 < 120 ? 1 : 0, push: k % 120 === 60, pushFoot: (k % 240 < 120 ? 1 : 0) as 0 | 1,
        };
        step(s, input, p, DT, ev, undefined, surface);
      }
      return JSON.stringify({ s, ev });
    };
    const none = go();
    assert.equal(go(planeSurface(0, 0)), none, `${name}: level surface differs from none`);
  }
  assert.equal(verifyReplay(parseReplay(FIXTURE), planeSurface(0, 0)).divergence, null);
});

function inPlaneAccel(p: Params, G: { x: number; y: number }, headingDeg: number) {
  const s = createState(p, 10, 0), surf = planeSurface(G.x, G.y);
  const h = headingDeg * D;
  s.heading = { x: Math.cos(h), y: Math.sin(h) }; s.vel = { x: 10 * Math.cos(h), y: 10 * Math.sin(h) };
  for (const b of s.blade) b.tangent = { ...s.heading };
  const input = { ...NEUTRAL_INPUT, weight: 1 };
  for (let k = 0; k < 120; k++) step(s, input, p, DT, [], undefined, surf);   // the knee settles
  const v0 = { ...s.vel };
  for (let k = 0; k < 120; k++) step(s, input, p, DT, [], undefined, surf);
  return { a: { x: s.vel.x - v0.x, y: s.vel.y - v0.y }, s };
}

test("no grip: the body accelerates at gravity's in-plane part, g sin θ straight downhill, on both paths", () => {
  for (const [name, p0] of [["default (slip off)", DEFAULT_PARAMS], ["simulation (slip on)", setupParams("simulation")]] as const) {
    const p = { ...lossless(p0), biteC0: 0, biteC1: 0 };
    for (const tdeg of [3, 7.4, 10]) for (const az of [90, 45, 200]) {
      const t = Math.tan(tdeg * D), G = { x: t * Math.cos(az * D), y: t * Math.sin(az * D) };
      const N = Math.sqrt(1 + G.x * G.x + G.y * G.y), want = { x: -9.81 * G.x / N, y: -9.81 * G.y / N };
      const { a, s } = inPlaneAccel(p, G, 0);
      assert.equal(s.fallReason, FALL.None, `${name} ${tdeg}° az ${az}: fell`);
      const mag = Math.hypot(a.x, a.y), wmag = Math.hypot(want.x, want.y);
      assert.ok(Math.abs(mag / wmag - 1) < 0.01, `${name} ${tdeg}° az ${az}: |a| ${mag} vs g sin θ ${wmag}`);
      const ang = Math.acos((a.x * want.x + a.y * want.y) / (mag * wmag)) / D;
      assert.ok(ang < 0.5, `${name} ${tdeg}° az ${az}: ${ang}° off downhill`);
    }
  }
});

test("within grip: a flat blade holds a 3° traverse body-vertical; past its bite the first tick slides by the excess", () => {
  const p = lossless(DEFAULT_PARAMS), g = p.gravity;
  // Held: tan 3° = 0.052 is under the flat bite's 0.08.
  {
    const b = 3 * D, s = createState(p, 10, b), surf = planeSurface(0, Math.tan(b));
    const input = { ...NEUTRAL_INPUT, lean: b / p.maxLean, weight: 1 };
    for (let k = 1; k <= 180; k++) {
      step(s, input, p, DT, [], undefined, surf);
      assert.ok(Math.abs(s.vel.y) < 1e-9, `tick ${k}: sideways speed ${s.vel.y}`);
      if (k <= 120) assert.ok(Math.abs(s.lean - b) < 0.3 * D, `tick ${k}: lean ${s.lean / D}° vs bank 3°`);
      // Once the knee has settled the hold is the whole pull, m g sin β.
      if (k >= 90) assert.ok(Math.abs(s.latAccel / (g * Math.sin(b)) - 1) < 0.005, `tick ${k}: hold ${s.latAccel} vs g sin β`);
    }
  }
  // Slides: the bite at 7.4° and 10° (blade still flat on the first tick) is short of the pull.
  for (const bdeg of [7.4, 10]) {
    const b = bdeg * D, s = createState(p, 10, b), surf = planeSurface(0, Math.tan(b));
    step(s, { ...NEUTRAL_INPUT, lean: b / p.maxLean, weight: 1 }, p, DT, [], undefined, surf);
    const bl = s.blade[1], gN = g * Math.cos(b), mBlade = bl.normalLoad / gN;
    assert.ok(Math.abs(bl.tilt) < p.flatThreshold && bl.regime === REGIME.Glide, `${bdeg}°: blade not flat`);
    const excess = (mBlade * g * Math.sin(b) - bl.biteCapacity) * DT / p.mass;
    assert.ok(excess > 0, `${bdeg}°: bite covers the pull`);
    assert.ok(Math.abs(-s.vel.y / excess - 1) < 0.01, `${bdeg}°: slid ${-s.vel.y} vs excess ${excess}`);
  }
});

/** v at which a carve on a banked turn balances with blade tilt = lean = L: R = ρ / sin L, tan L = F / N (D2b). */
function balancedSpeed(R: number, L: number, b: number, g = 9.81): number {
  // F/m = v²/R - g sin β, N/m = g cos β + v² tan β / R  (intrinsic R; κn = tan β / R along the turn).
  return Math.sqrt(g * R * (Math.sin(b) + Math.tan(L) * Math.cos(b)) / (1 - Math.tan(L) * Math.tan(b)));
}

test("a balanced carve on a banked turn matches the curved-bank analytic condition, as flat matches its own", () => {
  const L = 45 * D;
  for (const [name, p0] of [["default+race", DEFAULT_PARAMS], ["simulation+race", setupParams("simulation")]] as const) {
    const p = lossless(downhillParams(p0)), R = p.rocker / Math.sin(L);
    const carve = (bdeg: number) => {
      const b = bdeg * D, v = balancedSpeed(R, L, b);
      const s = createState(p, v, L), surf = bdeg ? bankedTurnSurface({ x: 0, y: R }, b) : undefined;
      const input = { ...NEUTRAL_INPUT, lean: L / p.maxLean, weight: 1 };
      let sum = 0, n = 0;
      for (let k = 0; k < 600; k++) {
        step(s, input, p, DT, [], undefined, surf);
        assert.notEqual(s.blade[1].regime, REGIME.Skid, `${name} ${bdeg}°: skidded at tick ${k}`);
        if (k >= 360) { sum += Math.hypot(s.pos.x, s.pos.y - R); n++; }
      }
      assert.equal(s.fallReason, FALL.None, `${name} ${bdeg}°: fell`);
      return { r: sum / n, lean: s.lean, tilt: s.blade[1].tilt };
    };
    const flat = carve(0);
    assert.ok(Math.abs(flat.r / R - 1) < 0.01, `${name} flat: R ${flat.r} vs ${R}`);
    for (const bdeg of [7.4, 10]) {
      const c = carve(bdeg);
      assert.ok(Math.abs(c.r / R - 1) < 0.01, `${name} ${bdeg}°: R ${c.r} vs ρ/sin L ${R}`);
      assert.ok(Math.abs(c.r / flat.r - 1) < 0.004, `${name} ${bdeg}°: R ${c.r} vs flat's ${flat.r}`);
      assert.ok(Math.abs(c.tilt - flat.tilt) < 0.2 * D, `${name} ${bdeg}°: tilt ${c.tilt / D}° vs flat's ${flat.tilt / D}°`);
      assert.ok(Math.abs(c.lean - flat.lean) < 0.2 * D, `${name} ${bdeg}°: lean ${c.lean / D}° vs flat's ${flat.lean / D}°`);
    }
  }
});

test("replays from before surface gravity (/39), curved ice (/40) and the contact-loss fix (/41) are refused by name", () => {
  assert.equal(REPLAY_SOLVER, "ice-lab-f64/42");
  for (const solver of ["ice-lab-f64/39", "ice-lab-f64/40", "ice-lab-f64/41"]) {
    const old = JSON.parse(FIXTURE); old.solver = solver;
    assert.throws(() => parseReplay(JSON.stringify(old)), /solver version does not match/, solver);
    const ghost = JSON.parse(JSON.stringify(makeRaceGhost(parseReplay(FIXTURE), "act1-test", false)));
    ghost.header.simVersion = solver; ghost.replay.solver = solver;
    assert.throws(() => parseRaceGhost(JSON.stringify(ghost), { trackVersion: "act1-test", easy: false }),
      (e: unknown) => e instanceof RaceGhostRejected && e.reason === "simVersion", solver);
  }
});

test("near the grip limit the bank's help is what holds the carve: the same turn on flat ice skids or falls", () => {
  const L = 45 * D, b = 10 * D;
  // The bite is 6% over what the blade needs on the bank (F/N = tan L) and well
  // short of the whole turn, which flat ice asks of it.
  const c1 = (1.06 * Math.tan(L) - DEFAULT_PARAMS.biteC0) / Math.sin(L);
  for (const [name, p0] of [["default+race", DEFAULT_PARAMS], ["simulation+race", setupParams("simulation")]] as const) {
    const p = { ...lossless(downhillParams(p0)), biteC1: c1 }, R = p.rocker / Math.sin(L);
    const v = balancedSpeed(R, L, b);
    const go = (surf?: Surface) => {
      const s = createState(p, v, L);
      let skid = 0, sum = 0, n = 0;
      for (let k = 0; k < 600; k++) {
        step(s, { ...NEUTRAL_INPUT, lean: L / p.maxLean, weight: 1 }, p, DT, [], undefined, surf);
        if (s.blade[1].regime === REGIME.Skid) skid++;
        if (k >= 360) { sum += Math.hypot(s.pos.x, s.pos.y - R); n++; }
      }
      return { skid, r: sum / n, fell: s.fallReason !== FALL.None };
    };
    const banked = go(bankedTurnSurface({ x: 0, y: R }, b)), flat = go();
    if (name === "default+race") {
      assert.equal(banked.skid, 0, `${name}: banked carve skidded ${banked.skid} ticks`);
      assert.ok(Math.abs(banked.r / R - 1) < 0.01, `${name}: banked R ${banked.r} vs ${R}`);
      assert.ok(flat.skid >= 10, `${name}: flat carve held (${flat.skid} skid ticks), so the bite was not short`);
    } else {
      // Slip on, the first ticks skid (8 measured) and shift the orbit's centre, so distance to the
      // cone's centre swings ±7%: the claim is held vs lost, not the radius.
      assert.ok(!banked.fell && banked.skid <= 10, `${name}: banked carve lost (fell ${banked.fell}, ${banked.skid} skid ticks)`);
      assert.ok(flat.fell, `${name}: flat carve held, so the bite was not short`);
    }
  }
});

// ── D2b: curved ice ─────────────────────────────────────────────────────────

/** Steady carve round a banked turn of horizontal curvature κ at speed v, lean held at `lean`: averages over 3–5 s. */
function bankedCarve(p: Params, bdeg: number, v: number, kappa: number, lean: number) {
  const b = bdeg * D, R = 1 / (kappa * Math.cos(b));
  const s = createState(p, v, lean), surf = bankedTurnSurface({ x: 0, y: R }, b);
  let r = 0, n = 0, Nm = 0, lat = 0, need = 0, skid = 0;
  for (let k = 0; k < 600; k++) {
    step(s, { ...NEUTRAL_INPUT, lean: lean / p.maxLean, weight: 1 }, p, DT, [], undefined, surf);
    if (s.blade[1].regime === REGIME.Skid) skid++;
    if (k >= 360) {
      r += Math.hypot(s.pos.x, s.pos.y - R); Nm += (s.blade[0].normalLoad + s.blade[1].normalLoad) / p.mass;
      lat += s.latAccel; need += (s.bodyCarveNeed ?? NaN) / p.mass; n++;
    }
  }
  return { R, r: r / n, Nm: Nm / n, lat: lat / n, need: need / n, lean: s.lean, skid, fell: s.fallReason };
}

test("the owner's banked turn, 18 m/s at r 30 m: normal load g cos β + v²κ sin β, lateral v²κ cos β - g sin β; off-camber too", () => {
  const g = 9.81, v = 18, k = 1 / 30;
  // The owner's worked numbers (2026-12-21) at 7.4°: N/m ≈ 11.12, lateral ≈ 9.44.
  const N74 = g * Math.cos(7.4 * D) + v * v * k * Math.sin(7.4 * D), F74 = v * v * k * Math.cos(7.4 * D) - g * Math.sin(7.4 * D);
  assert.ok(Math.abs(N74 - 11.12) < 0.01 && Math.abs(F74 - 9.44) < 0.01, `worked numbers ${N74} ${F74}`);
  for (const [name, p0, rTol] of [["default+race", DEFAULT_PARAMS, 0.01], ["simulation+race", setupParams("simulation"), 0.025]] as const) {
    const p = lossless(downhillParams(p0));
    for (const bdeg of [7.4, 10, -7.4]) {
      const b = bdeg * D, N = g * Math.cos(b) + v * v * k * Math.sin(b), F = v * v * k * Math.cos(b) - g * Math.sin(b);
      const c = bankedCarve(p, bdeg, v, k, Math.atan(F / N));
      const tag = `${name} ${bdeg}°`;
      assert.equal(c.fell, FALL.None, `${tag}: fell`);
      assert.ok(Math.abs(c.Nm / N - 1) < 0.005, `${tag}: N/m ${c.Nm} vs ${N}`);
      assert.ok(Math.abs(c.lat / F - 1) < 0.01, `${tag}: lateral ${c.lat} vs ${F}`);
      assert.ok(Math.abs(c.r / c.R - 1) < rTol, `${tag}: R ${c.r} vs ${c.R}`);
    }
  }
});

test("no lateral grip needed where v²κ = g tan β: the turn is followed with the blade carrying no sideways force", () => {
  const g = 9.81, v = 18;
  for (const [name, p0] of [["default+race", DEFAULT_PARAMS], ["simulation+race", setupParams("simulation")]] as const) {
    const p = lossless(downhillParams(p0));
    for (const bdeg of [7.4, 10]) {
      const b = bdeg * D, k = g * Math.tan(b) / (v * v), c = bankedCarve(p, bdeg, v, k, 0);
      const tag = `${name} ${bdeg}°`;
      assert.equal(c.fell, FALL.None, `${tag}: fell`);
      assert.ok(Math.abs(c.r / c.R - 1) < 0.001, `${tag}: R ${c.r} vs ${c.R}`);
      assert.ok(Math.abs(c.lat) < 0.01, `${tag}: sideways ${c.lat}`);
      assert.ok(Math.abs(c.lean) < 0.1 * D, `${tag}: lean ${c.lean / D}°`);
      assert.ok(Math.abs(c.Nm / (g * Math.cos(b) + v * v * k * Math.sin(b)) - 1) < 0.001, `${tag}: N/m ${c.Nm}`);
    }
  }
});

/** A crest: a cylinder of radius rc across x, its top at x = 0 (level there, curving down along x). */
const crest = (rc: number): Surface => ({
  gradient: q => ({ x: -q.x / rc, y: 0 }),
  normalCurvature: (_q, d) => -d.x * d.x / rc,
});

test("over a crest, contact is lost where v²/r reaches g: at the level top, on the first tick", () => {
  const p = lossless(DEFAULT_PARAMS), rc = 20, vc = Math.sqrt(p.gravity * rc);
  for (const [f, lost] of [[1.02, true], [0.98, false]] as const) {
    const s = createState(p, f * vc, 0), ev: EdgeEvent[] = [];
    step(s, { ...NEUTRAL_INPUT, weight: 1 }, p, DT, ev, undefined, crest(rc));
    if (lost) {
      assert.equal(s.fallReason, FALL.ContactLost, `${f} v_c: not lost`);
      assert.equal(ev.filter(e => e.type === EVENT.Fall && e.newCode === FALL.ContactLost).length, 1);
    } else {
      for (let k = 0; k < 9; k++) step(s, { ...NEUTRAL_INPUT, weight: 1 }, p, DT, ev, undefined, crest(rc));
      assert.notEqual(s.fallReason, FALL.ContactLost, `${f} v_c: lost`);
    }
  }
});

test("the tick contact is lost carries no contact force: no load, no bite, no hold, gravity alone moves the body (C2)", () => {
  // Off the crest's top (x = 2 m, where it slopes), carving or not: the only
  // change to the velocity is gravity's in-plane pull, aSurf dt.
  const rc = 20, x = 2, gx = -x / rc, nrm = Math.sqrt(1 + gx * gx);
  for (const [name, p0] of [["default", DEFAULT_PARAMS], ["simulation", setupParams("simulation")]] as const) {
    for (const lean of [0, 0.3]) {
      const p = lossless(p0), s = createState(p, 1.05 * Math.sqrt(p.gravity * rc), lean * 0.3), ev: EdgeEvent[] = [];
      s.pos = { x, y: 0 };
      const v0 = { ...s.vel };
      step(s, { ...NEUTRAL_INPUT, lean, weight: 0.5 }, p, DT, ev, undefined, crest(rc));
      const at = `${name} lean ${lean}`;
      assert.equal(s.fallReason, FALL.ContactLost, at);
      assert.equal(s.supportMode, 0, `${at}: a blade still supports`);
      for (const b of s.blade) {
        assert.equal(b.inContact, false, `${at}: in contact`);
        assert.equal(b.normalLoad, 0, `${at}: normal load`);
        assert.equal(b.biteCapacity, 0, `${at}: bite`);
        assert.equal(b.latForce, 0, `${at}: sideways force`);
        assert.equal(b.latSlipAccel, 0, `${at}: scrub`);
        assert.equal(b.regime, REGIME.Unloaded, `${at}: regime`);
      }
      assert.ok(Math.abs(s.vel.x - v0.x - (-p.gravity * gx / nrm) * DT) < 1e-12, `${at}: dv.x ${s.vel.x - v0.x}`);
      assert.ok(Math.abs(s.vel.y - v0.y) < 1e-12, `${at}: dv.y ${s.vel.y - v0.y}`);
    }
  }
});

test("curvature is stated, never defaulted: step refuses a surface without it; validation catches a zeroed or flipped one", () => {
  const p = DEFAULT_PARAMS, s = createState(p, 10, 0);
  const bare = { gradient: () => ({ x: 0, y: 0.1 }) } as unknown as Surface;
  assert.throws(() => step(s, NEUTRAL_INPUT, p, DT, [], undefined, bare), /normalCurvature/);
  const turn = bankedTurnSurface({ x: 0, y: 30 }, 7.4 * D), at = [{ x: 0, y: 0 }, { x: 10, y: 3 }, { x: -20, y: 25 }];
  validateSurface(turn, at);
  validateSurface(planeSurface(0.1, -0.05), at);
  validateSurface(crest(20), at);
  validateSurface(bankedTurnSurface({ x: 0, y: 30 }, -7.4 * D), at);
  const zeroed: Surface = { gradient: turn.gradient, normalCurvature: () => 0 };
  const flipped: Surface = { gradient: turn.gradient, normalCurvature: (q, d) => -turn.normalCurvature(q, d) };
  const sideways: Surface = { gradient: turn.gradient, normalCurvature: (q, d) => turn.normalCurvature(q, { x: -d.y, y: d.x }) };
  for (const bad of [zeroed, flipped, sideways]) assert.throws(() => validateSurface(bad, at), SurfaceRejected);
  assert.throws(() => validateSurface(bare, at), SurfaceRejected);
});

test("in the air the whole of world g acts and the ice's curvature does not: g cos β on the normal, g sin β in the plane", () => {
  const p = { ...lossless(setupParams("simulation")), cdA: 0 }, g = p.gravity;
  for (const bdeg of [7.4, 10]) {
    const b = bdeg * D, R = 30 / Math.cos(b), surf = bankedTurnSurface({ x: 0, y: R }, b);
    const s = createState(p, 18, 0);
    s.jump = { ...s.jump, phase: JUMP_PHASE.Air, z: 1, vz: 0 };
    const v0 = { ...s.vel }, vz0 = s.jump.vz, ticks = 12;
    for (let k = 0; k < ticks; k++) step(s, NEUTRAL_INPUT, p, DT, [], undefined, surf);
    assert.equal(s.jump.phase, JUMP_PHASE.Air, `${bdeg}°: landed`);
    const T = ticks * DT, az = (s.jump.vz - vz0) / T, a = { x: (s.vel.x - v0.x) / T, y: (s.vel.y - v0.y) / T };
    assert.ok(Math.abs(az / (-g * Math.cos(b)) - 1) < 1e-9, `${bdeg}°: normal ${az} vs -g cos β`);
    assert.ok(Math.abs(Math.hypot(a.x, a.y) / (g * Math.sin(b)) - 1) < 0.01, `${bdeg}°: in-plane ${Math.hypot(a.x, a.y)} vs g sin β`);
    assert.ok(Math.abs(Math.hypot(az, Math.hypot(a.x, a.y)) / g - 1) < 0.002, `${bdeg}°: |g| in flight`);
  }
});

test("the body-level carve check weighs the carve net of the bank's help", () => {
  // Directly: the bank's across-travel pull is taken off the turn's demand; against it, added.
  assert.equal(bodyCarveDemand(60, 0.5, 18, 0), 60 * Math.abs(0.5) * 18);
  assert.ok(Math.abs(bodyCarveDemand(60, 0.5, 18, 1.5) - 60 * 7.5) < 1e-9);
  assert.ok(Math.abs(bodyCarveDemand(60, 0.5, 18, -1.5) - 60 * 10.5) < 1e-9);
  // And in the solver, on the owner's turn (slip on): the check's demand is the lateral share, not the whole turn.
  const g = 9.81, v = 18, k = 1 / 30, b = 7.4 * D, p = lossless(downhillParams(setupParams("simulation")));
  const N = g * Math.cos(b) + v * v * k * Math.sin(b), F = v * v * k * Math.cos(b) - g * Math.sin(b);
  const c = bankedCarve(p, 7.4, v, k, Math.atan(F / N));
  assert.ok(Math.abs(c.need / F - 1) < 0.01, `body demand ${c.need} m/s² vs lateral share ${F} (whole turn ${v * v * k * Math.cos(b)})`);
});

test("a pivot (a three-turn's cusp) still feels the slope along its travel: g sin θ dt a tick, down and up", () => {
  for (const setup of ["repertoire", "simulation"] as const) {
    const p = setupParams(setup), s = createState(p, 5, -0.15), lean = -0.15 / p.maxLean;
    for (let k = 0; k < 64; k++) step(s, { ...NEUTRAL_INPUT, lean, weight: 1, turn: k >= 60 }, p, DT, []);
    assert.equal(s.move, MOVE.Turn, `${setup}: not pivoting`);
    const snap = JSON.stringify(s), sp = Math.hypot(s.vel.x, s.vel.y), dir = { x: s.vel.x / sp, y: s.vel.y / sp };
    const th = 5 * D, want = p.gravity * Math.sin(th) * DT, input = { ...NEUTRAL_INPUT, lean, weight: 1 };
    const after = (sign: number) => {
      const t = JSON.parse(snap);
      step(t, input, p, DT, [], undefined, sign === 0 ? undefined : planeSurface(sign * Math.tan(th) * dir.x, sign * Math.tan(th) * dir.y));
      assert.equal(t.move, MOVE.Turn, `${setup}: left the pivot`);
      return Math.hypot(t.vel.x, t.vel.y);
    };
    const flat = after(0);
    assert.ok(Math.abs((after(-1) - flat) / want - 1) < 0.02, `${setup}: downhill gain vs g sin θ dt`);
    assert.ok(Math.abs((flat - after(1)) / want - 1) < 0.02, `${setup}: uphill loss vs g sin θ dt`);
  }
});

test("an edge letting go opens to one rule, crossover or not: mass v² over what still holds it (C3)", () => {
  const m = 30, v = 6, fBite = 40;
  // Off a slope, out of a crossover: the original mass v² / bite, to the bit.
  assert.equal(edgeLetGoRadius(m, v, 90, fBite, 0, 0), m * v * v / fBite);
  // On a slope, out of a crossover: gravity's pull toward the centre adds to the bite, against it subtracts.
  assert.equal(edgeLetGoRadius(m, v, 90, fBite, 0, 12), m * v * v / (12 + fBite));
  assert.equal(edgeLetGoRadius(m, v, 90, fBite, 0, -12), m * v * v / (-12 + fBite));
  // ...and where the slope alone pulls in harder than the arc needs, the bite holds outward.
  assert.equal(edgeLetGoRadius(m, v, 10, fBite, 0, 60), m * v * v / (60 - fBite));
  // In a crossover the push helps as well, with the slope, and the bite holds inward while the arc needs more...
  assert.equal(edgeLetGoRadius(m, v, 90, fBite, 25, 12), m * v * v / (25 + 12 + fBite));
  assert.equal(edgeLetGoRadius(m, v, 90, fBite, 25, -12), m * v * v / (25 - 12 + fBite));
  // ...and outward once push and slope press in harder than the arc needs (fArc - gH < helped).
  assert.equal(edgeLetGoRadius(m, v, 30, fBite, 25, 12), 1e6);           // held = 25 + 12 - 40 < 0: wide open
  assert.equal(edgeLetGoRadius(m, v, 30, 5, 25, 12), m * v * v / (25 + 12 - 5));
  // The branch is taken in the sim: test/surface-legacy.test.ts pins a crossover on a 6.8° bank.
});

test("a banked turn refuses to be read at its centre, where it has no slope direction, instead of returning NaN", () => {
  const cone = bankedTurnSurface({ x: 5, y: -3 }, 7.4 * D);
  for (const q of [{ x: 5, y: -3 }, { x: 5 + 1e-4, y: -3 }]) {
    assert.throws(() => cone.gradient(q), SurfaceRejected);
    assert.throws(() => cone.normalCurvature(q, { x: 1, y: 0 }), SurfaceRejected);
  }
  const g = cone.gradient({ x: 5 + CONE_MIN_RADIUS, y: -3 });
  assert.ok(Number.isFinite(g.x) && Number.isFinite(g.y));
});

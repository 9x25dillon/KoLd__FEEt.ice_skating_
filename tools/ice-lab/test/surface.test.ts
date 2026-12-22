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
import { createState, step } from "../sim/solver.ts";
import { NEUTRAL_INPUT, FALL, REGIME } from "../sim/types.ts";
import type { EdgeEvent, SkatingInput } from "../sim/types.ts";
import { planeSurface } from "../sim/surface.ts";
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

/** A banked turn: a cone about c whose height rises outward at tan β. */
const cone = (c: { x: number; y: number }, tb: number): Surface => ({
  gradient: q => { const dx = q.x - c.x, dy = q.y - c.y, r = Math.hypot(dx, dy); return { x: tb * dx / r, y: tb * dy / r }; },
});

test("a balanced carve on a banked turn matches the gradient-only analytic condition, as flat matches its own", () => {
  const g = 9.81, L = 45 * D;
  for (const [name, p0] of [["default+race", DEFAULT_PARAMS], ["simulation+race", setupParams("simulation")]] as const) {
    const p = lossless(downhillParams(p0)), R = p.rocker / Math.sin(L);
    const carve = (bdeg: number) => {
      const b = bdeg * D, v = Math.sqrt(R * (g * Math.cos(b) * Math.tan(L) + g * Math.sin(b)));
      const s = createState(p, v, L), surf = bdeg ? cone({ x: 0, y: R }, Math.tan(b)) : undefined;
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

test("a replay from before surface-frame gravity (ice-lab-f64/39) is refused by name", () => {
  assert.equal(REPLAY_SOLVER, "ice-lab-f64/40");
  const old = JSON.parse(FIXTURE); old.solver = "ice-lab-f64/39";
  assert.throws(() => parseReplay(JSON.stringify(old)), /solver version does not match/);
  const ghost = JSON.parse(JSON.stringify(makeRaceGhost(parseReplay(FIXTURE), "act1-test", false)));
  ghost.header.simVersion = "ice-lab-f64/39"; ghost.replay.solver = "ice-lab-f64/39";
  assert.throws(() => parseRaceGhost(JSON.stringify(ghost), { trackVersion: "act1-test", easy: false }),
    (e: unknown) => e instanceof RaceGhostRejected && e.reason === "simVersion");
});

test("near the grip limit the bank's help is what holds the carve: the same turn on flat ice skids or falls", () => {
  const g = 9.81, L = 45 * D, b = 10 * D;
  // The bite is 6% over what the blade needs on the bank and well short of the
  // whole turn, which flat ice asks of it.
  const c1 = (1.06 * Math.tan(L) - DEFAULT_PARAMS.biteC0) / Math.sin(L);
  for (const [name, p0] of [["default+race", DEFAULT_PARAMS], ["simulation+race", setupParams("simulation")]] as const) {
    const p = { ...lossless(downhillParams(p0)), biteC1: c1 }, R = p.rocker / Math.sin(L);
    const v = Math.sqrt(R * (g * Math.cos(b) * Math.tan(L) + g * Math.sin(b)));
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
    const banked = go(cone({ x: 0, y: R }, Math.tan(b))), flat = go();
    if (name === "default+race") {
      assert.equal(banked.skid, 0, `${name}: banked carve skidded ${banked.skid} ticks`);
      assert.ok(Math.abs(banked.r / R - 1) < 0.01, `${name}: banked R ${banked.r} vs ${R}`);
      assert.ok(flat.skid >= 10, `${name}: flat carve held (${flat.skid} skid ticks), so the bite was not short`);
    } else {
      assert.ok(!banked.fell && Math.abs(banked.r / R - 1) < 0.05, `${name}: banked carve lost (fell ${banked.fell}, R ${banked.r})`);
      assert.ok(flat.fell, `${name}: flat carve held, so the bite was not short`);
    }
  }
});

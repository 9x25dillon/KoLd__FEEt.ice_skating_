// The floating rink (owner, 2026-12-16): a sheet that tips and sways like a spinning top,
// in the sim (sim/params.ts rinkTilt, sim/blade.ts rinkTiltAt / rinkTiltAccel) and as a
// browser drill (game/floating.ts).

import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";

import { DEFAULT_PARAMS, validate } from "../sim/params.ts";
import type { Params } from "../sim/params.ts";
import { rinkTiltAt, rinkTiltAccel } from "../sim/blade.ts";
import { createState, step } from "../sim/solver.ts";
import { NEUTRAL_INPUT } from "../sim/types.ts";
import type { EdgeEvent } from "../sim/types.ts";
import { SIM_DT } from "../sim/params.ts";
import { SETUPS, setupParams } from "../game/setups.ts";
import { BEACONS, FLOATING_TILT, FloatingCourse, REACH, floatingParams } from "../game/floating.ts";

/** Glide with no input for `seconds`, heading +x (dir 1) or −x (dir −1); the speed at the end. */
function glide(p: Params, dir: 1 | -1, seconds = 2): number {
  const s = createState(p, 5);
  s.heading = { x: dir, y: 0 }; s.vel = { x: 5 * dir, y: 0 };
  const events: EdgeEvent[] = [];
  for (let i = 0; i < seconds / SIM_DT; i++) step(s, NEUTRAL_INPUT, p, SIM_DT, events);
  return Math.hypot(s.vel.x, s.vel.y);
}

test("every preset and setup skates a level sheet: the tilt is the drill's alone", () => {
  assert.equal(DEFAULT_PARAMS.rinkTilt, 0);
  for (const s of SETUPS) assert.equal(setupParams(s.id, 0.75).rinkTilt, 0, s.id);
  assert.deepEqual(validate(floatingParams(DEFAULT_PARAMS)), []);
});

test("the low side goes round like a top's precession, and the angle nods about the tilt", () => {
  const p = floatingParams(DEFAULT_PARAMS);
  assert.equal(rinkTiltAt(0, p).downhill, 0);
  assert.ok(Math.abs(rinkTiltAt(p.rinkTiltPeriod / 4, p).downhill - Math.PI / 2) < 1e-12);
  let lo = Infinity, hi = -Infinity;
  for (let t = 0; t < 60; t += 0.05) { const a = rinkTiltAt(t, p).angle; lo = Math.min(lo, a); hi = Math.max(hi, a); }
  assert.ok(Math.abs(hi - p.rinkTilt * (1 + p.rinkTiltNod)) < 1e-4 && Math.abs(lo - p.rinkTilt * (1 - p.rinkTiltNod)) < 1e-4, `${lo}..${hi}`);
  const a = rinkTiltAccel(0, p);
  assert.ok(Math.abs(Math.hypot(a.x, a.y) - p.gravity * Math.sin(p.rinkTilt)) < 1e-9);
});

test("measured: downhill the ice carries you, uphill it bleeds your speed, by g sin(tilt) a second", () => {
  // A held slope (no precession, no nod) so the pull is g sin(1.5°) along +x the whole glide.
  const tilted: Params = { ...floatingParams(DEFAULT_PARAMS), rinkTiltPeriod: 1e9, rinkTiltNod: 0 };
  const flat = glide(DEFAULT_PARAMS, 1), down = glide(tilted, 1), up = glide(tilted, -1);
  const expected = DEFAULT_PARAMS.gravity * Math.sin(FLOATING_TILT.rinkTilt) * 2;
  assert.ok(down > flat && flat > up, `${down} > ${flat} > ${up}`);
  assert.ok(Math.abs((down - flat) - expected) < 0.15 * expected, `downhill gained ${(down - flat).toFixed(3)} m/s, expected ${expected.toFixed(3)}`);
  assert.ok(Math.abs((flat - up) - expected) < 0.15 * expected, `uphill lost ${(flat - up).toFixed(3)} m/s, expected ${expected.toFixed(3)}`);
});

test("a tilt past a ramp, or a broken period or nod, is refused", () => {
  const p = floatingParams(DEFAULT_PARAMS);
  assert.ok(validate({ ...p, rinkTilt: 0.2 }).some(e => e.includes("rinkTilt")));
  assert.ok(validate({ ...p, rinkTiltPeriod: 0 }).some(e => e.includes("rinkTiltPeriod")));
  assert.ok(validate({ ...p, rinkTiltNod: 1 }).some(e => e.includes("rinkTiltNod")));
});

test("the drill: eight beacons on the sheet, every leg across the rink, reached in order", () => {
  for (const b of BEACONS) assert.ok(Math.abs(b.x) < 28 && b.y > -10 && b.y < 46, `${b.x},${b.y} on the sheet`);
  for (let i = 1; i < BEACONS.length; i++) {
    const leg = Math.hypot(BEACONS[i].x - BEACONS[i - 1].x, BEACONS[i].y - BEACONS[i - 1].y);
    assert.ok(leg > 20, `leg ${i} is ${leg.toFixed(1)} m: it must cross the rink`);
  }
  const p = floatingParams(DEFAULT_PARAMS);
  const course = new FloatingCourse(30);
  const s = createState(p, 0);
  for (const b of BEACONS) {
    s.pos = { x: b.x + REACH * 2, y: b.y };
    course.sample(s, SIM_DT, p);
    assert.equal(course.done, false);
    s.pos = { x: b.x, y: b.y };
    course.sample(s, SIM_DT, p);
  }
  assert.equal(course.done, true);
  assert.equal(course.splits.length, BEACONS.length);
  assert.match(course.title, /^The floating rink · [\d.]+ s · a best$/);
});

test("the hint reads the slope to the next beacon right now", () => {
  const p: Params = { ...floatingParams(DEFAULT_PARAMS), rinkTiltPeriod: 1e9 };  // low side held at +x
  const s = createState(p, 0), b = BEACONS[0];
  const at = (x: number, y: number) => { const c = new FloatingCourse(); s.pos = { x, y }; c.sample(s, SIM_DT, p); return c; };
  assert.equal(at(b.x - 10, b.y).slope, "downhill");
  assert.match(at(b.x - 10, b.y).hint, /^Downhill/);
  assert.equal(at(b.x + 10, b.y).slope, "uphill");
  assert.equal(at(b.x, b.y + 10).slope, "across");
});

test("the browser game offers it as its own drill and never tilts free skate, a career run or the tutorial", () => {
  const main = readFileSync(new URL("../game/main.ts", import.meta.url), "utf8");
  const html = readFileSync(new URL("../game/index.html", import.meta.url), "utf8");
  assert.ok(html.includes('id="floating-mode"'));
  assert.match(main, /if \(careerMode \|\| tutorialMode\) floatingMode = false;\n\s*if \(floatingMode\) params = floatingParams\(params\);/);
  const free = main.slice(main.indexOf('el("free").addEventListener'), main.indexOf("\n", main.indexOf('el("free").addEventListener')));
  assert.ok(free.includes("floatingMode = false"), "free skate stays level");
});

test("visible but always skateable uphill (the owner, 2026-12-18): the peak stays well under the measured stall", async () => {
  const { FLOATING_UPHILL_STALL } = await import("../game/floating.ts");
  const peak = FLOATING_TILT.rinkTilt * (1 + FLOATING_TILT.rinkTiltNod);
  assert.ok(FLOATING_TILT.rinkTilt >= 3 * Math.PI / 180, "steeper than the 1.5° that was hard to see");
  assert.ok(peak < FLOATING_UPHILL_STALL * 2 / 3, `peak ${(peak * 180 / Math.PI).toFixed(2)}° must stay under two thirds of the ${(FLOATING_UPHILL_STALL * 180 / Math.PI).toFixed(1)}° stall`);
  assert.deepEqual(validate(floatingParams(DEFAULT_PARAMS)), []);
});

// game/padcourse.ts: every course step, and every career element, played the
// way a player plays it: a scripted pad through the setup's own mapping into the
// solver. A step whose words do not work on its pad fails here.

import { strict as assert } from "node:assert";
import { test } from "node:test";

import { SIM_DT } from "../sim/params.ts";
import { createState, step } from "../sim/solver.ts";
import { EVENT } from "../sim/types.ts";
import type { EdgeEvent, SkaterState } from "../sim/types.ts";
import { IceGrid } from "../sim/ice.ts";
import { setupParams, setupInput, SETUPS } from "../game/setups.ts";
import type { Setup } from "../game/setups.ts";
import { defaultControllerProfile } from "../game/full-controls.ts";
import type { FeetLayout, GameControlState } from "../game/full-controls.ts";
import { newSchemeState } from "../app/schemes.ts";
import type { Controls, ControllerHardware } from "../app/pad.ts";
import { Tutorial, entryState, entryOnBeat } from "../game/tutorial.ts";
import { COURSES, courseById, courseSteps, howContext, elementHow, recoverHow } from "../game/padcourse.ts";
import { Choreography, ELEMENTS } from "../game/career.ts";
import type { ElementId } from "../game/career.ts";

const A = 0, B = 1, X = 2, Y = 3, LB = 4, RB = 5, LT = 6, RT = 7, L3 = 10, UP = 12, LEFT = 14;
const P_TOP_RIGHT = 18, P_BOTTOM_RIGHT = 19, P_TOP_LEFT = 20, P_BOTTOM_LEFT = 21;
const isExp = (s: Setup) => s === "experimental" || s === "diggate";
const twoSticks = (s: Setup) => s === "simulation" || isExp(s);
type H = ControllerHardware;
const lean = (h: H, s: Setup, v: number) => { h.axes[0] = v; if (twoSticks(s)) h.axes[2] = v; };
const bothFeet = (h: H, s: Setup) => { if (isExp(s)) h.buttons[X] = h.buttons[B] = 1; else h.buttons[LB] = h.buttons[RB] = 1; };
const modifier = (h: H, s: Setup) => { h.buttons[isExp(s) ? RB : L3] = 1; };

/** Each step's script: what its own words ask, on each setup. `speed` is where the step starts. */
type Script = { speed: number; start?: { x: number; y: number; deg: number; lean?: number }; pad: (h: H, k: number, s: Setup, feet: FeetLayout, skater: SkaterState, tookAt: number, landedAt: number) => void };
const SCRIPTS: Record<string, Script> = {
  edge: { speed: 3.7, pad: (h, _k, s) => lean(h, s, 0.5) },
  other: { speed: 3.7, pad: (h, _k, s) => lean(h, s, -0.5) },
  push: { speed: 3.7, pad: (h, k, s) => {
    if (!isExp(s)) { if (k < 180 && k % 60 < 3) h.buttons[A] = 1; return; }
    if (k >= 2 && k < 4) h.buttons[B] = 1;
    if (k >= 10 && k < 190 && (k - 10) % 60 < 8) h.buttons[Math.floor((k - 10) / 60) % 2 ? RT : LT] = 1;
    if (k >= 200 && k < 204) h.buttons[X] = h.buttons[B] = 1;
  } },
  knees: { speed: 3.7, pad: (h, k, s) => { if (isExp(s) && k < 2) h.buttons[X] = h.buttons[B] = 1; h.buttons[LT] = h.buttons[RT] = 0.55; } },
  turn: { speed: 3.7, pad: (h, k, s) => { lean(h, s, k < 144 ? 0.5 : 0); if (k >= 120 && k < 124) h.buttons[isExp(s) ? A : B] = 1; } },
  plow: { speed: 4.5, pad: (h, k, s) => {
    if (s === "explorer") { h.buttons[LT] = 1; return; }
    if (k < 2) bothFeet(h, s);
    if (k < 120) { h.buttons[isExp(s) ? LB : L3] = 1; h.buttons[LEFT] = 1; }
    h.buttons[LT] = h.buttons[RT] = 0.5;
    const m = k < 120 ? 0 : Math.min(1, (k - 119) / 18);
    h.axes[0] = -m; h.axes[2] = m;
  } },
  dig: { speed: -4, pad: (h, k) => { h.axes[0] = h.axes[2] = 0.3; if (k >= 30 && k < 400) h.buttons[LB] = h.buttons[RB] = 1; } },
  // The double loop from its entry (test/jump-lesson.test.ts plays it placed, and pins it): the edge for
  // 1.3 s, a 0.317 s load with B then X, hands off. MEASURED: the blade leaves at tick 195 and lands at 265.
  // Soft knees in the air; B on the landing, X 0.15 s later.
  doubleloop: { speed: -6.6, pad: (h, k, _setup, _feet, _skater, tookAt, landedAt) => {
    const t = k * SIM_DT;
    if (landedAt >= 0) {
      h.buttons[RT] = 0.5; h.buttons[B] = 1;
      if ((k - landedAt) * SIM_DT >= 0.15) { h.buttons[LT] = 0.5; h.buttons[X] = 1; }
    } else if (tookAt >= 0) h.buttons[RT] = 0.7;
    else {
      if (k < 2) h.buttons[B] = 1;
      h.axes[0] = h.axes[2] = -Math.min(1, t / 0.5);
      if (t < 1.3 + 3 * SIM_DT) h.buttons[RT] = 0.55;
      else if (t < 1.3 + 3 * SIM_DT + 0.317 - SIM_DT) { h.buttons[RT] = 1; h.buttons[t - (1.3 + 3 * SIM_DT) < 0.1 ? B : X] = 1; }
    }
  } },
  hop: { speed: 4.5, pad: (h, k, s) => {
    const t = k * SIM_DT;
    if (isExp(s) && k >= 2 && k < 4) h.buttons[B] = 1;
    if (t >= 1 && t < 1.35) { h.buttons[RT] = 0.95; if (s === "simulation") h.buttons[LT] = 0.95; }
  } },
  arms: { speed: 3.7, pad: (h, k, s) => {
    if (isExp(s)) { if (k < 180) h.buttons[B] = 1; return; }
    if (k < 180) { if (s === "simulation") h.buttons[L3] = 1; h.axes[2] = 0.45; }
  } },
  weight: { speed: 3.7, pad: (h, k, s) => { h.buttons[k < 120 ? (isExp(s) ? X : LB) : (isExp(s) ? B : RB)] = 1; } },
  oneblade: { speed: 3.7, pad: h => { h.axes[0] = 0.6; } },
  stroke: { speed: 3.7, pad: (h, k) => {
    if (k < 2) h.buttons[B] = 1;
    // Bottom to top in a quarter of a second; right stick first, a second apart.
    const c = (k - 10) % 120;
    if (k >= 10 && k < 250) h.axes[Math.floor((k - 10) / 120) % 2 ? 1 : 3] = c < 8 ? 0.95 : c < 16 ? -0.95 : 0;
  } },
  feet: { speed: 4.5, pad: (h, k, s, feet) => {
    const on = k >= 4 && k < 124;
    if (k < 2) bothFeet(h, s);
    const hold = isExp(s) ? LB : L3;
    if (feet === "stickY") { if (on) { h.axes[1] = 0.8; h.axes[3] = 0.8; } return; }
    if (feet === "modifier") {
      if (on) { h.buttons[hold] = 1; h.axes[1] = 0.8; }
      else if (k >= 124 && k < 124 + 120) { h.buttons[hold] = 1; h.axes[1] = -0.8; }
      return;
    }
    if (on) { h.buttons[hold] = 1; h.buttons[LEFT] = 1; }
    if (k >= 130 && k < 134) h.buttons[UP] = 1;
  } },
  spiral: { speed: 4.5, pad: (h, k, s) => { lean(h, s, 0.4); if (k > 120 && k < 720) { h.buttons[Y] = 1; modifier(h, s); } } },
  twizzle: { speed: 4.5, pad: (h, k, s) => { lean(h, s, 0.4); if (k > 120 && k < 240) { if (isExp(s)) { h.buttons[Y] = h.buttons[LB] = 1; } else h.buttons[X] = 1; } } },
  spinhold: { speed: 4.5, pad: (h, k, s) => { lean(h, s, 0.5); if (k > 120) h.buttons[Y] = 1; } },
  // The "program" course: the career's own element pads (ELEMENT_PADS below, from a 4.5 m/s glide), since
  // its steps use the career's words and the career's checks.
  crossover: { speed: 4.5, pad: (h, k, s) => ELEMENT_PADS.crossover!(h, k, s) },
  programjump: { speed: 4.5, pad: (h, k, s) => ELEMENT_PADS.jump!(h, k, s) },
  spinfull: { speed: 4.5, pad: (h, k, s) => ELEMENT_PADS.spin!(h, k, s) },
  paddlefeet: { speed: 4.5, pad: (h, k, s) => {
    if (k < 2) bothFeet(h, s);
    if (k >= 4 && k < 64) h.buttons[P_TOP_RIGHT] = 1;
    if (k >= 70 && k < 74) h.buttons[UP] = 1;
    if (k >= 80 && k < 140) h.buttons[P_TOP_LEFT] = 1;
  } },
  paddleleg: { speed: 3.7, pad: (h, k) => { if (k < 4) h.buttons[B] = 1; if (k >= 60 && k < 240) h.buttons[P_BOTTOM_LEFT] = 1; } },
  paddleweight: { speed: 3.7, pad: (h, k) => { h.buttons[k < 120 ? P_BOTTOM_LEFT : P_BOTTOM_RIGHT] = 1; } },
  // The Glacial Tarn (alpine-tarn): closed-loop steering through the five natural-ice bubble-ring stages.
  tarn_glide: { start: { x: 0, y: 8, deg: 90 }, speed: 4.5, pad: (h, k, s, _f, sk) => {
    const dx = -sk.pos.x, dy = 18 - sk.pos.y, d = Math.hypot(dx, dy);
    const v = Math.hypot(sk.vel.x, sk.vel.y);
    if (d > 2.2) steerToward(h, k, s, sk, 0, 18, 0.55);
    if (v < 3.6) pulsePush(h, k, s);
  } },
  tarn_orbit: { start: { x: -4, y: 18, deg: 90, lean: 0.25 }, speed: 4.5, pad: (h, k, s, _f, sk) => {
    arc(h, k, s, sk, -9.5, 18, 5.5, 1);
    if (Math.hypot(sk.vel.x, sk.vel.y) < 2.4) pulsePush(h, k, s);
  } },
  // West stone CCW to its internal-tangent exit (305 deg), straight through the waist, east stone CW.
  tarn_eight: { start: { x: -4, y: 18, deg: 90, lean: 0.25 }, speed: 4.5, pad: (h, k, s, _f, sk) => {
    if (k === 0) eightState = { phase: 0, swept: 0, bearing: null };
    if (eightState.phase === 0) {
      const b = Math.atan2(sk.pos.y - 18, sk.pos.x + 9.5);
      if (eightState.bearing !== null) eightState.swept += Math.atan2(Math.sin(b - eightState.bearing), Math.cos(b - eightState.bearing));
      eightState.bearing = b;
      if (eightState.swept >= 5.33) eightState.phase = 1;
      arc(h, k, s, sk, -9.5, 18, 5.5, 1);
    } else if (eightState.phase === 1) {
      steerToward(h, k, s, sk, 6.3, 22.5, 0.3);
      if (sk.pos.x >= 4.5) eightState.phase = 2; // the east circle's west edge
    } else arc(h, k, s, sk, 9.5, 18, 5.5, -1);
  } },
  // North at speed, onto an edge for two seconds, then the three-turn (the "turn" step's own timing) inside the ring.
  tarn_check: { start: { x: 1.0, y: 23.7, deg: 90, lean: 0.25 }, speed: 4.5, pad: (h, k, s) => {
    lean(h, s, k < 144 ? 0.5 : 0);
    if (k >= 120 && k < 124) h.buttons[isExp(s) ? A : B] = 1;
  } },
  tarn_spin: { start: { x: 0, y: 19, deg: 90 }, speed: 4.5, pad: (h, k, s, _f, sk) => {
    const dist = Math.hypot(sk.pos.x, sk.pos.y - 28);
    if (dist <= 2.4) {
      lean(h, s, 0.5);
      h.buttons[Y] = 1;
      return;
    }
    steerToward(h, k, s, sk, 0, 28, 0.55);
    if (Math.hypot(sk.vel.x, sk.vel.y) < 4.0) pulsePush(h, k, s);
  } },
  // Compulsory School Figures (game/figures.ts): steady closed-loop circle tracing.
  fig_circle: { start: { x: 0, y: 18, deg: 90, lean: 0.25 }, speed: 4.2, pad: (h, k, s, _f, sk) => {
    arc(h, k, s, sk, -6, 18, 6, 1);
    if (Math.hypot(sk.vel.x, sk.vel.y) < 2.4) pulsePush(h, k, s);
  } },
  // Two tangent circles at centre ice: the west one CCW from (0, 18), round to centre ice again, then the east one CW.
  fig_eight: { start: { x: 0, y: 18, deg: 90, lean: 0.25 }, speed: 4.2, pad: (h, k, s, _f, sk) => {
    if (k === 0) figEightState = { phase: 0, swept: 0, bearing: null };
    if (figEightState.phase === 0) {
      const b = Math.atan2(sk.pos.y - 18, sk.pos.x + 6);
      if (figEightState.bearing !== null) figEightState.swept += Math.atan2(Math.sin(b - figEightState.bearing), Math.cos(b - figEightState.bearing));
      figEightState.bearing = b;
      if (figEightState.swept >= 2 * Math.PI - 0.12) figEightState.phase = 1;
      arc(h, k, s, sk, -6, 18, 6, 1);
    } else arc(h, k, s, sk, 6, 18, 6, -1);
    if (Math.hypot(sk.vel.x, sk.vel.y) < 2.4) pulsePush(h, k, s);
  } },
  // From the foot of the 5.5 m circle, round past a first half-turn and on to its apex, where the inner loop pocket sits.
  fig_loop: { start: { x: 0, y: 12.5, deg: 0, lean: 0.25 }, speed: 4.2, pad: (h, k, s, _f, sk) => {
    arc(h, k, s, sk, 0, 18, 5.5, 1);
  } },
};

let eightState = { phase: 0, swept: 0, bearing: null as number | null };
let figEightState = { phase: 0, swept: 0, bearing: null as number | null };
let figLoopState = { phase: 0, swept: 0, bearing: null as number | null };

function steerToward(h: H, k: number, s: Setup, sk: SkaterState, tx: number, ty: number, gain: number): void {
  const vx = sk.vel.x, vy = sk.vel.y, vm = Math.hypot(vx, vy);
  const hx = vm > 0.5 ? vx / vm : sk.heading.x, hy = vm > 0.5 ? vy / vm : sk.heading.y;
  const dx = tx - sk.pos.x, dy = ty - sk.pos.y, dm = Math.hypot(dx, dy);
  if (dm < 1e-4) return;
  const cross = hx * (dy / dm) - hy * (dx / dm);
  const dot = hx * (dx / dm) + hy * (dy / dm);
  const cmd = dot < 0 ? (cross >= 0 ? gain : -gain) : Math.max(-gain, Math.min(gain, cross * 4));
  carve(h, k, s, cmd);
}

/**
 * A steady carve round (cx, cy) at radius r, dir 1 = left (CCW). The lean a circle needs goes with v^2 / r, so
 * the command is that times a gain, and the gain is walked until she turns at the yaw rate the circle asks
 * for (v / r, more when she is outside it, less when inside). Each setup's lean turns her differently, so the
 * gain is found, not guessed; it carries over onto the other edge. Reset per run at k = 0.
 */
// Explorer and Repertoire (the learner assists) turn more for the same lean, so they start on a smaller gain.
const G0 = 0.2, G0_ASSISTED = 0.18, ARC = { g: G0 };
const startGain = (s: Setup) => (s === "explorer" || s === "repertoire" ? G0_ASSISTED : G0);
const SLEW = { out: 0 };
/** The lean she is asked for, rolled onto the other edge over about a second, not snapped: a snap is a fall. */
function carve(h: H, k: number, s: Setup, cmd: number): void {
  if (k === 0) SLEW.out = Math.sign(cmd) * 0.25; // she starts on the edge (start.lean)
  const rate = 0.8 * SIM_DT; // lean per second
  SLEW.out += Math.max(-rate, Math.min(rate, cmd - SLEW.out));
  lean(h, s, SLEW.out);
}
const KI = 0.1, KP = 0.05, KR = 0.05;
function arc(h: H, k: number, s: Setup, sk: SkaterState, cx: number, cy: number, r: number, dir: 1 | -1): void {
  if (k === 0) ARC.g = startGain(s);
  const d = Math.hypot(sk.pos.x - cx, sk.pos.y - cy), v = Math.max(1, Math.hypot(sk.vel.x, sk.vel.y));
  const err = dir * Math.max(0.1, v / r + KR * (d - r)) - sk.yawRate;
  ARC.g = Math.max(0.08, Math.min(0.5, ARC.g + KI * dir * err * SIM_DT));
  carve(h, k, s, Math.max(-0.9, Math.min(0.9, dir * ARC.g * v * v / r + KP * err)));
}

function pulsePush(h: H, k: number, s: Setup): void {
  if (!isExp(s)) { if (k % 70 < 4) h.buttons[A] = 1; return; }
  if (k % 60 < 8) h.buttons[Math.floor(k / 60) % 2 ? RT : LT] = 1;
}

function play(setup: Setup, id: string, feet: FeetLayout = "dpad", T = 15) {
  const course = COURSES.flatMap(c => c.steps).find(x => x.id === id)!;
  const p = setupParams(setup), { speed, pad } = SCRIPTS[id];
  // Match a real client: it advances once before asking for the first beat-aligned placement.
  let entryTick = 1;
  if (course.entry) while (!entryOnBeat(p, course.entry, entryTick)) entryTick++;
  const s = course.entry ? entryState(p, course.entry, entryTick) : createState(p, speed);
  // A venue course has no entry: place her where a player starts the stage, heading `deg` (0 = +x, 90 = +y).
  const start = SCRIPTS[id].start;
  if (start && !course.entry) {
    const a = start.deg * Math.PI / 180, c = Math.cos(a), d = Math.sin(a);
    s.pos = { x: start.x, y: start.y }; s.heading = { x: c, y: d }; for (const b of s.blade) b.tangent = { x: c, y: d };
    if (start.lean) s.lean = s.tiltCmd = start.lean; s.vel = { x: c * speed, y: d * speed };
  }
  const profile = { ...defaultControllerProfile(), feet }, st: GameControlState = newSchemeState();
  const ice = new IceGrid(p.rinkHalfLength, p.rinkHalfWidth);
  const h: H = { axes: [0, 0, 0, 0], buttons: Array(22).fill(0), keys: [], connected: true };
  const tut = new Tutorial(setup, 0, [course]);
  if (course.entry) tut.entered(s);
  tut.side = -Math.sign(id === "other" ? -1 : 1) || 1;
  let k = 0, tookAt = -1, landedAt = -1;
  for (; k < T / SIM_DT && !tut.done; k++) {
    h.buttons.fill(0); h.axes = [0, 0, 0, 0];
    pad(h, k, setup, feet, s, tookAt, landedAt);
    const events: EdgeEvent[] = [];
    step(s, setupInput({ hardware: h } as Controls, s, setup, st, p, profile).input, p, SIM_DT, events, ice);
    if (events.some(e => e.type === EVENT.Takeoff)) tookAt = k;
    if (events.some(e => e.type === EVENT.Landing)) landedAt = k;
    tut.sample(s, SIM_DT);
  }
  return { passed: tut.done ? +(k * SIM_DT).toFixed(3) : -1, falls: tut.falls, s, tut };
}

for (const course of COURSES) for (const setup of course.setups) for (const x of courseSteps(course, setup)) {
  const layouts: FeetLayout[] = x.id === "feet" ? ["dpad", "stickY", "modifier"] : ["dpad"];
  for (const feet of layouts) test(`${course.id} on ${setup}: "${x.title}" (${x.id}${x.id === "feet" ? `, ${feet}` : ""}) passes on the pad, standing`, () => {
    const r = play(setup, x.id, feet, x.id === "tarn_eight" || x.id === "fig_eight" ? 32 : x.id === "fig_loop" ? 22 : 15);
    assert.ok(r.passed > 0, `never passed; fallen ${r.s.fallen}, moved ${r.s.move}, turned ${r.s.landed.turned}, ${r.tut.status}`);
    assert.equal(r.falls, 0, "without a fall");
  });
}

test("every setup has a course, its words differ, and they name the bindings in use", () => {
  for (const s of SETUPS) assert.ok(COURSES.some(c => c.setups.includes(s.id)), s.id);
  const profile = defaultControllerProfile();
  for (const course of COURSES) for (const setup of course.setups) for (const x of courseSteps(course, setup))
    assert.ok(x.how(howContext(setup, profile)).length > 20, `${course.id} ${x.id}`);
  const moved = { ...profile, bindings: { ...profile.bindings, push: { button: 3, modified: false } } };
  assert.match(courseById("explorer")!.steps.find(x => x.id === "push")!.how(howContext("explorer", moved)), /Y \/ Triangle/);
  assert.match(courseSteps(courseById("paddles")!, "experimental")[1].how(howContext("experimental", profile)), /bottom-left paddle/);
  // The paddle course fits the body: Experimental has the free leg, Simulation the weight.
  assert.deepEqual(courseSteps(courseById("paddles")!, "experimental").map(x => x.id), ["paddlefeet", "paddleleg"]);
  assert.deepEqual(courseSteps(courseById("paddles")!, "simulation").map(x => x.id), ["paddlefeet", "paddleweight"]);
});

test("toe-in words follow the feet layout", () => {
  const x = courseById("simulation")!.steps.find(s => s.id === "feet")!, base = defaultControllerProfile();
  const how = (feet: FeetLayout) => x.how(howContext("simulation", { ...base, feet }));
  assert.match(how("dpad"), /D-pad ←/);
  assert.match(how("stickY"), /pull both sticks down/);
  assert.match(how("modifier"), /pull the left stick down/);
});

// ── a fall: the words for getting up must work ──────────────────────────────

for (const s of SETUPS) test(`${s.id}: the fall prompt's words get the skater up`, () => {
  const p = setupParams(s.id), state = createState(p, 3), st: GameControlState = newSchemeState(), profile = defaultControllerProfile();
  const h: H = { axes: [0, 0, 0, 0], buttons: Array(22).fill(0), keys: [], connected: true };
  state.fallen = true;
  const exp = isExp(s.id);
  assert.match(recoverHow(howContext(s.id, profile)), exp ? /Snap a trigger/ : /A \/ Cross/);
  let k = 0;
  for (; k < 240 && state.fallen; k++) {
    h.buttons.fill(0);
    if (k >= 30 && k < 36) h.buttons[exp ? RT : A] = 1;
    step(state, setupInput({ hardware: h } as Controls, state, s.id, st, p, profile).input, p, SIM_DT, []);
  }
  assert.equal(state.fallen, false, "still down after the prompt's input");
});

// ── the career: every element, on every setup, by its own words ─────────────

/** What elementHow says for the elements the ladder uses, as a pad. Elements settle from a glide at 4.5 m/s. */
const ELEMENT_PADS: Partial<Record<ElementId, (h: H, k: number, s: Setup) => void>> = {
  glide: (h, k, s) => { if (isExp(s) ? false : k % 240 === 30) h.buttons[A] = 1; if (isExp(s) && k > 2 && k < 240 && k % 60 < 8) h.buttons[Math.floor(k / 60) % 2 ? RT : LT] = 1; },
  edge: (h, _k, s) => lean(h, s, 0.5),
  crossover: (h, k, s) => {
    if (isExp(s)) {
      // A three-turn to backward, then deeper with soft knees: test/setups.test.ts's automatic crossovers.
      lean(h, s, k < 240 ? 0.5 : 0.65);
      if (k >= 120 && k < 124) h.buttons[A] = 1;
      if (k >= 240) h.buttons[LT] = h.buttons[RT] = 0.6;
      return;
    }
    lean(h, s, 0.6);
    if (k > 60 && k % 90 < 3) h.buttons[A] = 1;
  },
  // Half a turn since 2026-11-02: test/tutorial.test.ts's measured "Turn in the air" pad, from an edge.
  jump: (h, k, s) => {
    const t = k * SIM_DT;
    if (s === "simulation") {
      const load = t >= 1 && t < 1.3;
      h.axes[0] = t < 1.3 ? 0.5 : 0;
      h.axes[2] = t < 1.3 ? 0.5 : 0;
      if (load) { h.buttons[L3] = 1; h.buttons[LT] = h.buttons[RT] = 1; }
      else if (t >= 1.4) h.buttons[LT] = h.buttons[RT] = 0.5;
      return;
    }
    if (s === "explorer" || s === "repertoire") {
      // Their own words, as measured 2026-11-02: lean, the right stick with it through the RT load, soft knees after.
      const [leanBy, arms, load] = s === "explorer" ? [0.5, 0.5, 0.25] : [0.3, 1, 0.35];
      h.axes[0] = t < 1 + load ? leanBy : 0;
      h.axes[2] = t >= 1 && t < 1 + load ? arms : 0;
      if (t >= 1 && t < 1 + load) h.buttons[RT] = 1;
      else if (t >= 1 + load + 0.1) h.buttons[RT] = 0.8;
      return;
    }
    const end = 1.35;
    h.axes[0] = h.axes[2] = t < end ? 1 : 0;
    if (t < 0.1 || (t >= 1 && t < end)) h.buttons[B] = 1;
    if (t >= 1 && t < end) h.buttons[RT] = 1;
    if (t >= end + 0.1) h.buttons[RT] = 0.7;
  },
  spin: (h, k, s) => { lean(h, s, 0.5); if (k > 120) h.buttons[Y] = 1; },
  pose: (h, k, s) => { if (k > 30) { h.buttons[A] = 1; modifier(h, s); } },
};

for (const s of SETUPS) for (const id of Object.keys(ELEMENT_PADS) as ElementId[]) test(`career on ${s.id}: "${ELEMENTS[id].title}" is done by its own words`, () => {
  const p = setupParams(s.id), state = createState(p, 4.5), st: GameControlState = newSchemeState(), profile = defaultControllerProfile();
  const h: H = { axes: [0, 0, 0, 0], buttons: Array(22).fill(0), keys: [], connected: true };
  const routine = new Choreography({ id: "t", title: "t", venue: "t", seconds: 30, routine: [id] });
  const ice = new IceGrid(p.rinkHalfLength, p.rinkHalfWidth);
  let k = 0;
  for (; k < 30 / SIM_DT && !routine.done; k++) {
    h.buttons.fill(0); h.axes = [0, 0, 0, 0];
    ELEMENT_PADS[id]!(h, k, s.id);
    const events: never[] = [];
    const mapped = setupInput({ hardware: h } as Controls, state, s.id, st, p, profile);
    step(state, mapped.input, p, SIM_DT, events, ice);
    routine.sample(state, mapped.cantilever, SIM_DT, events);
  }
  assert.ok(routine.complete, `not done in 30 s; ${routine.falls} falls, fallen ${state.fallen}`);
  assert.ok(elementHow(id, howContext(s.id, profile)).length > 20);
});

test("the career's words name the setup's pad, and no setup is told a button it does not have", () => {
  const profile = defaultControllerProfile(), how = (id: ElementId, s: Setup) => elementHow(id, howContext(s, profile));
  assert.match(how("glide", "experimental"), /Snap LT and RT/);
  assert.match(how("glide", "explorer"), /A \/ Cross/);
  assert.match(how("edge", "simulation"), /both sticks/);
  assert.match(how("edge", "explorer"), /the left stick/);
  assert.match(how("pose", "experimental"), /RB \+ A/);
  assert.match(how("pose", "simulation"), /L3 \+ A/);
  for (const id of Object.keys(ELEMENTS) as ElementId[]) for (const s of SETUPS) {
    const words = how(id, s.id);
    assert.doesNotMatch(words, /Space|Beginner|D-pad up/, `${id} on ${s.id}: keyboard or legacy words`);
    assert.ok(words.length > 20);
  }
});

test("the program course's own steps are the career's bar, not less", () => {
  const saved = { ...SCRIPTS };
  try {
    for (const id of ["crossover", "programjump", "spinfull"]) {
      SCRIPTS[id] = { speed: 4.5, pad: () => {} };
      for (const setup of ["explorer", "simulation", "experimental"] as const)
        assert.equal(play(setup, id, "dpad", 10).passed, -1, `${id} on ${setup}: hands off does not pass`);
    }
    // A straight hop turns no half revolution.
    SCRIPTS.programjump = { speed: 4.5, pad: (h, k, s) => { const t = k * SIM_DT; if (isExp(s) && k >= 2 && k < 4) h.buttons[B] = 1; if (t >= 1 && t < 1.35) { h.buttons[RT] = 0.95; if (s === "simulation") h.buttons[LT] = 0.95; } } };
    assert.equal(play("simulation", "programjump", "dpad", 8).passed, -1, "a hop is not a jump element");
    // Y let go well inside the first rotation.
    SCRIPTS.spinfull = { speed: 4.5, pad: (h, k, s) => { lean(h, s, 0.5); if (k > 120 && k < 150) h.buttons[Y] = 1; } };
    assert.equal(play("simulation", "spinfull", "dpad", 8).passed, -1, "a quarter of a spin is not a spin element");
  } finally { Object.assign(SCRIPTS, saved); }
  assert.deepEqual(courseById("program")!.steps.map(x => x.id), ["push", "edge", "crossover", "programjump", "spinfull"]);
});

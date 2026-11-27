// Task 7 — Sprint from standstill and right after fall recovery.
//
// Expected impulse magnitudes and velocity components are derived analytically
// from the solver's physical construction parameters (strokePower, kneeRate,
// strokeBeta, SPRINT_IMPULSE_MULT, SIM_DT) — never by calling sprint helpers.

import { strict as assert } from "node:assert";
import { test } from "node:test";

import {
  DEFAULT_PARAMS,
  PRESETS,
  SIM_DT,
  STOP_EPS,
  SPRINT_IMPULSE_MULT,
  SPRINT_BUFFER_MS,
  RECOVERY_DURATION_S,
  validate,
} from "../sim/params.ts";
import { createState, step } from "../sim/solver.ts";
import { ReplayRecorder, parseReplay, verifyReplay } from "../sim/replay.ts";
import { EVENT, NEUTRAL_INPUT } from "../sim/types.ts";
import type { EdgeEvent, SkaterState, SkatingInput } from "../sim/types.ts";
import { len, sin } from "../sim/math.ts";

const P = DEFAULT_PARAMS;

function induceFall(params = PRESETS.responsive): SkaterState {
  const s = createState(params, 2.0, 0);
  const ev: EdgeEvent[] = [];
  for (let i = 0; i < 600 && !s.fallen; i++) {
    step(s, { ...NEUTRAL_INPUT, weight: 1, knee: 0.45, lean: 1 }, params, SIM_DT, ev);
  }
  assert.ok(s.fallen, "fixture must fall deterministically");
  return s;
}

test("(a) sprint from standstill produces an analytically expected SPRINT_IMPULSE_MULT push and only boosts one push-off", () => {
  const kneeCmd = 0.6;
  // From rest (knee = 0, speed = 0), tick 1 bends the knee by kneeRate * dt and skips losses (speed === 0).
  // Analytical impulse per unit mass on tick 1: dv = strokePower * k1 * mult * dt.
  const k1 = Math.min(kneeCmd, P.kneeRate * SIM_DT);
  const expectedNormalSpeed1 = P.strokePower * k1 * SIM_DT;
  const expectedSprintSpeed1 = P.strokePower * k1 * SPRINT_IMPULSE_MULT * SIM_DT;
  const expectedSprintVx1 = expectedSprintSpeed1 * sin(P.strokeBeta);

  const normal = createState(P, 0, 0);
  const sprinted = createState(P, 0, 0);

  // Arm sprint on a standstill frame, then push on the next frame; compare with un-armed normal push.
  step(normal, { ...NEUTRAL_INPUT, sprint: false }, P, SIM_DT, []);
  step(sprinted, { ...NEUTRAL_INPUT, sprint: true }, P, SIM_DT, []);
  assert.equal(sprinted.sprintArmed, true, "edge-triggered sprint press at standstill arms the next push");

  // Reset knee to 0 on a fresh pair where sprint+push occur on frame 1 from exact rest so k1 is exact.
  const normalFromRest = createState(P, 0, 0);
  const sprintFromRest = createState(P, 0, 0);
  step(normalFromRest, { ...NEUTRAL_INPUT, knee: kneeCmd, weight: 0.5, push: true }, P, SIM_DT, []);
  step(sprintFromRest, { ...NEUTRAL_INPUT, knee: kneeCmd, weight: 0.5, sprint: true, push: true }, P, SIM_DT, []);

  assert.ok(Math.abs(len(normalFromRest.vel) - expectedNormalSpeed1) < 1e-12,
    `normal tick-1 speed ${len(normalFromRest.vel)} vs analytical ${expectedNormalSpeed1}`);
  assert.ok(Math.abs(len(sprintFromRest.vel) - expectedSprintSpeed1) < 1e-12,
    `sprint tick-1 speed ${len(sprintFromRest.vel)} vs analytical ${expectedSprintSpeed1}`);
  assert.ok(Math.abs(sprintFromRest.vel.x - expectedSprintVx1) < 1e-12,
    `sprint tick-1 forward vx ${sprintFromRest.vel.x} vs analytical ${expectedSprintVx1}`);
  assert.ok(len(sprintFromRest.vel) > len(normalFromRest.vel), "sprint push exceeds normal push");

  // Run out the full single stroke (strokeDuration = 0.30 s = 36 ticks total).
  const strokeTicks = Math.round(P.strokeDuration / SIM_DT);
  for (let i = 1; i < strokeTicks; i++) {
    step(normalFromRest, { ...NEUTRAL_INPUT, knee: kneeCmd, weight: 0.5 }, P, SIM_DT, []);
    step(sprintFromRest, { ...NEUTRAL_INPUT, knee: kneeCmd, weight: 0.5 }, P, SIM_DT, []);
  }
  assert.equal(sprintFromRest.sprintBoost, undefined, "boost clears once the single sprint push completes");
  assert.ok(len(sprintFromRest.vel) > len(normalFromRest.vel) * 1.6,
    `completed single sprint stroke (${len(sprintFromRest.vel).toFixed(4)} m/s) > 1.6x normal (${len(normalFromRest.vel).toFixed(4)} m/s)`);

  // Edge-triggered check: holding sprint=true continuously without releasing cannot re-arm after coming back to rest.
  const held = createState(P, 0, 0);
  step(held, { ...NEUTRAL_INPUT, sprint: true, push: true, knee: kneeCmd }, P, SIM_DT, []);
  held.vel = { x: 0, y: 0 };
  held.strokeTime = 0;
  delete held.sprintBoost;
  step(held, { ...NEUTRAL_INPUT, sprint: true }, P, SIM_DT, []);
  assert.equal(held.sprintArmed, undefined, "held sprint without release does not re-trigger");
});

test("(b) pressing sprint mid-stroke or while skating above STOP_EPS does nothing", () => {
  const startSpeed = Math.max(2.0, STOP_EPS * 10);
  const control = createState(P, startSpeed, 0);
  const midStrokeSprint = createState(P, startSpeed, 0);

  // Start a stroke on both skaters, then press sprint mid-stroke on midStrokeSprint.
  for (let i = 0; i < 60; i++) {
    const push = i === 0 || i === 45;
    const sprint = i === 5 || i === 20 || i === 45;
    step(control, { ...NEUTRAL_INPUT, knee: 0.7, weight: 0.5, push }, P, SIM_DT, []);
    step(midStrokeSprint, { ...NEUTRAL_INPUT, knee: 0.7, weight: 0.5, push, sprint }, P, SIM_DT, []);
    assert.equal(midStrokeSprint.sprintArmed, undefined, `tick ${i}: sprint must not arm at speed`);
    assert.equal(midStrokeSprint.sprintBoost, undefined, `tick ${i}: sprint must not boost mid-stroke`);
    assert.deepEqual(midStrokeSprint.vel, control.vel, `tick ${i}: velocity unchanged by mid-stroke sprint`);
    assert.deepEqual(midStrokeSprint.pos, control.pos, `tick ${i}: position unchanged by mid-stroke sprint`);
  }
});

test("(c) sprint pressed during recovery inside SPRINT_BUFFER_MS yields a sprint push on the first frame after recovery", () => {
  const rp = PRESETS.responsive;
  const s = induceFall(rp);
  const recEvents: EdgeEvent[] = [];
  step(s, { ...NEUTRAL_INPUT, push: true }, rp, SIM_DT, recEvents);
  assert.equal(recEvents.filter(e => e.type === EVENT.Recovered).length, 1);
  assert.equal(s.recovering, true, "fresh push after fall enters recovering state");

  const recTicks = Math.round(RECOVERY_DURATION_S / SIM_DT); // 30 ticks (250 ms)
  const bufferTicks = Math.round((SPRINT_BUFFER_MS / 1000) / SIM_DT); // 15 ticks (125 ms)
  // Press sprint 8 ticks (66.7 ms < 125 ms) before recovery completes -> strictly inside SPRINT_BUFFER_MS.
  const pressAtTick = recTicks - Math.floor(bufferTicks / 2);
  const recRecorder = new ReplayRecorder(rp, 0, 0);
  // Step through all recovery ticks; replay round-trip checked separately below.
  void recRecorder;

  for (let k = 1; k <= recTicks; k++) {
    const sprint = k === pressAtTick;
    step(s, { ...NEUTRAL_INPUT, sprint }, rp, SIM_DT, []);
    if (k < recTicks) {
      assert.equal(s.recovering, true, `recovery tick ${k}/${recTicks} stays in recovering`);
      assert.equal(len(s.vel), 0, "at rest throughout recovery");
    }
  }
  assert.equal(s.recovering, undefined, "recovery completed on the final recovery tick");
  assert.equal(s.sprintFromRecovery, true, "buffered sprint inside window is ready for post-recovery frame");

  // During 30 ticks of on-ice recovery (0.25 s), s.knee settled from 0 to neutral 0.35 (`30 * 3.5 / 120 >= 0.35`).
  // On the first frame after recovery with kneeCmd = 0.6, s.knee advances by kneeRate * dt from 0.35:
  const kneeCmd = 0.6;
  const kPostRec1 = Math.min(kneeCmd, 0.35 + rp.kneeRate * SIM_DT);
  const expectedSprintSpeed1 = rp.strokePower * kPostRec1 * SPRINT_IMPULSE_MULT * SIM_DT;

  // First frame after recovery: WITHOUT pressing push (push: false), buffered sprint transitions straight into sprint push!
  step(s, { ...NEUTRAL_INPUT, knee: kneeCmd, weight: 0.5, push: false }, rp, SIM_DT, []);
  assert.ok(s.strokeTime > 0, "skater transitioned straight into a push on frame 1 after recovery");
  assert.equal(s.sprintBoost, SPRINT_IMPULSE_MULT, "push on frame 1 after recovery carries SPRINT_IMPULSE_MULT");
  assert.ok(Math.abs(len(s.vel) - expectedSprintSpeed1) < 1e-12,
    `post-recovery frame-1 speed ${len(s.vel)} vs analytical sprint impulse ${expectedSprintSpeed1}`);
});

test("(d) sprint pressed during recovery outside SPRINT_BUFFER_MS expires and yields a normal push", () => {
  const rp = PRESETS.responsive;
  const s = induceFall(rp);
  step(s, { ...NEUTRAL_INPUT, push: true }, rp, SIM_DT, []);
  assert.equal(s.recovering, true);

  const recTicks = Math.round(RECOVERY_DURATION_S / SIM_DT); // 30 ticks (250 ms)
  const bufferTicks = Math.round((SPRINT_BUFFER_MS / 1000) / SIM_DT); // 15 ticks (125 ms)
  // Press sprint at k = 4 (26 ticks = 216.7 ms before recovery ends > 125 ms window) -> expires before recovery completes.
  const earlyPressTick = recTicks - (bufferTicks + 11);
  assert.ok(earlyPressTick >= 1, "early press falls inside recovery but outside buffer window");

  for (let k = 1; k <= recTicks; k++) {
    step(s, { ...NEUTRAL_INPUT, sprint: k === earlyPressTick }, rp, SIM_DT, []);
  }
  assert.equal(s.recovering, undefined, "recovery completed");
  assert.equal(s.sprintFromRecovery, undefined, "expired buffered sprint was dropped");

  // First frame after recovery: idle -> push produces an ordinary unboosted stroke.
  const kneeCmd = 0.6;
  const kPostRec1 = Math.min(kneeCmd, 0.35 + rp.kneeRate * SIM_DT);
  const expectedNormalSpeed1 = rp.strokePower * kPostRec1 * SIM_DT;

  step(s, { ...NEUTRAL_INPUT, knee: kneeCmd, weight: 0.5, push: true }, rp, SIM_DT, []);
  assert.ok(s.strokeTime > 0, "normal push started");
  assert.equal(s.sprintBoost, undefined, "expired sprint must not boost post-recovery push");
  assert.ok(Math.abs(len(s.vel) - expectedNormalSpeed1) < 1e-12,
    `post-recovery frame-1 speed ${len(s.vel)} vs analytical normal impulse ${expectedNormalSpeed1}`);
});

test("sprint parameters validate and sprint replays verify deterministically", () => {
  assert.ok(validate({ ...P, sprintImpulseMult: 1.0 }).some(e => e.includes("sprintImpulseMult")));
  assert.ok(validate({ ...P, sprintBufferMs: 0 }).some(e => e.includes("sprintBufferMs")));
  assert.deepEqual(validate({ ...P, sprintImpulseMult: 1.5, sprintBufferMs: 120, stopEps: 0.15 }), []);

  const rec = new ReplayRecorder(P, 0, 0);
  const s = createState(P, 0, 0);
  const script: Array<Partial<SkatingInput>> = [
    { sprint: true },
    { push: true, knee: 0.5 },
    { knee: 0.5 },
    { sprint: false, knee: 0.5 },
  ];
  for (const partial of script) {
    const inp: SkatingInput = { ...NEUTRAL_INPUT, ...partial };
    const ev: EdgeEvent[] = [];
    step(s, inp, P, SIM_DT, ev);
    rec.capture(inp, P, s, ev);
  }
  const clip = parseReplay(rec.toJson());
  assert.deepEqual(verifyReplay(clip), { ticks: script.length, divergence: null });
});

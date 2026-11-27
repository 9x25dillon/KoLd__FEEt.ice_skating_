// Task 8 — Backwards skating from a stopped position.
//
// Expected directions and velocities are derived analytically from construction
// parameters (initial heading, REVERSE_PUSH_IMPULSE, REVERSE_PUSH_DURATION_S,
// mass, SIM_DT) — never by calling solver/reverse functions inside the test.

import { strict as assert } from "node:assert";
import { test } from "node:test";

import {
  DEFAULT_PARAMS,
  PRESETS,
  SIM_DT,
  STOP_EPS,
  REVERSE_PUSH_IMPULSE,
  REVERSE_PUSH_DURATION_S,
  validate,
} from "../sim/params.ts";
import { createState, step } from "../sim/solver.ts";
import { ReplayRecorder, parseReplay, verifyReplay } from "../sim/replay.ts";
import { DIR, EVENT, MOVE, NEUTRAL_INPUT, TURN_KIND, codeDir } from "../sim/types.ts";
import type { EdgeEvent, SkatingInput } from "../sim/types.ts";
import { dot, len } from "../sim/math.ts";

const P = DEFAULT_PARAMS;

test("(a) from stop + backward held enters reversePush, accelerates opposite heading (< forward push), and settles into reverse skating stance", () => {
  // Test two distinct initial headings (+x and +y) so expected direction (-hx, -hy) comes purely from geometry.
  for (const h of [{ x: 1, y: 0 }, { x: 0, y: 1 }] as const) {
    const expectedDir = { x: -h.x, y: -h.y };
    const expectedTick1Speed = (REVERSE_PUSH_IMPULSE / P.mass) * (SIM_DT / REVERSE_PUSH_DURATION_S);
    const expectedTick1Vel = { x: expectedDir.x * expectedTick1Speed, y: expectedDir.y * expectedTick1Speed };

    const s = createState(P, 0, 0);
    s.heading = { ...h };
    for (const b of s.blade) b.tangent = { ...h };

    // Tick 1 from exact standstill (speed === 0 < STOP_EPS): enters reversePush and applies exact analytical dv.
    step(s, { ...NEUTRAL_INPUT, reverse: true }, P, SIM_DT, []);
    assert.equal(s.reversePush, true, "entered reversePush from standstill");
    assert.ok(Math.abs(s.vel.x - expectedTick1Vel.x) < 1e-12 && Math.abs(s.vel.y - expectedTick1Vel.y) < 1e-12,
      `tick-1 vel (${s.vel.x}, ${s.vel.y}) vs analytical (${expectedTick1Vel.x}, ${expectedTick1Vel.y})`);

    // Step through the remainder of REVERSE_PUSH_DURATION_S (30 ticks total at 120 Hz).
    const revTicks = Math.round(REVERSE_PUSH_DURATION_S / SIM_DT);
    for (let i = 1; i < revTicks; i++) {
      step(s, { ...NEUTRAL_INPUT, reverse: true }, P, SIM_DT, []);
    }
    assert.equal(s.reversePush, undefined, "reversePush transitions back to normal skating on completion");
    assert.equal(s.reversePushTime, undefined);

    // Direction matches expectedDir (-h) and speed clears dirSpeedEps so both blades classify as DIR.Backward.
    const revSpeed = len(s.vel);
    const alongExpected = s.vel.x * expectedDir.x + s.vel.y * expectedDir.y;
    assert.ok(Math.abs(alongExpected - revSpeed) < 1e-12, "motion is purely in the expected reverse direction (-heading)");
    assert.ok(dot(s.vel, s.heading) < -P.dirSpeedEps,
      `skater is in EDGEWORK reverse stance (dot(vel, heading) = ${dot(s.vel, s.heading).toFixed(4)} < -${P.dirSpeedEps})`);
    assert.equal(codeDir(s.blade[0].code), DIR.Backward, "left blade classified as DIR.Backward");
    assert.equal(codeDir(s.blade[1].code), DIR.Backward, "right blade classified as DIR.Backward");

    // Compare magnitude against a single neutral forward push from standstill: reverse push must be smaller.
    const fwd = createState(P, 0, 0);
    fwd.heading = { ...h };
    for (const b of fwd.blade) b.tangent = { ...h };
    const fwdTicks = Math.round(P.strokeDuration / SIM_DT);
    for (let i = 0; i < fwdTicks; i++) {
      step(fwd, { ...NEUTRAL_INPUT, push: i === 0 }, P, SIM_DT, []);
    }
    assert.ok(revSpeed < len(fwd.vel),
      `reversePush speed (${revSpeed.toFixed(4)} m/s) must be smaller than forward push speed (${len(fwd.vel).toFixed(4)} m/s)`);
    assert.ok(revSpeed < dot(fwd.vel, h),
      `reversePush speed (${revSpeed.toFixed(4)} m/s) is also smaller than forward longitudinal speed (${dot(fwd.vel, h).toFixed(4)} m/s)`);
  }
});

test("(b) holding backward input while moving forward above STOP_EPS does not reverse the skater", () => {
  const startSpeed = Math.max(3.0, STOP_EPS * 20);
  const control = createState(P, startSpeed, 0);
  const withReverse = createState(P, startSpeed, 0);

  for (let i = 0; i < 60; i++) {
    step(control, { ...NEUTRAL_INPUT }, P, SIM_DT, []);
    step(withReverse, { ...NEUTRAL_INPUT, reverse: true }, P, SIM_DT, []);
    assert.equal(withReverse.reversePush, undefined, `tick ${i}: must not enter reversePush at forward speed`);
    assert.ok(withReverse.vel.x > 2.8, `tick ${i}: continues moving forward in +x (${withReverse.vel.x.toFixed(3)} m/s)`);
    assert.deepEqual(withReverse.vel, control.vel, `tick ${i}: backward input at speed is a clean no-op`);
    assert.deepEqual(withReverse.heading, { x: 1, y: 0 }, "facing unchanged");
  }
});

test("(c) skater transitions from reversePush backward skating back to forward via an existing three-turn", () => {
  const mp = { ...PRESETS.responsive, movesMode: 1 };
  const s = createState(mp, 0, 0);
  const rec = new ReplayRecorder(mp, 0, 0);

  const runTick = (partial: Partial<SkatingInput>): EdgeEvent[] => {
    const inp: SkatingInput = { ...NEUTRAL_INPUT, ...partial };
    const ev: EdgeEvent[] = [];
    step(s, inp, mp, SIM_DT, ev);
    rec.capture(inp, mp, s, ev);
    return ev;
  };

  // Phase 1: standstill -> reversePush (30 ticks) -> moving in -x while facing +x (DIR.Backward).
  const revTicks = Math.round(REVERSE_PUSH_DURATION_S / SIM_DT);
  for (let i = 0; i < revTicks; i++) runTick({ reverse: true });
  assert.ok(s.vel.x < -mp.dirSpeedEps && s.heading.x > 0.99, "moving in -x with +x facing (backward skating)");

  // Phase 2: build backward stroking speed above turnMinSpeed via ordinary pushes (`back = -1` C-cuts).
  for (let i = 0; i < 420; i++) {
    runTick({ knee: 0.85, weight: 0.5, push: i % 48 === 0 });
  }
  assert.ok(len(s.vel) > 3.0 && dot(s.vel, s.heading) < -3.0,
    `built backward speed: ${len(s.vel).toFixed(2)} m/s, dot=${dot(s.vel, s.heading).toFixed(2)}`);

  // Phase 3: establish a right-back-outside/inside edge and trigger the existing three-turn (`turn: true`).
  let flips = s.flips;
  let leanSign = 1;
  const turnEvents: EdgeEvent[] = [];
  for (let i = 0; i < 360; i++) {
    if (s.flips !== flips) {
      flips = s.flips;
      leanSign = -leanSign;
    }
    const ev = runTick({
      weight: 1,
      knee: 0.45,
      lean: leanSign * -0.3,
      turn: i >= 120 && i < 130,
    });
    for (const e of ev) if (e.type === EVENT.Turn) turnEvents.push(e);
  }

  assert.equal(turnEvents.length, 1, "completed one turn from backward to forward");
  assert.equal(turnEvents[0].value, TURN_KIND.ThreeTurn, "three-turn transition executed");
  assert.equal(s.fallen, false, "stayed upright through the reverse-to-forward turn");
  assert.equal(s.move, MOVE.None, "turn completed back into normal skating");
  assert.ok(dot(s.vel, s.heading) > 2.0,
    `now skating forward (dot(vel, heading) = ${dot(s.vel, s.heading).toFixed(2)} > 0)`);
  assert.equal(codeDir(s.blade[1].code), DIR.Forward, "support blade now classified as DIR.Forward");

  // Verify the entire stop -> reversePush -> back strokes -> three-turn -> forward replay round-trips cleanly.
  const clip = parseReplay(rec.toJson());
  assert.deepEqual(verifyReplay(clip), { ticks: rec.ticks, divergence: null });
});

test("reversePush parameters validate", () => {
  assert.ok(validate({ ...P, reversePushImpulse: 0 }).some(e => e.includes("reversePushImpulse")));
  assert.ok(validate({ ...P, reversePushDuration: SIM_DT }).some(e => e.includes("reversePushDuration")));
  assert.deepEqual(validate({ ...P, reversePushImpulse: 9.1, reversePushDuration: 0.25 }), []);
});

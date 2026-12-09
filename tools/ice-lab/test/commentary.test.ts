import test from "node:test";
import assert from "node:assert/strict";
import { CommentaryBooth, BOOTH, describeJump } from "../game/commentary.ts";
import { createState } from "../sim/solver.ts";
import { PRESETS } from "../sim/params.ts";
import { MOVE, FALL } from "../sim/types.ts";
import { JUMP, JUMP_PHASE, ROTATION_CALL, EDGE_CALL } from "../sim/jump.ts";

function makeState(overrides: Partial<ReturnType<typeof createState>> = {}) {
  const s = createState(PRESETS.responsive, 4.5);
  return Object.assign(s, overrides);
}

test("commentary booth stays strictly silent in Free Skate, lessons, rookie, timed, and drills", () => {
  for (const mode of ["free", "lesson", "rookie", "timed", "armdrill"]) {
    const booth = new CommentaryBooth({ mode, venue: "outdoor-night", skaterName: "Nora" });
    assert.equal(booth.active, false, `${mode} must not activate broadcast booth`);
    const s = makeState({ tick: 120, vel: { x: 0, y: 5 } });
    const cue = booth.observe({ state: s, dt: 1 / 120, elapsed: 2.0 });
    assert.equal(cue, null, `${mode} must never emit commentary cues`);
    assert.equal(booth.history.length, 0);
  }
});

test("commentary booth is deterministic across identical runs with the same seed", () => {
  const runOnce = () => {
    const booth = new CommentaryBooth({
      mode: "career",
      venue: "championship",
      skaterName: "Elena",
      eventIndex: 4,
      rivalName: "Remi Castellan",
      seed: 4242,
    });
    const s = makeState({ tick: 10, vel: { x: 0, y: 4.2 } });
    booth.observe({ state: s, dt: 0.1, elapsed: 1.0, routineIndex: 0, routineCurrent: "glide", routineTotal: 5 });

    // Advance past opening hold so color analyst follow-up airs.
    for (let i = 0; i < 60; i++) {
      s.tick += 12;
      booth.observe({ state: s, dt: 0.1, elapsed: 1.1 + i * 0.1, routineIndex: 0, routineCurrent: "glide", routineTotal: 5 });
    }

    // Trigger a clean double Lutz landing.
    s.tick += 12;
    s.landed = {
      ...s.landed,
      tick: s.tick,
      kind: JUMP.Lutz,
      revolutions: 2,
      turned: 2.02,
      shortBy: 0,
      rotationCall: ROTATION_CALL.Clean,
      edgeCall: EDGE_CALL.Clean,
      landingQuality: 0.88,
      height: 0.46,
      fall: false,
      stepOut: false,
      twoFoot: false,
    };
    booth.observe({ state: s, dt: 0.1, elapsed: 7.5, routineIndex: 2, routineCurrent: "jump", routineTotal: 5 });
    return booth.history.map((h) => ({ id: h.id, speaker: h.speaker, text: h.text, tick: h.tick }));
  };

  const a = runOnce();
  const b = runOnce();
  assert.ok(a.length >= 3, "expected opening, color follow-up, and landing assessment");
  assert.deepEqual(a, b, "same seed and events must produce identical commentary");
  assert.equal(a[0].speaker, "play");
  assert.equal(a[1].speaker, "color");
  assert.ok(a.some((c) => c.text.includes("double Lutz")), "expected called double Lutz in booth history");
});

test("commentary booth handles technical calls, falls, recovery, spins, and closing cleanly", () => {
  const booth = new CommentaryBooth({
    mode: "career",
    venue: "grand-prix",
    skaterName: "Mina",
    eventIndex: 3,
    seed: 99,
  });
  const s = makeState({ tick: 120, vel: { x: 0, y: 4.5 } });

  // Silent during intro stillness.
  assert.equal(booth.observe({ state: s, dt: 0.1, elapsed: 0.5, inIntro: true }), null);

  // Opening airs once music starts.
  const opening = booth.observe({ state: s, dt: 0.1, elapsed: 1.0 });
  assert.ok(opening && opening.speakerName === BOOTH.play.name);

  // Wrong-edge flip landing triggers technical panel mention.
  s.tick = 400;
  s.landed = {
    ...s.landed,
    tick: 400,
    kind: JUMP.Flip,
    revolutions: 2,
    turned: 1.98,
    shortBy: 0.02,
    rotationCall: ROTATION_CALL.Clean,
    edgeCall: EDGE_CALL.Wrong,
    landingQuality: 0.65,
    fall: false,
    stepOut: false,
    twoFoot: false,
  };
  const tech = booth.observe({ state: s, dt: 5.0, elapsed: 6.0 });
  assert.ok(tech && tech.text.toLowerCase().includes("edge"));

  // Non-jump fall and compassionate recovery.
  s.tick = 900;
  s.fallen = true;
  s.fallReason = FALL.LeanExceeded;
  const fallCue = booth.observe({ state: s, dt: 6.0, elapsed: 12.0 });
  assert.ok(fallCue && fallCue.priority === 4);

  // Stand back up and skate cleanly for >1.6 s.
  s.fallen = false;
  s.fallReason = FALL.None;
  s.vel = { x: 0, y: 3.5 };
  for (let i = 0; i < 60; i++) {
    s.tick += 12;
    booth.observe({ state: s, dt: 0.1, elapsed: 12.1 + i * 0.1 });
  }
  assert.ok(
    booth.history.some((c) => c.id.startsWith("recover.")),
    "expected supportive recovery color line after standing up",
  );

  // Spin Level 4 completion.
  s.tick += 24;
  s.move = MOVE.None;
  const spinCue = booth.observe({ state: s, dt: 4.0, elapsed: 20.0, completedSpinLevel: 4 });
  assert.ok(spinCue && spinCue.text.includes("Level 4"));

  // Program finishes.
  s.tick += 24;
  const closing = booth.observe({
    state: s,
    dt: 0.1,
    elapsed: 120.0,
    finished: true,
    routineDone: true,
    routineComplete: true,
    routineFalls: 1,
  });
  assert.ok(closing && closing.phase === "closing");
});

test("describeJump formats jump revolutions and kinds into natural broadcast wording", () => {
  const base = makeState().landed;
  assert.equal(describeJump({ ...base, kind: JUMP.Axel, revolutions: 2 }), "double Axel");
  assert.equal(describeJump({ ...base, kind: JUMP.Toeloop, revolutions: 3 }), "triple toe loop");
  assert.equal(describeJump({ ...base, kind: JUMP.Salchow, revolutions: 4 }), "quadruple Salchow");
  assert.equal(describeJump({ ...base, kind: 255, revolutions: 0 }), "jump");
});

test("commentary booth never mutates solver state", () => {
  const booth = new CommentaryBooth({ mode: "exhibition", venue: "gala", skaterName: "Sora", seed: 7 });
  const s = makeState({ tick: 60, vel: { x: 2.5, y: 3.5 }, lean: 0.45, flow: 0.8 });
  s.jump.phase = JUMP_PHASE.Air;
  s.jump.kind = JUMP.Loop;
  const before = JSON.stringify(s);
  booth.observe({ state: s, dt: 0.1, elapsed: 2.0 });
  assert.equal(JSON.stringify(s), before);
});

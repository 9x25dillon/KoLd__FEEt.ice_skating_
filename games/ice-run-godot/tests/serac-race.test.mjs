import { test } from "node:test";
import assert from "node:assert/strict";
import { IceEngine } from "../bridge/engine.mjs";

function hardware(push = false) {
  const buttons = Array(16).fill(0);
  buttons[0] = push ? 1 : 0;
  return { connected: true, axes: [0, 0, 0, 0], buttons, keys: [] };
}

function startSerac(setup) {
  const engine = new IceEngine();
  engine.configure({ setup, beginner: false, cruise: false });
  const frame = engine.start({ mode: "serac" });
  return { engine, frame };
}

test("Serac starts from rest with the race blade and no rink warning", () => {
  for (const setup of ["simulation", "explorer"]) {
    const { engine, frame } = startSerac(setup);
    assert.equal(frame.mode, "serac");
    assert.equal(frame.state.vel.x, 0);
    assert.equal(frame.state.vel.y, 0);
    assert.equal(engine.params.rocker, 22);
    assert.equal(frame.ahead, null);
    assert.equal(frame.serac.track, "serac-act1-v2");
    assert.equal(frame.serac.distance, 0);
  }
});

test("the controller push is accepted below 5 m/s and visibly gated above it", () => {
  for (const setup of ["simulation", "explorer"]) {
    const { engine } = startSerac(setup);
    engine.advance({ hardware: hardware(true) }, 1);
    assert.ok(engine.snapshot().serac.speed > 0, setup);
    let stopped = false;
    for (let i = 0; i < 1200 && !engine.finished; i++) {
      const before = engine.snapshot().serac.pushingWorks;
      const frame = engine.advance({ hardware: hardware(true) }, 1);
      if (before && !frame.serac.pushingWorks) stopped = true;
    }
    assert.equal(stopped, true, setup);
  }
});

test("Serac replay uses the downhill surface", () => {
  const { engine } = startSerac("simulation");
  for (let i = 0; i < 120; i++)
    engine.advance({ hardware: hardware(i === 0) }, 1);
  const clip = engine.exportReplay();
  const replay = new IceEngine();
  replay.configure({ setup: "simulation", beginner: false, cruise: false });
  replay.start({ mode: "serac" });
  replay.replay(clip);
  while (!replay.finished && replay.player.index < 120) replay.advance({}, 1);
  assert.equal(replay.player.divergence, null);
});

import "./own-saves.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { IceEngine } from "../bridge/engine.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const godot = process.env.GODOT_BIN || "godot4";
const none =
  spawnSync(godot, ["--version"], { encoding: "utf8" }).status !== 0 &&
  `no Godot (${godot})`;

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
  // Loaded from ordinary skating: the clip itself says it was skated on the slope.
  replay.start({ mode: "free" });
  const first = replay.replay(clip);
  assert.equal(first.mode, "serac");
  assert.equal(first.serac.replay, true);
  assert.equal(engine.snapshot().serac.replay, false);
  while (!replay.finished && replay.player.index < 120) replay.advance({}, 1);
  assert.equal(replay.player.divergence, null);
  const other = JSON.stringify({ ...JSON.parse(clip), track: "serac-act9" });
  assert.throws(() => replay.replay(other), /another Serac track/);
});

// The first slope faced down and carried no normals: every rule above passed and the player saw nothing.
test("the slope is drawn: facing up, lit, on the track's own fall and width", { skip: none }, () => {
  const run = spawnSync(
    godot,
    ["--headless", "--path", root, "--script", "res://tools/serac_check.gd"],
    { encoding: "utf8", timeout: 60000 },
  );
  const line = run.stdout.split("\n").find((l) => l.startsWith("RESULT "));
  assert.ok(line, run.stdout + run.stderr);
  const seen = JSON.parse(line.slice(7));
  assert.ok(seen.triangles > 4000);
  assert.equal(seen.up, seen.triangles);
  assert.equal(seen.lit, seen.triangles);
  assert.ok(Math.abs(seen.drop - seen.trackDrop) < 0.05, line);
  assert.ok(Math.abs(seen.startWidth - seen.corridor) < 0.05, line);
  assert.ok(seen.poles >= 60);
  assert.ok(seen.outdoors, "starting a mode leaves the rink's own room alone");
  assert.ok(seen.racing && seen.back, line);
  assert.ok(seen.past > 2.9, "she keeps moving past the last sample: " + line);
});

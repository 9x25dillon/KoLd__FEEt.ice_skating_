import { strict as assert } from "node:assert";
import { test } from "node:test";
import { CIRCUIT_NODES, CircuitCourse } from "../game/circuit.ts";
import { RINK, STONE_BODY } from "../game/rink.ts";
import { venueById } from "../game/venues.ts";
import { createState } from "../sim/solver.ts";
import { PRESETS } from "../sim/params.ts";
import { MOVE } from "../sim/types.ts";
import { JUMP_PHASE } from "../sim/jump.ts";

test("all 6 silicon-bus circuit pads sit inside RINK and stay clear of every PCB component", () => {
  const bus = venueById("silicon-bus")!;
  assert.equal(CIRCUIT_NODES.length, 6);
  assert.equal(new Set(CIRCUIT_NODES.map(n => n.id)).size, CIRCUIT_NODES.length);
  for (const node of CIRCUIT_NODES) {
    assert.ok(node.x - node.r > RINK.minX + 1 && node.x + node.r < RINK.maxX - 1, `${node.id} x inside boards`);
    assert.ok(node.y - node.r > RINK.minY + 1 && node.y + node.r < RINK.maxY - 1, `${node.id} y inside boards`);
    for (const stone of bus.stones!) {
      const dist = Math.hypot(node.x - stone.x, node.y - stone.y);
      assert.ok(dist > stone.r + STONE_BODY + 2, `${node.id} clear of component at (${stone.x},${stone.y})`);
    }
  }
});

test("CircuitCourse progresses through all 6 pads (pads, clean clock, airborne jump, 360 spin) and tracks voltage/current/charge", () => {
  const course = new CircuitCourse();
  const s = createState(PRESETS.responsive, 4.2);

  // Pad 1: Power Rail
  s.pos = { x: 0, y: 6 }; s.vel = { x: 0, y: 4.0 };
  assert.equal(course.sample(s, 1 / 60), true);
  assert.equal(course.cleared, 1);

  // Pad 2: West Bus
  s.pos = { x: -16, y: 18 }; s.vel = { x: 0, y: 3.5 };
  assert.equal(course.sample(s, 1 / 60), true);

  // Pad 3: Clock Gate
  s.pos = { x: 0, y: 18 }; s.vel = { x: 4.2, y: 0 };
  assert.equal(course.sample(s, 1 / 60), true);

  // Pad 4: Cap Bank
  s.pos = { x: 16, y: 18 }; s.vel = { x: 0, y: 3.2 };
  assert.equal(course.sample(s, 1 / 60), true);

  // Pad 5: High-V Bridge requires airborne clearance
  s.pos = { x: 0, y: 28 }; s.vel = { x: 0, y: 3.5 }; s.jump.z = 0; s.jump.phase = JUMP_PHASE.None;
  assert.equal(course.sample(s, 1 / 60), false, "grounded pass does not clear high-voltage bridge");
  s.jump.z = 0.25; s.jump.phase = JUMP_PHASE.Air;
  assert.equal(course.sample(s, 1 / 60), true, "airborne pass clears bridge");

  // Pad 6: Output Pin requires full 360+ spin
  s.jump.z = 0; s.jump.phase = JUMP_PHASE.None;
  s.pos = { x: 0, y: 38 }; s.move = MOVE.Spin; s.spin.swept = Math.PI;
  assert.equal(course.sample(s, 1 / 60), false, "half spin does not close output circuit");
  s.spin.swept = Math.PI * 2.1;
  assert.equal(course.sample(s, 1 / 60), true);

  const snap = course.snapshot();
  assert.equal(snap.done, true);
  assert.equal(snap.cleared, 6);
  assert.ok(snap.score >= 2350);
  assert.ok(snap.voltageV > 3.3 && snap.currentMa > 0);
});

// A venue's stones (game/venues.ts Venue.stones; the frozen river's boulder, owner 2026-12-11):
// game/rink.ts answers her against a stone exactly as against the boards. A bounce, a fall above
// CRASH_SPEED, the learner's slide; and nothing at all for a venue without stones.
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { setupParams } from "../game/setups.ts";
import { CRASH_SPEED, STONE_BODY, resolveRinkCollision, stoneHit } from "../game/rink.ts";
import { venueById } from "../game/venues.ts";
import { createState, step } from "../sim/solver.ts";
import { FALL, NEUTRAL_INPUT } from "../sim/types.ts";
import type { SkaterState } from "../sim/types.ts";
import { SIM_DT } from "../sim/params.ts";
import type { Params } from "../sim/params.ts";

const STONE = venueById("frozen-river")!.stones![0];

/** Heading straight at the stone's centre from `gap` metres short of touching it. */
function toward(p: Params, speed: number, gap: number): SkaterState {
  const s = createState(p, speed);
  const x = STONE.x - (STONE.r + STONE_BODY + gap), y = STONE.y;
  s.heading = { x: 1, y: 0 }; s.vel = { x: speed, y: 0 }; s.pos = { x, y };
  for (const b of s.blade) { b.tangent = { ...s.heading }; b.contact = { x, y }; }
  return s;
}

function skate(p: Params, s: SkaterState, seconds: number, stones = [STONE]) {
  let closest = Infinity, fell = false;
  for (let k = 0; k < seconds / SIM_DT; k++) {
    const ev: never[] = [];
    step(s, NEUTRAL_INPUT, p, SIM_DT, ev);
    resolveRinkCollision(s, ev, p, stones);
    fell ||= s.fallen;
    closest = Math.min(closest, Math.hypot(s.pos.x - STONE.x, s.pos.y - STONE.y));
  }
  return { closest, fell };
}

test("a stone's reach is its radius and her body: inside, the normal points into the stone", () => {
  assert.equal(stoneHit(STONE.x + STONE.r + STONE_BODY + 0.01, STONE.y, STONE), null);
  const hit = stoneHit(STONE.x - STONE.r, STONE.y, STONE)!;
  assert.ok(Math.abs(hit.nx - 1) < 1e-12 && Math.abs(hit.ny) < 1e-12, "she is west of it, so into it is east");
  assert.ok(Math.abs(hit.penetration - STONE_BODY) < 1e-12);
  assert.ok(stoneHit(STONE.x, STONE.y, STONE)!.penetration > 0, "dead centre still pushes her out");
});

test("gliding slowly into the stone she bounces off it and stays up, never inside its reach", () => {
  const p = setupParams("simulation");
  const s = toward(p, 2, 0.5);
  const run = skate(p, s, 2);
  assert.equal(run.fell, false);
  assert.ok(run.closest >= STONE.r + STONE_BODY - 0.02, `came within ${run.closest.toFixed(3)} m of its centre`);
  assert.ok(s.vel.x < 0, "she comes back off it");
});

test("into it faster than the boards' crash speed, she falls, as on the boards", () => {
  const p = setupParams("simulation");
  const s = toward(p, CRASH_SPEED + 1.5, 0.2);
  const run = skate(p, s, 1);
  assert.equal(run.fell, true);
  assert.equal(s.fallReason, FALL.Collision);
});

test("the learner's boards hold for stones too: no bounce, no crash, back outside its reach", () => {
  const p: Params = { ...setupParams("simulation"), boardsAssistMode: 1 };
  const s = toward(p, CRASH_SPEED + 1.5, 0.2);
  const run = skate(p, s, 1);
  assert.equal(run.fell, false);
  assert.ok(Math.hypot(s.pos.x - STONE.x, s.pos.y - STONE.y) >= STONE.r + STONE_BODY - 1e-9);
});

test("without stones (every other venue) the same glide passes straight through the spot", () => {
  const p = setupParams("simulation");
  const s = toward(p, 2, 0.5);
  const run = skate(p, s, 1.2, []);
  assert.ok(run.closest < 0.5, "nothing there to stop her");
});

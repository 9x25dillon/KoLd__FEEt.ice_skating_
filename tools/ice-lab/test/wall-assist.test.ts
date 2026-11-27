// Task 9 — Wall repulsion assist in beginner and tutorial modes.
//
// Expected positions and velocities are derived directly from rink geometry
// (`RINK.maxX`, `RINK.maxY`, `WALL_PUSH_EPS`, `WALL_DAMPING`, `WALL_SLIDE_IMPULSE`,
// `CRASH_SPEED`, `RESTITUTION`) — never by calling `resolveRinkCollision` to
// compute expectations.

import { strict as assert } from "node:assert";
import { test } from "node:test";

import {
  RINK,
  CRASH_SPEED,
  RESTITUTION,
  WALL_PUSH_EPS,
  WALL_SLIDE_IMPULSE,
  WALL_DAMPING,
  rinkHit,
  rinkContacts,
  resolveRinkCollision,
  isWallAssistMode,
} from "../game/rink.ts";
import type { RinkBounds, RinkCollisionMode } from "../game/rink.ts";
import { createState, step } from "../sim/solver.ts";
import { PRESETS, SIM_DT } from "../sim/params.ts";
import { EVENT, FALL, NEUTRAL_INPUT } from "../sim/types.ts";
import type { EdgeEvent, SkaterState } from "../sim/types.ts";
import { len } from "../sim/math.ts";

function makeSkater(x: number, y: number, vx: number, vy: number, hx = 1, hy = 0): SkaterState {
  const s = createState(PRESETS.assisted, 0, 0);
  s.pos = { x, y };
  s.vel = { x: vx, y: vy };
  const hn = Math.hypot(hx, hy) || 1;
  s.heading = { x: hx / hn, y: hy / hn };
  return s;
}

test("(a) skater driven into a wall in beginner and tutorial modes ends up outside the wall with zero inward velocity and tangential slide", () => {
  for (const mode of ["beginner", "tutorial"] as const) {
    assert.equal(isWallAssistMode(mode), true);

    // 1.2 m past the flat +Y board (maxY = 46), angled impact with vy = 5.0 (> CRASH_SPEED = 3.5) and vx = 2.0.
    // Geometric expectations:
    //   normal = (0, 1), penetration = 47.2 - 46 = 1.2
    //   pushed-out y = 47.2 - (1.2 + WALL_PUSH_EPS) = RINK.maxY - WALL_PUSH_EPS
    //   inward velocity vy = 0
    //   tangential velocity vx = 2.0 * WALL_DAMPING + WALL_SLIDE_IMPULSE
    const s = makeSkater(0, RINK.maxY + 1.2, 2.0, CRASH_SPEED + 1.5, 1, 0);
    const events: EdgeEvent[] = [];
    resolveRinkCollision(s, events, { mode });

    const expectedX = 0;
    const expectedY = RINK.maxY - WALL_PUSH_EPS;
    const expectedVx = 2.0 * WALL_DAMPING + WALL_SLIDE_IMPULSE;
    const expectedVy = 0;

    assert.equal(rinkHit(s.pos.x, s.pos.y), null, `${mode}: skater pushed back onto the ice (outside the wall)`);
    assert.ok(Math.abs(s.pos.x - expectedX) < 1e-12 && Math.abs(s.pos.y - expectedY) < 1e-12,
      `${mode}: pos (${s.pos.x}, ${s.pos.y}) vs geometric (${expectedX}, ${expectedY})`);
    assert.ok(Math.abs(s.vel.y - expectedVy) < 1e-12, `${mode}: zero inward velocity into +Y wall (got ${s.vel.y})`);
    assert.ok(Math.abs(s.vel.x - expectedVx) < 1e-12,
      `${mode}: tangential slide ${s.vel.x} vs geometric ${expectedVx}`);
    assert.equal(s.fallen, false, `${mode}: never crashes on the boards even above CRASH_SPEED`);
    assert.equal(events.length, 0);

    // Dead-perpendicular 90-deg wall hit (vx = 0, vy = 4.0) still receives WALL_SLIDE_IMPULSE so it does not stop dead.
    const perp = makeSkater(0, RINK.maxY + 0.5, 0, 4.0, 1, 0);
    resolveRinkCollision(perp, [], { mode });
    assert.equal(rinkHit(perp.pos.x, perp.pos.y), null);
    assert.ok(Math.abs(perp.pos.y - (RINK.maxY - WALL_PUSH_EPS)) < 1e-12);
    assert.ok(Math.abs(perp.vel.y) < 1e-12, "zero inward velocity");
    assert.ok(Math.abs(Math.abs(perp.vel.x) - WALL_SLIDE_IMPULSE) < 1e-12,
      `head-on hit glides along wall at WALL_SLIDE_IMPULSE (${perp.vel.x})`);
  }
});

test("(b) non-assist modes (arcade, sim, simulation, career, default) preserve legacy hard collision and bounce", () => {
  const nonAssistModes: Array<RinkCollisionMode | undefined> = ["arcade", "sim", "simulation", "career", "competitive", undefined];
  for (const mode of nonAssistModes) {
    assert.equal(isWallAssistMode(mode), false);

    // Hard hit (vy = CRASH_SPEED + 1.5 > CRASH_SPEED): crashes with FALL.Collision and reflects vy by RESTITUTION.
    const vyIn = CRASH_SPEED + 1.5;
    const hard = makeSkater(0, RINK.maxY + 1.2, 2.0, vyIn, 1, 0);
    const hardEvents: EdgeEvent[] = [];
    resolveRinkCollision(hard, hardEvents, mode ? { mode } : undefined);

    const expectedHardY = RINK.maxY;
    const expectedHardVy = -vyIn * RESTITUTION;
    assert.ok(Math.abs(hard.pos.y - expectedHardY) < 1e-12, `${String(mode)}: snapped to RINK.maxY`);
    assert.ok(Math.abs(hard.vel.x - 2.0) < 1e-12, `${String(mode)}: tangential velocity untouched`);
    assert.ok(Math.abs(hard.vel.y - expectedHardVy) < 1e-12,
      `${String(mode)}: reflected vy ${hard.vel.y} vs ${expectedHardVy}`);
    assert.equal(hard.fallen, true, `${String(mode)}: hard board hit causes FALL.Collision`);
    assert.equal(hard.fallReason, FALL.Collision);
    assert.equal(hardEvents.length, 1);
    assert.equal(hardEvents[0].type, EVENT.Fall);

    // Soft hit (vy = 2.0 < CRASH_SPEED): bounces back with -2.0 * RESTITUTION instead of sliding with vy = 0.
    const soft = makeSkater(0, RINK.maxY + 0.5, 2.0, 2.0, 1, 0);
    resolveRinkCollision(soft, [], mode ? { mode } : undefined);
    assert.ok(Math.abs(soft.pos.y - RINK.maxY) < 1e-12);
    assert.ok(Math.abs(soft.vel.y - (-2.0 * RESTITUTION)) < 1e-12);
    assert.equal(soft.fallen, false);
  }
});

test("(c) skater driven into a two-wall corner in assist mode resolves iteratively and does not get wedged", () => {
  // 1. Sharp right-angle two-contact seam (`corner: 0`) at (maxX, maxY) = (28, 46):
  const sharpRink: RinkBounds = { ...RINK, corner: 0 };
  const startX = sharpRink.maxX + 0.6;
  const startY = sharpRink.maxY + 0.4;
  const contacts = rinkContacts(startX, startY, sharpRink);
  assert.equal(contacts.length, 2, "two simultaneous orthogonal wall contacts at right-angle corner");

  const cornerSkater = makeSkater(startX, startY, 3.0, 2.0, 0.8, 0.6);
  resolveRinkCollision(cornerSkater, [], { mode: "beginner", rink: sharpRink });

  // Geometric expectation: pushed out along both normals (-x by 0.6 + EPS, -y by 0.4 + EPS)
  // to (maxX - WALL_PUSH_EPS, maxY - WALL_PUSH_EPS), zero inward velocity on BOTH walls, and sliding out!
  const expectedCornerX = sharpRink.maxX - WALL_PUSH_EPS;
  const expectedCornerY = sharpRink.maxY - WALL_PUSH_EPS;
  assert.equal(rinkContacts(cornerSkater.pos.x, cornerSkater.pos.y, sharpRink).length, 0, "resolved outside both walls");
  assert.ok(Math.abs(cornerSkater.pos.x - expectedCornerX) < 1e-12,
    `corner x ${cornerSkater.pos.x} vs geometric ${expectedCornerX}`);
  assert.ok(Math.abs(cornerSkater.pos.y - expectedCornerY) < 1e-12,
    `corner y ${cornerSkater.pos.y} vs geometric ${expectedCornerY}`);
  assert.ok(cornerSkater.vel.x <= 1e-12 && cornerSkater.vel.y <= 1e-12,
    `no velocity component points into either +X or +Y wall: (${cornerSkater.vel.x}, ${cornerSkater.vel.y})`);
  assert.ok(len(cornerSkater.vel) >= WALL_SLIDE_IMPULSE - 1e-12,
    `slides out along an open wall instead of wedging at zero speed: ${len(cornerSkater.vel)}`);
  assert.equal(cornerSkater.fallen, false);

  // Sustained 1.0 s (120 ticks) drive straight into the right-angle corner seam: skater escapes > 1 m along the wall.
  const driven = makeSkater(sharpRink.maxX - 0.1, sharpRink.maxY - 0.1, 3.0, 2.5, 0.8, 0.6);
  for (let i = 0; i < 120; i++) {
    driven.vel.x += 4.0 * SIM_DT;
    driven.vel.y += 3.5 * SIM_DT;
    driven.pos.x += driven.vel.x * SIM_DT;
    driven.pos.y += driven.vel.y * SIM_DT;
    resolveRinkCollision(driven, [], { mode: "tutorial", rink: sharpRink });
    assert.equal(rinkContacts(driven.pos.x, driven.pos.y, sharpRink).length, 0, `tick ${i}: never stuck inside seam`);
    assert.equal(driven.fallen, false);
  }
  // Over 1.0 s (120 ticks), baseline slide alone covers WALL_SLIDE_IMPULSE * 1.0 = 0.25 m;
  // iterative damped accumulation against the opposing push carries the skater > 3x that (> 0.75 m).
  const distFromCorner = Math.hypot(sharpRink.maxX - driven.pos.x, sharpRink.maxY - driven.pos.y);
  assert.ok(distFromCorner > WALL_SLIDE_IMPULSE * 3.0,
    `escaped ${distFromCorner.toFixed(2)} m away from the right-angle corner (> ${(WALL_SLIDE_IMPULSE * 3.0).toFixed(2)} m)`);

  // 2. Default rounded RINK (`corner: 9`) with live solver ticks driven diagonally into the (+X, +Y) corner:
  const diag = Math.SQRT1_2;
  const rounded = createState(PRESETS.assisted, 0, 0);
  rounded.pos = { x: 24, y: 42 };
  rounded.heading = { x: diag, y: diag };
  for (const b of rounded.blade) b.tangent = { x: diag, y: diag };
  rounded.vel = { x: 4.5 * diag, y: 4.5 * diag };
  for (let i = 0; i < 180; i++) {
    step(rounded, { ...NEUTRAL_INPUT, push: i % 36 === 0, knee: 0.6 }, PRESETS.assisted, SIM_DT, []);
    resolveRinkCollision(rounded, [], { mode: "tutorial" });
    assert.equal(rinkHit(rounded.pos.x, rounded.pos.y), null, `rounded corner tick ${i}: outside wall`);
    assert.equal(rounded.fallen, false, `rounded corner tick ${i}: stays standing`);
    assert.ok(len(rounded.vel) >= WALL_SLIDE_IMPULSE * 0.9, `rounded corner tick ${i}: keeps moving (${len(rounded.vel).toFixed(3)} m/s)`);
  }
});

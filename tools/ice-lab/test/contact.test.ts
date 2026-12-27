// Unit tests for soft boards and partner body contact (game/contact.ts).
// Uses exact arithmetic only (never libm Math.sin/cos/tan).
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createState } from "../sim/solver.ts";
import { JUMP_PHASE } from "../sim/jump.ts";
import type { EdgeEvent } from "../sim/types.ts";
import { GAME_PARAMS } from "../game/controls.ts";
import { RINK, CRASH_SPEED } from "../game/rink.ts";
import {
  BODY_RADIUS,
  PARTNER_RADIUS,
  REPORT_SPEED,
  SOFT_RESTITUTION,
  boardsImpact,
  bodyHit,
  resolveBodyContact,
  separatePartners,
} from "../game/contact.ts";

test("bodyHit shrinks the rink boundary by BODY_RADIUS", () => {
  const midY = (RINK.minY + RINK.maxY) / 2;
  assert.equal(bodyHit(0, midY), null);
  assert.equal(bodyHit(RINK.maxX - BODY_RADIUS - 0.05, midY), null);
  const hit = bodyHit(RINK.maxX - BODY_RADIUS + 0.1, midY);
  assert.ok(hit !== null);
  assert.ok(Math.abs(hit.nx - 1) < 1e-9);
  assert.ok(Math.abs(hit.penetration - 0.1) < 1e-9);
});

test("boardsImpact reports hits without mutating skater state", () => {
  const s = createState(GAME_PARAMS);
  s.pos.x = RINK.maxX + 0.05;
  s.pos.y = 18;
  s.vel.x = 2;
  s.vel.y = 0;
  const hit = boardsImpact(s);
  assert.ok(hit !== null);
  assert.equal(hit.kind, "boards");
  // Within rounding: the boards' normal comes from rink.ts, which uses the platform's own hypot.
  assert.ok(Math.abs(hit.speed - 2) < 1e-9);
  assert.equal(hit.fall, false);
  assert.equal(s.pos.x, RINK.maxX + 0.05, "position unchanged");
  assert.equal(s.vel.x, 2, "velocity unchanged");

  // Too slow to report.
  s.vel.x = REPORT_SPEED * 0.5;
  assert.equal(boardsImpact(s), null);
});

test("resolveBodyContact bounces softly, flags hard crashes, and honors boardsAssistMode", () => {
  const s = createState(GAME_PARAMS);
  const events: EdgeEvent[] = [];
  s.pos.x = RINK.maxX - BODY_RADIUS + 0.1;
  s.pos.y = 18;
  s.vel.x = 2;
  s.vel.y = 0;
  const touch = resolveBodyContact(s, events, { boardsAssistMode: 0 });
  assert.ok(touch !== null);
  assert.equal(touch.fall, false);
  assert.ok(s.pos.x <= RINK.maxX - BODY_RADIUS + 1e-9);
  assert.ok(Math.abs(s.vel.x - -2 * SOFT_RESTITUTION) < 1e-9);
  assert.equal(s.fallen, false);

  // Hard crash falls when boards assist is off.
  s.pos.x = RINK.maxX - BODY_RADIUS + 0.1;
  s.vel.x = CRASH_SPEED + 1;
  const crash = resolveBodyContact(s, events, { boardsAssistMode: 0 });
  assert.ok(crash !== null && crash.fall === true);
  assert.equal(s.fallen, true);
  assert.equal(events.length, 1);

  // With boardsAssistMode on, no bounce and no fall.
  const assisted = createState(GAME_PARAMS);
  const assistedEvents: EdgeEvent[] = [];
  assisted.pos.x = RINK.maxX - BODY_RADIUS + 0.1;
  assisted.pos.y = 18;
  assisted.vel.x = CRASH_SPEED + 2;
  assisted.vel.y = 3;
  const gentle = resolveBodyContact(assisted, assistedEvents, { boardsAssistMode: 1 });
  assert.ok(gentle !== null && gentle.fall === false);
  assert.equal(assisted.fallen, false);
  assert.equal(assistedEvents.length, 0);
  assert.ok(assisted.vel.y > 0, "keeps speed along the boards");
});

test("separatePartners separates overlapping grounded partners and skips airborne or fallen skaters", () => {
  const a = createState(GAME_PARAMS);
  const b = createState(GAME_PARAMS);
  a.pos.x = 0; a.pos.y = 18; a.vel.x = 1; a.vel.y = 0;
  b.pos.x = 0.2; b.pos.y = 18; b.vel.x = -1; b.vel.y = 0;

  const hit = separatePartners(a, b);
  assert.ok(hit !== null);
  assert.equal(hit.kind, "partner");
  assert.ok(Math.abs((b.pos.x - a.pos.x) - 2 * PARTNER_RADIUS) < 1e-9);
  assert.ok(a.vel.x < 1 && b.vel.x > -1);

  // Airborne throw leaves both untouched.
  a.pos.x = 0; b.pos.x = 0.1;
  b.jump.phase = JUMP_PHASE.Air;
  assert.equal(separatePartners(a, b), null);
  assert.equal(a.pos.x, 0);
  assert.equal(b.pos.x, 0.1);

  // Fallen skater leaves both untouched.
  b.jump.phase = JUMP_PHASE.None;
  a.fallen = true;
  assert.equal(separatePartners(a, b), null);
});

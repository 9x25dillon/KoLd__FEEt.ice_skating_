// Unit tests for blade route planning and progression ladder (game/route.ts).
// Uses exact arithmetic only (never libm Math.sin/cos/tan).
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { SIM_DT } from "../sim/params.ts";
import { createState } from "../sim/solver.ts";
import type { JumpResult } from "../sim/types.ts";
import { JUMP, JUMP_NONE, EDGE_CALL, ROTATION_CALL } from "../sim/jump.ts";
import { GAME_PARAMS } from "../game/controls.ts";
import { RINK } from "../game/rink.ts";
import {
  BladeRoute,
  CLIMB,
  EULER,
  LADDER,
  RouteLadder,
  SLIP,
  airFor,
  clearance,
  codeOf,
  planRoute,
  sayJumps,
  speedFor,
} from "../game/route.ts";

const landing = (tick: number, kind: number, revolutions: number, over: Partial<JumpResult> = {}): JumpResult => ({
  tick,
  kind,
  revolutions,
  turned: revolutions,
  shortBy: 0,
  rotationCall: ROTATION_CALL.Clean,
  edgeCall: EDGE_CALL.Clean,
  toe: true,
  takeoffQuality: 0.85,
  landingQuality: 0.85,
  height: 0.45,
  airTime: 0.5,
  peakOmega: 14,
  twoFoot: false,
  stepOut: false,
  fall: false,
  armed: false,
  direction: 1,
  ...over,
});

test("codeOf, sayJumps, speedFor, and airFor format and bound jump wants", () => {
  assert.equal(codeOf([{ kind: JUMP.Toeloop, revolutions: 1 }]), "1T");
  assert.equal(codeOf([{ kind: JUMP.Flip, revolutions: 2 }, { kind: EULER, revolutions: 1 }, { kind: JUMP.Salchow, revolutions: 2 }]), "2F+1Eu+2S");
  assert.ok(sayJumps([{ kind: JUMP.Axel, revolutions: 1 }]).toLowerCase().includes("axel"));
  assert.equal(airFor({ kind: EULER, revolutions: 1 }), 0.26);
  assert.ok(speedFor({ kind: JUMP.Lutz, revolutions: 3 }) > speedFor({ kind: JUMP.Toeloop, revolutions: 1 }));
});

test("clearance is positive inside the rink, negative outside, and shrinks around stones", () => {
  const cx = (RINK.minX + RINK.maxX) / 2;
  const cy = (RINK.minY + RINK.maxY) / 2;
  assert.ok(clearance(cx, cy) > 10);
  assert.ok(clearance(RINK.maxX + 1, cy) < 0);
  const stone = { x: cx, y: cy, r: 1.5, height: 1.2 };
  assert.ok(clearance(cx + 2.0, cy, [stone]) < clearance(cx + 2.0, cy));
});

test("RouteLadder climbs on consecutive clean landings and slips on consecutive misses", () => {
  const ladder = new RouteLadder(0);
  const s = createState(GAME_PARAMS);
  let tick = 10;
  for (let i = 0; i < CLIMB; i++) {
    s.landed = landing(tick++, JUMP.Toeloop, 1);
    const moved = ladder.read(s);
    assert.equal(moved, i === CLIMB - 1);
  }
  assert.equal(ladder.rung, 1);

  for (let i = 0; i < SLIP; i++) {
    s.landed = landing(tick++, JUMP.Salchow, 1, { fall: true });
    const moved = ladder.read(s);
    assert.equal(moved, i === SLIP - 1);
  }
  assert.equal(ladder.rung, 0);

  // Hops (JUMP_NONE) do not move the ladder.
  s.landed = landing(tick++, JUMP_NONE, 0);
  assert.equal(ladder.read(s), false);
  assert.equal(ladder.rung, 0);

  // Asked targets never advance or drop the rung.
  ladder.asked = [{ kind: JUMP.Axel, revolutions: 1 }];
  for (let i = 0; i < CLIMB + 1; i++) {
    s.landed = landing(tick++, JUMP.Axel, 1);
    assert.equal(ladder.read(s), false);
  }
  assert.equal(ladder.rung, 0);
  assert.ok(LADDER.length > 30);
});

test("planRoute builds a clear route inside the rink for jump, spin, steps, and field moves", () => {
  const s = createState(GAME_PARAMS);
  s.pos.x = 0;
  s.pos.y = 18;
  s.heading.x = 0;
  s.heading.y = 1;
  s.vel.x = 0;
  s.vel.y = 4.5;

  const jumpPlan = planRoute(s, { do: "jump", jumps: [{ kind: JUMP.Toeloop, revolutions: 1 }] });
  assert.ok(jumpPlan !== null);
  assert.equal(jumpPlan.code, "1T");
  assert.ok(jumpPlan.room >= 0.45);
  assert.ok(jumpPlan.points.length > 5);

  assert.equal(planRoute(s, { do: "spin", flying: false })?.code, "Sp");
  assert.equal(planRoute(s, { do: "spin", flying: true })?.code, "FSp");
  assert.equal(planRoute(s, { do: "steps" })?.code, "StSq");
  assert.equal(planRoute(s, { do: "field", move: "spiral" })?.code, "ChSq");
});

test("BladeRoute emits points on new line, honors ask(), and stays quiet when turned off", () => {
  const s = createState(GAME_PARAMS);
  s.pos.x = 0;
  s.pos.y = 18;
  s.heading.x = 0;
  s.heading.y = 1;
  s.vel.x = 0;
  s.vel.y = 4;

  const route = new BladeRoute(0);
  route.update(s, SIM_DT, null, []);
  const first = route.view();
  assert.ok(first !== null);
  assert.ok(Array.isArray(first.points) && first.points.length % 6 === 0);

  // Next tick omits points (client caches them between resends).
  route.update(s, SIM_DT, null, []);
  const second = route.view();
  assert.ok(second !== null);
  assert.equal(second.points, undefined);

  // Asking for a field move replaces the plan.
  route.ask({ do: "field", move: "ina-bauer" });
  route.update(s, SIM_DT, null, []);
  assert.equal(route.view()?.code, "ChSq");

  // Turning off stops updates.
  route.on = false;
  route.reset();
  route.update(s, SIM_DT, null, []);
  assert.equal(route.view(), null);
});

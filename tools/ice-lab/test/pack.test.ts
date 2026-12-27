// Unit tests for the fx pack orchestrator (game/pack.ts).
// Uses exact arithmetic only (never libm Math.sin/cos/tan).
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { SIM_DT } from "../sim/params.ts";
import { createState } from "../sim/solver.ts";
import { GAME_PARAMS } from "../game/controls.ts";
import { Boost } from "../game/boost.ts";
import { Pack } from "../game/pack.ts";
import type { PackContext } from "../game/pack.ts";

const makeCtx = (boost: Boost, over: Partial<PackContext> = {}): PackContext => ({
  boost: boost.view(),
  element: null,
  stones: [],
  time: 0,
  beat: null,
  expression: 1,
  combo: "",
  finished: false,
  taken: 0,
  ...over,
});

test("Pack ticks cleanly without mutating solver state and returns a valid PackView", () => {
  const s = createState(GAME_PARAMS);
  s.pos.x = 0;
  s.pos.y = 18;
  s.vel.x = 0;
  s.vel.y = 4.2;
  const beforePos = { ...s.pos };
  const beforeVel = { ...s.vel };

  const boost = new Boost();
  const pack = new Pack({ style: "classical", rung: 0 });
  pack.tick(s, GAME_PARAMS, makeCtx(boost, { time: SIM_DT }), SIM_DT);

  // Solver state is read-only from the pack.
  assert.deepEqual(s.pos, beforePos);
  assert.deepEqual(s.vel, beforeVel);

  const view = pack.view();
  assert.ok(["jump", "line", "pump", "none"].includes(view.from));
  assert.ok(view.cut.used >= 0 && view.cut.used <= 1);
  assert.ok(view.cut.press >= 0 && view.cut.press <= 1);
  assert.ok(view.ledger.of > 0);
  assert.equal(view.route?.ladder.rung, 0);
});

test("Pack restores saved ledger and resets transient state without losing trick records", () => {
  const savedLedger = { v: 1, tricks: { "1T": { tried: 2, clean: 2, best: 0.9 } } };
  const pack = new Pack({ style: "athletic", rung: 3, ledger: savedLedger });
  assert.equal(pack.ledger.record("1T")?.clean, 2);
  assert.equal(pack.route.ladder.rung, 3);

  const s = createState(GAME_PARAMS);
  const boost = new Boost();
  pack.tick(s, GAME_PARAMS, makeCtx(boost, { time: SIM_DT }), SIM_DT);
  pack.reset();
  assert.equal(pack.breathOwed, 0);
  assert.equal(pack.ledger.record("1T")?.clean, 2, "ledger record survives reset");
  assert.equal(pack.route.ladder.rung, 3, "ladder rung survives reset");
});

test("Pack switches cut state off when skater is fallen", () => {
  const s = createState(GAME_PARAMS);
  s.fallen = true;
  const boost = new Boost();
  const pack = new Pack({ style: "showman" });
  pack.tick(s, GAME_PARAMS, makeCtx(boost), SIM_DT);
  const view = pack.view();
  assert.equal(view.cut.depth, 0);
  assert.equal(view.cut.press, 0);
  assert.equal(view.cut.used, 0);
});

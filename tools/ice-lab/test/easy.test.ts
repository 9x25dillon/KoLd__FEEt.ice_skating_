// Easy mode (game/easy.ts): the owner, 2026-12-17, "make an easy mode for the skating game".
// One switch that turns up assists the game already has; nothing new in the sim.

import { test } from "node:test";
import { strict as assert } from "node:assert";

import { easyParams, EASY_FROM_ASSISTED, EASY_AUTHORED, EASY_STEADY, EASY_ASSISTANCE } from "../game/easy.ts";
import { setupParams, SETUPS } from "../game/setups.ts";
import { PRESETS, validate } from "../sim/params.ts";
import { STEADY_LEVELS, isSteadyLevel } from "../game/steady.ts";

test("easy mode takes the assisted preset's balance model and jump assist whole, in every setup", () => {
  for (const s of SETUPS) {
    const got = easyParams(setupParams(s.id));
    for (const key of EASY_FROM_ASSISTED) assert.equal(got[key], PRESETS.assisted[key], `${s.id} ${key}`);
    assert.equal(got.fallAuthorityCredit, 1, `${s.id}: recovering with the arms no longer counts as falling`);
    assert.equal(got.jumpAssist, 0.8, s.id);
  }
});

test("the blades never skid out, and the boards ease the skater off", () => {
  for (const s of SETUPS) {
    const got = easyParams(setupParams(s.id));
    assert.equal(got.slipMode, 0, s.id);
    assert.equal(got.torqueMode, 0, `${s.id}: the trunk model needs slip`);
    assert.equal(got.boardsAssistMode, 1, s.id);
  }
});

test("landings and the fall timer are scaled from the setup's own values, as authored", () => {
  const base = setupParams("simulation");
  const got = easyParams(base);
  assert.equal(got.landingShock, base.landingShock * EASY_AUTHORED.landingShockScale);
  assert.equal(got.fallErrorTime, base.fallErrorTime * EASY_AUTHORED.fallErrorTimeScale);
  assert.ok(got.landingShock < base.landingShock && got.fallErrorTime > base.fallErrorTime);
});

test("only the keys it names change; the input is left alone", () => {
  const base = setupParams("experimental");
  const before = { ...base };
  const got = easyParams(base);
  assert.deepEqual(base, before, "easyParams copies");
  const touched = new Set<string>([...EASY_FROM_ASSISTED, "slipMode", "torqueMode", "landingShock", "fallErrorTime", "boardsAssistMode",
    "armsWhipMode", "jumpInertiaTucked", "footMode", "freeLegMode"]);
  for (const key of Object.keys(base) as (keyof typeof base)[]) {
    if (!touched.has(key)) assert.equal(got[key], base[key], key);
  }
});

test("the hand and the lean assist are the strongest the game already offers", () => {
  assert.ok(isSteadyLevel(EASY_STEADY));
  assert.equal(EASY_STEADY, STEADY_LEVELS.reduce((a, b) => (b.strength > a.strength ? b : a)).id);
  assert.equal(EASY_ASSISTANCE, 1);
  assert.doesNotThrow(() => setupParams("explorer", EASY_ASSISTANCE));
});

test("easy params are ones the solver accepts, in every setup", () => {
  // Until 2026-12-25 easy left armsWhipMode 1 with the trunk it needs switched off.
  for (const s of SETUPS) assert.deepEqual(validate(easyParams(setupParams(s.id))), [], s.id);
});

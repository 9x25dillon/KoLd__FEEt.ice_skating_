// Easy mode (game/easy.ts): the owner, 2026-12-17, "make an easy mode for the skating game".
// One switch that turns up assists the game already has; nothing new in the sim.

import { test } from "node:test";
import { strict as assert } from "node:assert";

import { easyParams, EASY_ARMS, EASY_MOVES, EASY_FROM_ASSISTED, EASY_AUTHORED, EASY_STEADY, EASY_ASSISTANCE } from "../game/easy.ts";
import type { Setup } from "../game/setups.ts";
import { setupParams, setupInput, SETUPS } from "../game/setups.ts";
import { defaultControllerProfile } from "../game/full-controls.ts";
import { newSchemeState } from "../app/schemes.ts";
import type { Controls } from "../app/pad.ts";
import { createState, step } from "../sim/solver.ts";
import { IceGrid } from "../sim/ice.ts";
import type { EdgeEvent } from "../sim/types.ts";
import { resolveRinkCollision } from "../game/rink.ts";
import { PRESETS, SIM_DT, validate } from "../sim/params.ts";
import type { Params } from "../sim/params.ts";
import { SteadyHand, STEADY_LEVELS, isSteadyLevel } from "../game/steady.ts";

test("easy mode takes the assisted preset's balance model and jump assist, in every setup", () => {
  for (const s of SETUPS) {
    const got = easyParams(setupParams(s.id));
    for (const key of EASY_FROM_ASSISTED) assert.equal(got[key], key in EASY_ARMS ? EASY_ARMS[key as keyof typeof EASY_ARMS] : PRESETS.assisted[key], `${s.id} ${key}`);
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
  const touched = new Set<string>([...EASY_FROM_ASSISTED, ...Object.keys(EASY_ARMS), ...Object.keys(EASY_MOVES), "slipMode", "torqueMode", "landingShock", "fallErrorTime", "boardsAssistMode",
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

/** Falls in a minute of a beginner's thumb: a new side every 0.4-1.2 s, half the time slammed over, pushing when slow. */
function thumbs(setup: Setup, seed: number, p: Params): number {
  let r = seed;
  const rng = () => (r = (r * 16807) % 2147483647) / 2147483647;
  const s = createState(p, 4.5), st = newSchemeState(), prof = defaultControllerProfile(), hand = new SteadyHand(1), ice = new IceGrid(p.rinkHalfLength, p.rinkHalfWidth);
  const two = setup !== "repertoire" && setup !== "explorer", feet = setup === "experimental" || setup === "diggate";
  let to = 0, x = 0, next = 0, falls = 0, down = 0, push = -9;
  for (let k = 0; k < 60 / SIM_DT; k++) {
    const t = k * SIM_DT, b = Array(16).fill(0), events: EdgeEvent[] = [];
    if (t >= next) { next = t + 0.4 + rng() * 0.8; to = rng() < 0.5 ? (rng() < 0.5 ? -1 : 1) : rng() * 1.4 - 0.7; }
    x += Math.max(-6 * SIM_DT, Math.min(6 * SIM_DT, to - x));
    if (s.fallen) { if (down === 0) falls++; down += SIM_DT; if (down > 1) b[feet ? 7 : 0] = k % 2; }
    else { down = 0; if (Math.hypot(s.vel.x, s.vel.y) < 2.5 && t - push > 0.8) push = t; if (t - push < 3 * SIM_DT) b[feet ? 6 + Math.floor(t / 0.5) % 2 : 0] = 1; if (feet && k < 2) b[1] = 1; }
    const c = { hardware: { axes: [x, 0, two ? x : 0, 0], buttons: b, keys: [], connected: true } } as Controls;
    step(s, hand.apply(setupInput(c, s, setup, st, p, prof).input, s, p), p, SIM_DT, events, ice);
    resolveRinkCollision(s, events, p);
  }
  return falls;
}

test("easy's arms catch a beginner more often than the assisted preset's own, in every setup", () => {
  let now = 0, was = 0;
  for (const { id } of SETUPS) {
    const p = easyParams(setupParams(id, EASY_ASSISTANCE)), before = { ...p, internalWashout: PRESETS.assisted.internalWashout };
    const falls = (q: Params) => Array.from({ length: 12 }, (_, k) => thumbs(id, (k + 1) * 101, q)).reduce((n, f) => n + f, 0);
    const a = falls(p), b = falls(before);
    assert.ok(a <= b, `${id}: ${a} falls in 12 minutes, ${b} before`);
    now += a; was += b;
  }
  // They halved the falls until her body was squared up to her travel (squaresUp), which took away most of what they caught:
  // 21 in this hour, 22 without them, where both were several times that.
  assert.ok(now <= was && now <= 30, `${now} falls in an hour, ${was} before`);
});

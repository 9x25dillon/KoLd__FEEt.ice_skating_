// The upper body keeps its angular momentum when the arms move on the ice (twistConserveMode, 2026-12-17).
// The grip search (branch grip-search, 2026-11-01) found that bodyRate reads the upper body's inertia at
// the release tick's carriage while the trunk's twist rate was built at the old one, so arms stepped open
// at the release read L 41.43 for a takeoff worth 14.97 — spin from nowhere. Mode 1 rescales the upper
// body's spin past the carve (yawDev + twistRate) by old over new inertia when the carriage moves; with the
// carriage still, nothing changes. Off in every setup until the owner picks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_PARAMS, PRESETS, SIM_DT, validate } from "../sim/params.ts";
import type { Params } from "../sim/params.ts";
import { createState, step } from "../sim/solver.ts";
import { DIR, EDGE, EVENT, FOOT, NEUTRAL_INPUT } from "../sim/types.ts";
import type { EdgeEvent, SkatingInput } from "../sim/types.ts";
import { JUMP_DEFS } from "../sim/jump.ts";
import { SETUPS, setupParams } from "../game/setups.ts";

// The grip search's plain recipe (docs/grip-search.md on that branch): a loop at 6 m/s, lean 0.9 of
// maxLean, arms in, the shoulders wound +1 and swinging to -1 as the blade leaves.
const LOOP = 2, PREROLL = 1.8, SPEED = 6, LEAN = 0.9, ENTRY_KNEE = 0.55, LOAD_KNEE = 0.9, LOAD_S = 0.3;
const WIND = { w0: 1, tStart: 1.3, tRamp: 0.5, tRel: 0.1, dRel: 0.1, w1: -1 };
const ss = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
const windAt = (tau: number) => {
  const up = ss((WIND.tStart - tau) / WIND.tRamp), rel = ss((WIND.tRel - tau) / WIND.dRel);
  return WIND.w0 * up * (1 - rel) + WIND.w1 * rel;
};
function input(tau: number, carriage: number): SkatingInput {
  const def = JUMP_DEFS[LOOP], sideOutside = def.foot === FOOT.Right ? -1 : 1;
  const ticksLeft = Math.round(tau / SIM_DT), loadTicks = Math.round(LOAD_S / SIM_DT);
  return {
    ...NEUTRAL_INPUT, lean: (def.side === EDGE.Outside ? sideOutside : -sideOutside) * LEAN, weight: def.foot === FOOT.Right ? 1 : 0,
    pitch: 0, windup: windAt(tau), carriage,
    knee: ticksLeft <= 0 ? 0.2 : ticksLeft <= loadTicks ? LOAD_KNEE : ENTRY_KNEE,
    toe: def.toe && ticksLeft > 0 && ticksLeft * SIM_DT <= 0.04,
  };
}
/** L at takeoff, with the carriage `from` until `k` ticks before the release tick and `to` after (k < 0: `from` throughout). */
function takeoffL(p: Params, k: number, from: number, to: number): number {
  const def = JUMP_DEFS[LOOP], T = Math.round(PREROLL / SIM_DT);
  const s = createState(p, (def.dir === DIR.Backward ? -1 : 1) * SPEED, 0), events: EdgeEvent[] = [];
  for (let i = 0; i <= T + 30; i++) {
    events.length = 0;
    step(s, input((T - i) * SIM_DT, k >= 0 && i >= T - k ? to : from), p, SIM_DT, events);
    assert.equal(s.fallen, false);
    if (events.some(e => e.type === EVENT.Takeoff)) return s.jump.angMomentum;
  }
  assert.fail("no takeoff");
}
const withMode = (setup: string, mode: number): Params => ({ ...setupParams(setup as never), twistConserveMode: mode });

test("twistConserveMode is 0 by default, in every preset and every setup, and validates", () => {
  assert.equal(DEFAULT_PARAMS.twistConserveMode, 0);
  for (const [name, preset] of Object.entries(PRESETS)) assert.equal(preset.twistConserveMode, 0, name);
  for (const { id } of SETUPS) assert.equal(setupParams(id).twistConserveMode, 0, id);
  assert.deepEqual(validate({ ...DEFAULT_PARAMS, twistConserveMode: 1 }), []);
  assert.ok(validate({ ...DEFAULT_PARAMS, twistConserveMode: 2 }).some(e => e.startsWith("twistConserveMode")));
});

test("mode 0 keeps the grip search's free L: arms stepped open on the release tick nearly triple it", () => {
  const p = withMode("experimental", 0);
  const still = takeoffL(p, -1, 0, 0), stepped = takeoffL(p, 0, 0, 1);
  assert.ok(Math.abs(still - 14.97) < 0.05, `constant arms ${still}`);
  assert.ok(stepped > 2.5 * still, `stepped ${stepped}`);
});

test("mode 1: arms opening or closing in the last 80 ms before the release never make spin", () => {
  for (const setup of ["experimental", "simulation", "explorer"]) {
    const p = withMode(setup, 1);
    for (const [from, to] of [[0, 1], [1, 0]]) {
      const still = takeoffL(p, -1, from, from), after = takeoffL(p, -1, to, to);
      for (let k = 0; k <= 9; k++) {
        const L = takeoffL(p, k, from, to);
        // Never more than the larger of the two constant-carriage takeoffs, by more than 1%.
        assert.ok(Math.abs(L) <= Math.max(Math.abs(still), Math.abs(after)) * 1.01 + 0.05, `${setup} ${from}->${to} k${k}: L ${L.toFixed(2)} vs ${still.toFixed(2)} / ${after.toFixed(2)}`);
      }
    }
  }
});

test("mode 1 changes nothing while the carriage holds still: the same takeoff, bit for bit", () => {
  for (const setup of ["experimental", "simulation", "explorer"]) for (const c of [0, 0.5, 1]) {
    assert.equal(takeoffL(withMode(setup, 1), -1, c, c), takeoffL(withMode(setup, 0), -1, c, c), `${setup} carriage ${c}`);
  }
});

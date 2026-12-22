// The Serac Descent's params overlay (game/serac.ts, task T1): it changes the
// race skater's blade, and it must never leak into a figure mode.
//
// Acceptance (owner, 2026-12-21):
//   - figure modes are untouched with the overlay present: every figure
//     preset and setup is byte-for-byte the same after the overlay has been
//     applied to it;
//   - a figure replay is bit-identical before and after: the committed
//     fixture replays with no divergence and the same final digest;
//   - a race -> figure mode switch restores the full params, and a figure
//     run from the restored params matches a run from the original to the bit.

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { readFileSync } from "node:fs";

import { DEFAULT_PARAMS, validate } from "../sim/params.ts";
import type { Params } from "../sim/params.ts";
import { createState, run } from "../sim/solver.ts";
import { NEUTRAL_INPUT } from "../sim/types.ts";
import type { EdgeEvent } from "../sim/types.ts";
import { parseReplay, verifyReplay, ReplayPlayer, replayDigest } from "../sim/replay.ts";
import { BEGINNER_PARAMS } from "../game/beginner.ts";
import { GAME_PARAMS } from "../game/controls.ts";
import { SETUPS, setupParams } from "../game/setups.ts";
import { DOWNHILL_OVERLAY, RACE_ROCKER, downhillParams } from "../game/serac.ts";

const FIXTURE = new URL("./fixtures/replay-v1.json", import.meta.url);

/** Every figure-mode params object a player can start from. */
function figureBases(): Array<[string, Params]> {
  return [
    ["DEFAULT_PARAMS", DEFAULT_PARAMS],
    ["BEGINNER_PARAMS", BEGINNER_PARAMS],
    ["GAME_PARAMS", GAME_PARAMS as Params],
    ...SETUPS.map((s): [string, Params] => [`setup ${s.id}`, setupParams(s.id)]),
  ];
}

/** Final state digest of a short figure run: a lean, a push of weight, a glide. */
function figureRunDigest(p: Params): number {
  const s = createState(p, 4.0, 0);
  const events: EdgeEvent[] = [];
  run(s, { ...NEUTRAL_INPUT, lean: 0.3, weight: 1 }, p, 240, events);
  run(s, { ...NEUTRAL_INPUT, lean: -0.2, weight: 0.4 }, p, 240, events);
  return replayDigest(s, events);
}

test("the overlay changes the blade's rocker and nothing else, and the result validates", () => {
  assert.deepEqual(Object.keys(DOWNHILL_OVERLAY), ["rocker"]);
  assert.ok(Object.isFrozen(DOWNHILL_OVERLAY));
  for (const [name, base] of figureBases()) {
    const race = downhillParams(base);
    assert.notEqual(race, base, `${name}: the overlay must return a new object`);
    assert.equal(race.rocker, RACE_ROCKER);
    const changed = (Object.keys(race) as Array<keyof Params>).filter(k => race[k] !== base[k]);
    assert.deepEqual(changed, base.rocker === RACE_ROCKER ? [] : ["rocker"], `${name}: changed ${changed.join(", ")}`);
    assert.deepEqual(validate(race), [], `${name}: race params fail validation`);
  }
});

test("no leak: every figure base is byte-for-byte unchanged after the overlay is applied", () => {
  for (const [name, base] of figureBases()) {
    const before = JSON.stringify(base);
    downhillParams(base);
    downhillParams(downhillParams(base));
    assert.equal(JSON.stringify(base), before, `${name} was modified by downhillParams`);
  }
  assert.equal(DEFAULT_PARAMS.rocker, 2.05, "the figure blade's rocker");
});

test("a figure replay is bit-identical before and after the overlay is introduced", () => {
  const json = readFileSync(FIXTURE, "utf8");
  const replayOf = (clip: ReturnType<typeof parseReplay>) => {
    const player = new ReplayPlayer(clip);
    while (!player.done) player.advance();
    return { ticks: player.index, divergence: player.divergence, digest: replayDigest(player.state, []) };
  };
  const pre = replayOf(parseReplay(json));
  assert.equal(pre.divergence, null);
  assert.equal(verifyReplay(parseReplay(json)).divergence, null);
  // Introduce the overlay against the very clip object that is then replayed,
  // and against every figure base, so a leak anywhere reaches the playback.
  const clip = parseReplay(json);
  downhillParams(clip.initial.params);
  for (const [, base] of figureBases()) downhillParams(base);
  const post = replayOf(clip);
  assert.equal(post.divergence, null);
  assert.deepEqual(post, pre);
});

test("a race -> figure mode switch restores the full params, and figure runs match to the bit", () => {
  for (const [name, base] of figureBases()) {
    const snapshot = JSON.stringify(base);
    const reference = figureRunDigest(JSON.parse(snapshot) as Params);
    // Race mode: params derived from the figure base, then used for a run.
    let params: Params = downhillParams(base);
    figureRunDigest(params);
    // Switch back: figure mode rebuilds from the setup, as main.ts does.
    params = base;
    assert.equal(JSON.stringify(params), snapshot, `${name}: params not fully restored`);
    assert.equal(figureRunDigest(params), reference, `${name}: figure run differs after a race`);
  }
});

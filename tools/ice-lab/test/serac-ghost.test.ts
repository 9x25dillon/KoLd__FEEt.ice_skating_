// Race-ghost pinning (game/serac-ghost.ts, task T2).
//
// Acceptance (owner, 2026-12-21): tampering with each pinned field on its own
// is an explicit rejection, never a silent desync. A legacy replay without the
// header fails closed with a clear error, with no best-effort playback.
// Figure replays (sim/replay.ts) are not affected: their fixture still loads.

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { readFileSync } from "node:fs";

import { DEFAULT_PARAMS } from "../sim/params.ts";
import { createState, step } from "../sim/solver.ts";
import { SIM_DT } from "../sim/params.ts";
import { NEUTRAL_INPUT, FALL } from "../sim/types.ts";
import type { EdgeEvent } from "../sim/types.ts";
import { ReplayRecorder, parseReplay, verifyReplay, REPLAY_SOLVER } from "../sim/replay.ts";
import type { Replay } from "../sim/replay.ts";
import { downhillParams } from "../game/serac.ts";
import { act1Surface } from "../game/serac-act1v2.ts";
import {
  RACE_GHOST_SCHEMA, RaceGhostRejected, makeRaceGhost, parseRaceGhost, replayParamsHash,
} from "../game/serac-ghost.ts";
import type { RaceGhostReason } from "../game/serac-ghost.ts";

const TRACK = "act1-test/1";
const FIXTURE = new URL("./fixtures/replay-v1.json", import.meta.url);

/**
 * A short deterministic race run under the race overlay: 2 s running straight
 * at 12 m/s. It must stay upright: a fallen skater's state stops answering its
 * input, and a tamper landing after a fall would prove nothing. (A held 16 deg
 * lean at 12 m/s falls on the 22 m rocker: nothing balances below sqrt(g rho).)
 */
function raceReplay(): Replay {
  const p = downhillParams(DEFAULT_PARAMS);
  const s = createState(p, 12, 0);
  const rec = new ReplayRecorder(p, 12, 0);
  const input = { ...NEUTRAL_INPUT, lean: 0, weight: 1 };
  const surface = act1Surface();
  for (let i = 0; i < 240; i++) {
    const events: EdgeEvent[] = [];
    step(s, input, p, SIM_DT, events, undefined, surface);
    rec.capture(input, p, s, events, "A");
  }
  assert.equal(s.fallReason, FALL.None, "the recorded race run must stay upright");
  return JSON.parse(rec.toJson()) as Replay;
}

function rejects(json: string, reason: RaceGhostReason, expect = { trackVersion: TRACK, easy: false }): void {
  assert.throws(() => parseRaceGhost(json, expect), (e: unknown) => {
    assert.ok(e instanceof RaceGhostRejected, `not a RaceGhostRejected: ${String(e)}`);
    assert.equal(e.reason, reason, e.message);
    return true;
  });
}

test("an untampered race ghost loads and replays with no divergence", () => {
  const replay = raceReplay();
  const ghost = makeRaceGhost(replay, TRACK, false);
  assert.equal(ghost.schema, RACE_GHOST_SCHEMA);
  assert.equal(ghost.header.simVersion, REPLAY_SOLVER);
  assert.equal(ghost.header.paramsHash, replayParamsHash(replay));
  const loaded = parseRaceGhost(JSON.stringify(ghost), { trackVersion: TRACK, easy: false });
  const flatReplay = verifyReplay(loaded);
  assert.ok(flatReplay.divergence, "the old flat-ice check must reject a downhill replay");
  assert.equal(verifyReplay(loaded, act1Surface()).divergence, null);
  assert.deepEqual(loaded, replay);
});

test("each pinned field tampered on its own is an explicit rejection", () => {
  const good = makeRaceGhost(raceReplay(), TRACK, false);
  const tamper = (f: (g: any) => void): string => { const g = structuredClone(good); f(g); return JSON.stringify(g); };
  // simVersion, in the header, and in the clip (sim/replay.ts refuses that one itself).
  rejects(tamper(g => { g.header.simVersion = "ice-lab-f64/38"; }), "simVersion");
  rejects(tamper(g => { g.replay.solver = "ice-lab-f64/38"; g.header.simVersion = "ice-lab-f64/38"; }), "simVersion");
  // paramsHash: the header edited, or the params edited under an unchanged header.
  rejects(tamper(g => { g.header.paramsHash = "00000000"; }), "paramsHash");
  rejects(tamper(g => { g.replay.initial.params.cdA += 0.01; }), "paramsHash");
  // trackVersion and trackId.
  rejects(tamper(g => { g.header.trackVersion = "act1-test/0"; }), "trackVersion");
  rejects(tamper(g => { g.header.trackId = "floating-rink"; }), "track");
  // The Easy namespace is a filter, not a tag.
  rejects(tamper(g => { g.header.easy = true; }), "namespace");
  rejects(JSON.stringify(makeRaceGhost(raceReplay(), TRACK, true)), "namespace");
});

test("a ghost without the race overlay is refused even when its hash is honest", () => {
  const replay = raceReplay();
  replay.initial.params = { ...replay.initial.params, rocker: DEFAULT_PARAMS.rocker };
  rejects(JSON.stringify(makeRaceGhost(replay, TRACK, false)), "overlay");
});

test("a ghost whose frames do not replay is refused, never played best-effort", () => {
  const replay = raceReplay();
  replay.frames[120].input = { ...replay.frames[120].input, lean: 0.25 };
  rejects(JSON.stringify(makeRaceGhost(replay, TRACK, false)), "divergence");
});

test("legacy and malformed input fails closed with a clear error", () => {
  const legacy = readFileSync(FIXTURE, "utf8");
  rejects(legacy, "legacy");
  rejects(JSON.stringify(raceReplay()), "legacy");
  const good = makeRaceGhost(raceReplay(), TRACK, false);
  const noHeader: any = structuredClone(good); delete noHeader.header;
  rejects(JSON.stringify(noHeader), "legacy");
  for (const k of ["simVersion", "paramsHash", "trackId", "trackVersion", "easy"]) {
    const g: any = structuredClone(good); delete g.header[k];
    rejects(JSON.stringify(g), "malformed");
  }
  rejects("{not json", "malformed");
  rejects(JSON.stringify({ schema: "something-else/1" }), "malformed");
  // The figure replay format itself is untouched: the fixture still verifies.
  assert.equal(verifyReplay(parseReplay(legacy)).divergence, null);
});

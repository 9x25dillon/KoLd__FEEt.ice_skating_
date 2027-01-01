// Best-run ghost store: save/reload across restarts, fail-closed refusals, namespace isolation, live splits.
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { setupParams } from "../game/setups.ts";
import {
  BEST_GHOST_SCHEMA,
  BEST_GHOST_STORE_SCHEMA,
  computeSplitDelta,
  emptyBestGhostStore,
  getBestGhost,
  ghostNamespaceKey,
  parseBestGhostStore,
  recordBestGhost,
  serializeBestGhostStore,
} from "../game/race-ghost-store.ts";
import type { GhostNamespace, GhostSample } from "../game/race-ghost-store.ts";
import { downhillParams } from "../game/serac.ts";
import { act1Surface } from "../game/serac-act1v2.ts";
import { SERAC_TRACK_ID } from "../game/serac-race.ts";
import { IceGrid } from "../sim/ice.ts";
import { SIM_DT } from "../sim/params.ts";
import { ReplayRecorder } from "../sim/replay.ts";
import { resolveRinkCollision } from "../game/rink.ts";
import type { Replay } from "../sim/replay.ts";
import { createState, step } from "../sim/solver.ts";
import { NEUTRAL_INPUT } from "../sim/types.ts";
import type { EdgeEvent } from "../sim/types.ts";

function recordShortReplay(downhill: boolean, ticks = 30): Replay {
  const base = setupParams("simulation");
  const params = downhill ? downhillParams(base) : base;
  const surface = downhill ? act1Surface() : undefined;
  const ice = new IceGrid(params.rinkHalfLength, params.rinkHalfWidth);
  const speed = downhill ? 12 : 4;
  const state = createState(params, speed, 0);
  const rec = new ReplayRecorder(params, speed, 0);
  const input = { ...NEUTRAL_INPUT, lean: 0, weight: 1 };
  for (let i = 0; i < ticks; i++) {
    const events: EdgeEvent[] = [];
    step(state, input, params, SIM_DT, events, ice, surface);
    rec.capture(input, params, state, events, "A");
  }
  return JSON.parse(rec.toJson()) as Replay;
}

const TIMELINE: GhostSample[] = [
  { progress: 0, time: 0 },
  { progress: 50, time: 4.0 },
  { progress: 100, time: 8.0 },
];

const SERAC_NS: GhostNamespace = {
  mode: "serac",
  trackId: SERAC_TRACK_ID,
  trackVersion: "v2",
  setup: "simulation",
  easy: false,
};

const GLACIER_NS: GhostNamespace = {
  mode: "glacier",
  trackId: "glacier-crossing",
  trackVersion: "v1",
  setup: "simulation",
  easy: false,
};

const TIMED_NS: GhostNamespace = {
  mode: "timed",
  trackId: "ice-run-90s",
  trackVersion: "v1",
  setup: "simulation",
  easy: false,
};

test("best-run ghost store saves, reloads, and keeps the fastest run across all three modes", () => {
  const seracReplay = recordShortReplay(true);
  const rinkReplay = recordShortReplay(false);

  let store = emptyBestGhostStore();
  const s1 = recordBestGhost(store, {
    namespace: SERAC_NS,
    finishTime: 18.4,
    replay: seracReplay,
    timeline: TIMELINE,
    savedAtUtc: "2027-01-01T00:00:00Z",
  });
  assert.equal(s1.updated, true);
  assert.equal(s1.previousBest, null);
  store = s1.store;

  // Slower run must not replace faster saved best.
  const slower = recordBestGhost(store, {
    namespace: SERAC_NS,
    finishTime: 21.0,
    replay: seracReplay,
    timeline: TIMELINE,
  });
  assert.equal(slower.updated, false);
  assert.equal(slower.previousBest, 18.4);

  // Faster run replaces saved best.
  const faster = recordBestGhost(slower.store, {
    namespace: SERAC_NS,
    finishTime: 16.25,
    replay: seracReplay,
    timeline: TIMELINE,
  });
  assert.equal(faster.updated, true);
  assert.equal(faster.previousBest, 18.4);
  store = faster.store;

  // Save glacier and timed alongside serac.
  store = recordBestGhost(store, {
    namespace: GLACIER_NS,
    finishTime: 29.1,
    replay: rinkReplay,
    timeline: TIMELINE,
  }).store;
  store = recordBestGhost(store, {
    namespace: TIMED_NS,
    finishTime: 41.5,
    replay: rinkReplay,
    timeline: TIMELINE,
  }).store;

  // Non-ghostable run (e.g., edge reset on Serac) is refused cleanly.
  const resetRun = recordBestGhost(store, {
    namespace: SERAC_NS,
    finishTime: 10.0,
    replay: seracReplay,
    timeline: TIMELINE,
    ghostable: false,
  });
  assert.equal(resetRun.updated, false);
  assert.equal(resetRun.refused?.reason, "notGhostable");

  // Reload round-trip from JSON keeps all three verified ghosts intact.
  const reloaded = parseBestGhostStore(serializeBestGhostStore(store));
  assert.deepEqual(reloaded.dropped, []);
  const gotSerac = getBestGhost(reloaded.store, SERAC_NS);
  assert.equal(gotSerac.entry?.finishTime, 16.25);
  assert.deepEqual(gotSerac.replay, seracReplay);
  assert.equal(
    getBestGhost(reloaded.store, GLACIER_NS).entry?.finishTime,
    29.1,
  );
  assert.equal(getBestGhost(reloaded.store, TIMED_NS).entry?.finishTime, 41.5);
});

test("namespaces isolate easy vs standard, setups, and track versions", () => {
  const replay = recordShortReplay(false);
  const easyNs: GhostNamespace = { ...GLACIER_NS, easy: true };
  const explorerNs: GhostNamespace = { ...GLACIER_NS, setup: "explorer" };
  const v2Ns: GhostNamespace = { ...GLACIER_NS, trackVersion: "v2" };

  let store = emptyBestGhostStore();
  store = recordBestGhost(store, {
    namespace: GLACIER_NS,
    finishTime: 20,
    replay,
    timeline: TIMELINE,
  }).store;
  store = recordBestGhost(store, {
    namespace: easyNs,
    finishTime: 15,
    replay,
    timeline: TIMELINE,
  }).store;

  assert.equal(getBestGhost(store, GLACIER_NS).entry?.finishTime, 20);
  assert.equal(getBestGhost(store, easyNs).entry?.finishTime, 15);
  assert.equal(getBestGhost(store, explorerNs).entry, null);
  assert.equal(getBestGhost(store, v2Ns).entry, null);
});

test("damaged, outdated, tampered, or diverged ghosts are refused cleanly without losing valid entries", () => {
  const validReplay = recordShortReplay(false);
  const base = recordBestGhost(emptyBestGhostStore(), {
    namespace: TIMED_NS,
    finishTime: 30,
    replay: validReplay,
    timeline: TIMELINE,
  }).store;

  // Corrupted top-level JSON and legacy bare replay schema.
  const badJson = parseBestGhostStore("{not json");
  assert.equal(badJson.dropped[0].reason, "malformed");
  const legacy = parseBestGhostStore(JSON.stringify(validReplay));
  assert.equal(legacy.dropped[0].reason, "legacy");
  assert.match(legacy.dropped[0].message, /older physics version/i);

  // Per-entry failures do not discard the valid timed entry.
  const parsed = JSON.parse(serializeBestGhostStore(base)) as {
    schema: string;
    entries: Record<string, any>;
  };
  const goodKey = ghostNamespaceKey(TIMED_NS);
  const template = parsed.entries[goodKey];

  const badSolverNs: GhostNamespace = { ...GLACIER_NS, trackId: "bad-solver" };
  parsed.entries[ghostNamespaceKey(badSolverNs)] = {
    ...template,
    namespace: badSolverNs,
    simVersion: "ice-lab-f64/1",
  };

  const badHashNs: GhostNamespace = { ...GLACIER_NS, trackId: "bad-hash" };
  parsed.entries[ghostNamespaceKey(badHashNs)] = {
    ...template,
    namespace: badHashNs,
    paramsHash: "deadbeef",
  };

  const badTimelineNs: GhostNamespace = {
    ...GLACIER_NS,
    trackId: "bad-timeline",
  };
  parsed.entries[ghostNamespaceKey(badTimelineNs)] = {
    ...template,
    namespace: badTimelineNs,
    timeline: [
      { progress: 50, time: 4 },
      { progress: 20, time: 5 },
    ],
  };

  const divergedReplay = structuredClone(validReplay);
  divergedReplay.frames[5].digest = (divergedReplay.frames[5].digest ^ 1) >>> 0;
  const divergedNs: GhostNamespace = { ...GLACIER_NS, trackId: "diverged" };
  parsed.entries[ghostNamespaceKey(divergedNs)] = {
    ...template,
    namespace: divergedNs,
    replay: divergedReplay,
  };

  const mismatchKey = ghostNamespaceKey({
    ...GLACIER_NS,
    trackId: "wrong-key",
  });
  parsed.entries[mismatchKey] = {
    ...template,
    namespace: { ...GLACIER_NS, trackId: "actual-key" },
  };

  assert.equal(parsed.schema, BEST_GHOST_STORE_SCHEMA);
  assert.equal(template.schema, BEST_GHOST_SCHEMA);
  const reloaded = parseBestGhostStore(JSON.stringify(parsed));
  assert.equal(getBestGhost(reloaded.store, TIMED_NS).entry?.finishTime, 30);

  const reasons = new Map(reloaded.dropped.map((d) => [d.key, d.reason]));
  assert.equal(reasons.get(ghostNamespaceKey(badSolverNs)), "simVersion");
  assert.equal(reasons.get(ghostNamespaceKey(badHashNs)), "paramsHash");
  assert.equal(reasons.get(ghostNamespaceKey(badTimelineNs)), "timeline");
  assert.equal(reasons.get(ghostNamespaceKey(divergedNs)), "divergence");
  assert.equal(reasons.get(mismatchKey), "namespace");
});

test("computeSplitDelta reports ahead, behind, even, interpolated, and out-of-range splits", () => {
  const ahead = computeSplitDelta(TIMELINE, 50, 3.58)!;
  assert.equal(ahead.ahead, true);
  assert.equal(ahead.label, "-0.42 s");

  const behind = computeSplitDelta(TIMELINE, 25, 2.18)!;
  assert.equal(behind.ahead, false);
  assert.equal(behind.label, "+0.18 s");

  const even = computeSplitDelta(TIMELINE, 100, 8.001)!;
  assert.equal(even.ahead, false);
  assert.equal(even.label, "0.00 s");

  assert.equal(computeSplitDelta(TIMELINE, -1, 0), null);
  assert.equal(computeSplitDelta(TIMELINE, 120, 9), null);
  assert.equal(computeSplitDelta([{ progress: 0, time: 0 }], 0, 0), null);
});

// The engine lets the boards answer after each recorded tick (bridge/engine.mjs recordTick): a check without them
// refused every run that touched a board.
test("a run that meets the boards is kept, and the quick load skips only the tick-by-tick check", () => {
  const params = setupParams("simulation");
  const ice = new IceGrid(params.rinkHalfLength, params.rinkHalfWidth);
  const state = createState(params, 7, 0);
  const rec = new ReplayRecorder(params, 7, 0);
  const input = { ...NEUTRAL_INPUT, lean: 0, weight: 1 };
  let met = false;
  for (let i = 0; i < 900; i++) {
    const events: EdgeEvent[] = [];
    step(state, input, params, SIM_DT, events, ice);
    rec.capture(input, params, state, events, "A");
    const before = { ...state.pos }, speed = Math.hypot(state.vel.x, state.vel.y);
    resolveRinkCollision(state, events, params, []);
    met ||= before.x !== state.pos.x || Math.abs(speed - Math.hypot(state.vel.x, state.vel.y)) > 1e-9;
  }
  assert.ok(met, "she never reached the boards");
  const replay = JSON.parse(rec.toJson()) as Replay;
  const kept = recordBestGhost(emptyBestGhostStore(), { namespace: TIMED_NS, finishTime: 90, replay, timeline: TIMELINE });
  assert.equal(kept.refused, undefined);
  assert.equal(kept.updated, true);

  const bent = JSON.parse(serializeBestGhostStore(kept.store));
  const entry = bent.entries[ghostNamespaceKey(TIMED_NS)];
  entry.replay.frames[700].digest ^= 1;
  entry.replay.frames[700].digest >>>= 0;
  assert.equal(parseBestGhostStore(JSON.stringify(bent)).dropped[0].reason, "divergence");
  assert.deepEqual(parseBestGhostStore(JSON.stringify(bent), { verify: false }).dropped, []);
  entry.paramsHash = "deadbeef";
  assert.equal(parseBestGhostStore(JSON.stringify(bent), { verify: false }).dropped[0].reason, "paramsHash");
});

test("a race won on points keeps the highest score, whatever the clock says", () => {
  const replay = recordShortReplay(false);
  const run = (score: number) => ({ namespace: TIMED_NS, finishTime: 90, score, replay, timeline: TIMELINE });
  const first = recordBestGhost(emptyBestGhostStore(), run(1200));
  assert.equal(recordBestGhost(first.store, run(900)).updated, false);
  const better = recordBestGhost(first.store, run(1500));
  assert.equal(better.updated, true);
  assert.equal(getBestGhost(better.store, TIMED_NS).entry?.score, 1500);
  assert.equal(recordBestGhost(first.store, run(0)).refused?.reason, "score");
});

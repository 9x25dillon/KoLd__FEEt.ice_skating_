// game/race-ghost-store.ts — versioned best-run ghost store and live split timing.
//
// Keeps one best verified run per { mode, trackId, trackVersion, setup, easy } namespace across
// restarts for timed (Ice Run), glacier (Glacier crossing), and serac (The Serac Descent).
// For Serac, it wraps and delegates verification to game/serac-ghost.ts unchanged.
//
// Fails closed: a damaged, legacy, wrong-solver, tampered-params, wrong-namespace, or diverging
// ghost is always refused with a clear player-facing message and never played "best effort".
// Pure module: no filesystem, no localStorage, no RNG, and zero coupling to sim/ stepping.

import { REPLAY_SOLVER, ReplayPlayer, parseReplay } from "../sim/replay.ts";
import type { Replay } from "../sim/replay.ts";
import { resolveRinkCollision } from "./rink.ts";
import {
  RaceGhostRejected,
  makeRaceGhost,
  parseRaceGhost,
  replayParamsHash,
} from "./serac-ghost.ts";
import type { RaceGhost, RaceGhostReason } from "./serac-ghost.ts";
import { venueFor } from "./venues.ts";

export const BEST_GHOST_STORE_SCHEMA = "edgework-best-ghost-store/1";
export const BEST_GHOST_SCHEMA = "edgework-best-ghost/1";

export type GhostMode = "timed" | "glacier" | "serac";
const VALID_MODES: readonly GhostMode[] = ["timed", "glacier", "serac"];

export interface GhostNamespace {
  mode: GhostMode;
  trackId: string;
  trackVersion: string;
  setup: string;
  easy: boolean;
}

export interface GhostSample {
  /** Monotonic course progress (e.g., track metres on Serac, or gate/route progress). */
  progress: number;
  /** Elapsed run time in seconds when the ghost reached `progress`. */
  time: number;
}

export interface BestGhostEntry {
  schema: typeof BEST_GHOST_SCHEMA;
  namespace: GhostNamespace;
  finishTime: number;
  /** A race won on points (Ice Run lasts 90 s whoever skates it): the best is the highest, not the quickest. */
  score?: number;
  savedAtUtc: string;
  simVersion: string;
  paramsHash: string;
  timeline: readonly GhostSample[];
  /** Present for "serac": exact edgework-serac-ghost/1 envelope. */
  seracGhost?: RaceGhost;
  /** Present for "timed" and "glacier": verified edgework-replay/1 clip. */
  replay?: Replay;
}

export interface BestGhostStore {
  schema: typeof BEST_GHOST_STORE_SCHEMA;
  entries: Record<string, BestGhostEntry>;
}

export type GhostRefusedReason =
  RaceGhostReason | "timeline" | "score" | "notGhostable";

export interface DroppedGhost {
  key: string;
  reason: GhostRefusedReason;
  message: string;
}

export class BestGhostRejected extends Error {
  readonly reason: GhostRefusedReason;
  readonly playerMessage: string;
  constructor(
    reason: GhostRefusedReason,
    playerMessage: string,
    detail?: string,
  ) {
    super(detail ? `Best ghost refused (${reason}): ${detail}` : playerMessage);
    this.name = "BestGhostRejected";
    this.reason = reason;
    this.playerMessage = playerMessage;
  }
}

export interface RecordBestCandidate {
  namespace: GhostNamespace;
  finishTime: number;
  score?: number;
  replay: Replay;
  timeline: readonly GhostSample[];
  /** False when a run used an edge reset or otherwise cannot serve as a fair ghost. */
  ghostable?: boolean;
  savedAtUtc?: string;
}

export interface RecordBestResult {
  store: BestGhostStore;
  updated: boolean;
  previousBest: number | null;
  refused?: DroppedGhost;
}

export interface SplitDelta {
  /** Positive means behind ghost; negative means ahead of ghost. */
  deltaSeconds: number;
  ghostTime: number;
  ahead: boolean;
  /** Formatted player-facing readout, e.g. "-0.42 s", "+0.18 s", "0.00 s". */
  label: string;
}

/**
 * `verify: false` leaves out the one slow check, skating the whole run again tick by tick (about half a second for a
 * 40 s run). Every other pin still holds. For a caller that compares each tick's digest as the ghost skates.
 */
export interface GhostCheck {
  verify?: boolean;
}

/** The first tick a rink run stops matching its recording, or null. The boards and stones answer after each recorded tick. */
function rinkDivergence(replay: Replay, mode: GhostMode): number | null {
  const player = new ReplayPlayer(replay);
  const stones = venueFor(mode).stones ?? [];
  while (!player.done) {
    player.advance();
    if (player.divergence) return player.divergence.tick;
    resolveRinkCollision(player.state, player.events, player.params, stones);
  }
  return null;
}

function playerMessageFor(reason: GhostRefusedReason): string {
  switch (reason) {
    case "legacy":
    case "simVersion":
      return "Saved ghost is from an older physics version and was skipped.";
    case "paramsHash":
    case "overlay":
      return "Saved ghost did not match the current skating rules and was skipped.";
    case "track":
    case "trackVersion":
      return "Saved ghost is from a different course version and was skipped.";
    case "namespace":
      return "Saved ghost belongs to a different setup or difficulty and was skipped.";
    case "divergence":
      return "Saved ghost drifted during verification and was skipped.";
    case "notGhostable":
      return "Runs with a reset cannot be saved as a ghost.";
    case "score":
      return "Run time was not valid, so no ghost was saved.";
    case "timeline":
    case "malformed":
    default:
      return "Saved ghost was damaged and was skipped.";
  }
}

function validateNamespace(ns: unknown): GhostNamespace {
  if (!ns || typeof ns !== "object" || Array.isArray(ns)) {
    throw new BestGhostRejected(
      "malformed",
      playerMessageFor("malformed"),
      "namespace is missing",
    );
  }
  const o = ns as Record<string, unknown>;
  if (
    typeof o.mode !== "string" ||
    !(VALID_MODES as readonly string[]).includes(o.mode)
  ) {
    throw new BestGhostRejected(
      "malformed",
      playerMessageFor("malformed"),
      `invalid mode ${JSON.stringify(o.mode)}`,
    );
  }
  for (const field of ["trackId", "trackVersion", "setup"] as const) {
    if (
      typeof o[field] !== "string" ||
      o[field].trim().length === 0 ||
      o[field].includes("|")
    ) {
      throw new BestGhostRejected(
        "malformed",
        playerMessageFor("malformed"),
        `invalid namespace.${field}`,
      );
    }
  }
  if (typeof o.easy !== "boolean") {
    throw new BestGhostRejected(
      "malformed",
      playerMessageFor("malformed"),
      "namespace.easy must be boolean",
    );
  }
  return {
    mode: o.mode as GhostMode,
    trackId: o.trackId as string,
    trackVersion: o.trackVersion as string,
    setup: o.setup as string,
    easy: o.easy,
  };
}

export function ghostNamespaceKey(ns: GhostNamespace): string {
  const clean = validateNamespace(ns);
  return `${clean.mode}|${clean.trackId}|${clean.trackVersion}|${clean.setup}|${clean.easy ? "easy" : "std"}`;
}

export function emptyBestGhostStore(): BestGhostStore {
  return { schema: BEST_GHOST_STORE_SCHEMA, entries: {} };
}

function validateTimeline(raw: unknown): GhostSample[] {
  if (!Array.isArray(raw) || raw.length < 2) {
    throw new BestGhostRejected(
      "timeline",
      playerMessageFor("timeline"),
      "timeline needs at least two samples",
    );
  }
  const out: GhostSample[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new BestGhostRejected(
        "timeline",
        playerMessageFor("timeline"),
        `sample ${i} is not an object`,
      );
    }
    const { progress, time } = item as { progress?: unknown; time?: unknown };
    if (
      typeof progress !== "number" ||
      !Number.isFinite(progress) ||
      typeof time !== "number" ||
      !Number.isFinite(time) ||
      time < 0
    ) {
      throw new BestGhostRejected(
        "timeline",
        playerMessageFor("timeline"),
        `sample ${i} has non-finite values`,
      );
    }
    if (i > 0) {
      const prev = out[i - 1];
      if (progress < prev.progress || time < prev.time) {
        throw new BestGhostRejected(
          "timeline",
          playerMessageFor("timeline"),
          `sample ${i} goes backwards`,
        );
      }
    }
    out.push({ progress, time });
  }
  if (out[out.length - 1].progress <= out[0].progress) {
    throw new BestGhostRejected(
      "timeline",
      playerMessageFor("timeline"),
      "timeline makes no forward progress",
    );
  }
  return out;
}

function assertNamespaceMatches(
  actual: GhostNamespace,
  expect: GhostNamespace,
): void {
  if (actual.mode !== expect.mode || actual.trackId !== expect.trackId) {
    throw new BestGhostRejected(
      "track",
      playerMessageFor("track"),
      `${actual.mode}/${actual.trackId} != ${expect.mode}/${expect.trackId}`,
    );
  }
  if (actual.trackVersion !== expect.trackVersion) {
    throw new BestGhostRejected(
      "trackVersion",
      playerMessageFor("trackVersion"),
      `${actual.trackVersion} != ${expect.trackVersion}`,
    );
  }
  if (actual.setup !== expect.setup || actual.easy !== expect.easy) {
    throw new BestGhostRejected(
      "namespace",
      playerMessageFor("namespace"),
      `${actual.setup}/${actual.easy} != ${expect.setup}/${expect.easy}`,
    );
  }
}

/**
 * Parse and fully verify a saved best-run ghost entry against its expected namespace.
 * Returns both the entry and its verified Replay; throws BestGhostRejected otherwise.
 */
export function parseBestGhostEntry(
  raw: unknown,
  expect?: GhostNamespace,
  check: GhostCheck = {},
): { entry: BestGhostEntry; replay: Replay } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new BestGhostRejected(
      "malformed",
      playerMessageFor("malformed"),
      "entry is not an object",
    );
  }
  const o = raw as Record<string, unknown>;
  if (o.schema !== BEST_GHOST_SCHEMA) {
    if (
      typeof o.schema === "string" &&
      o.schema.startsWith("edgework-replay/")
    ) {
      throw new BestGhostRejected(
        "legacy",
        playerMessageFor("legacy"),
        `bare ${o.schema} has no best-ghost envelope`,
      );
    }
    throw new BestGhostRejected(
      "malformed",
      playerMessageFor("malformed"),
      `schema ${JSON.stringify(o.schema)}`,
    );
  }

  const namespace = validateNamespace(o.namespace);
  if (expect) assertNamespaceMatches(namespace, expect);

  const finishTime = o.finishTime;
  if (
    typeof finishTime !== "number" ||
    !Number.isFinite(finishTime) ||
    finishTime <= 0
  ) {
    throw new BestGhostRejected(
      "score",
      playerMessageFor("score"),
      `invalid finishTime ${String(finishTime)}`,
    );
  }
  const score = o.score;
  if (
    score !== undefined &&
    (typeof score !== "number" || !Number.isFinite(score) || score <= 0)
  ) {
    throw new BestGhostRejected(
      "score",
      playerMessageFor("score"),
      `invalid score ${String(score)}`,
    );
  }
  if (
    typeof o.simVersion !== "string" ||
    typeof o.paramsHash !== "string" ||
    typeof o.savedAtUtc !== "string"
  ) {
    throw new BestGhostRejected(
      "malformed",
      playerMessageFor("malformed"),
      "missing header metadata",
    );
  }
  if (o.simVersion !== REPLAY_SOLVER) {
    throw new BestGhostRejected(
      "simVersion",
      playerMessageFor("simVersion"),
      `${o.simVersion} != ${REPLAY_SOLVER}`,
    );
  }
  const timeline = validateTimeline(o.timeline);

  let replay: Replay;
  let seracGhost: RaceGhost | undefined;
  if (namespace.mode === "serac") {
    if (!o.seracGhost) {
      throw new BestGhostRejected(
        "malformed",
        playerMessageFor("malformed"),
        "serac entry missing seracGhost",
      );
    }
    try {
      replay = parseRaceGhost(JSON.stringify(o.seracGhost), {
        trackVersion: namespace.trackVersion,
        easy: namespace.easy,
        verify: check.verify,
      });
    } catch (e) {
      if (e instanceof RaceGhostRejected) {
        throw new BestGhostRejected(
          e.reason,
          playerMessageFor(e.reason),
          e.message,
        );
      }
      throw new BestGhostRejected(
        "malformed",
        playerMessageFor("malformed"),
        String(e),
      );
    }
    seracGhost = o.seracGhost as RaceGhost;
  } else {
    if (!o.replay) {
      throw new BestGhostRejected(
        "malformed",
        playerMessageFor("malformed"),
        "entry missing replay",
      );
    }
    try {
      replay = parseReplay(JSON.stringify(o.replay));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const reason: GhostRefusedReason = /solver/i.test(msg)
        ? "simVersion"
        : "malformed";
      throw new BestGhostRejected(reason, playerMessageFor(reason), msg);
    }
    const tick =
      check.verify === false ? null : rinkDivergence(replay, namespace.mode);
    if (tick !== null) {
      throw new BestGhostRejected(
        "divergence",
        playerMessageFor("divergence"),
        `diverged at tick ${tick}`,
      );
    }
  }

  const hash = replayParamsHash(replay);
  if (o.paramsHash !== hash) {
    throw new BestGhostRejected(
      "paramsHash",
      playerMessageFor("paramsHash"),
      `${o.paramsHash} != ${hash}`,
    );
  }

  const entry: BestGhostEntry = {
    schema: BEST_GHOST_SCHEMA,
    namespace,
    finishTime,
    ...(score === undefined ? {} : { score }),
    savedAtUtc: o.savedAtUtc,
    simVersion: replay.solver,
    paramsHash: hash,
    timeline,
    ...(seracGhost ? { seracGhost } : { replay }),
  };
  return { entry, replay };
}

/**
 * Load a saved ghost store from JSON. Individual damaged or outdated entries are dropped with
 * clear reasons instead of throwing away valid ghosts for other modes/tracks.
 */
export function parseBestGhostStore(
  json: string,
  check: GhostCheck = {},
): {
  store: BestGhostStore;
  dropped: DroppedGhost[];
} {
  const dropped: DroppedGhost[] = [];
  let root: unknown;
  try {
    root = JSON.parse(json);
  } catch {
    return {
      store: emptyBestGhostStore(),
      dropped: [
        {
          key: "*",
          reason: "malformed",
          message: playerMessageFor("malformed"),
        },
      ],
    };
  }
  if (!root || typeof root !== "object" || Array.isArray(root)) {
    return {
      store: emptyBestGhostStore(),
      dropped: [
        {
          key: "*",
          reason: "malformed",
          message: playerMessageFor("malformed"),
        },
      ],
    };
  }
  const r = root as Record<string, unknown>;
  if (
    r.schema !== BEST_GHOST_STORE_SCHEMA ||
    !r.entries ||
    typeof r.entries !== "object" ||
    Array.isArray(r.entries)
  ) {
    const reason: GhostRefusedReason =
      typeof r.schema === "string" && r.schema.startsWith("edgework-replay/")
        ? "legacy"
        : "malformed";
    return {
      store: emptyBestGhostStore(),
      dropped: [{ key: "*", reason, message: playerMessageFor(reason) }],
    };
  }

  const store = emptyBestGhostStore();
  for (const [key, rawEntry] of Object.entries(
    r.entries as Record<string, unknown>,
  )) {
    try {
      const { entry } = parseBestGhostEntry(rawEntry, undefined, check);
      const expectedKey = ghostNamespaceKey(entry.namespace);
      if (key !== expectedKey) {
        throw new BestGhostRejected(
          "namespace",
          playerMessageFor("namespace"),
          `key ${key} != ${expectedKey}`,
        );
      }
      store.entries[key] = entry;
    } catch (e) {
      if (e instanceof BestGhostRejected) {
        dropped.push({ key, reason: e.reason, message: e.playerMessage });
      } else {
        dropped.push({
          key,
          reason: "malformed",
          message: playerMessageFor("malformed"),
        });
      }
    }
  }
  return { store, dropped };
}

export function serializeBestGhostStore(store: BestGhostStore): string {
  return JSON.stringify(store);
}

export function getBestGhost(
  store: BestGhostStore,
  expect: GhostNamespace,
  check: GhostCheck = {},
): {
  entry: BestGhostEntry | null;
  replay: Replay | null;
  dropped?: DroppedGhost;
} {
  const key = ghostNamespaceKey(expect);
  const raw = store.entries[key];
  if (!raw) return { entry: null, replay: null };
  try {
    const { entry, replay } = parseBestGhostEntry(raw, expect, check);
    return { entry, replay };
  } catch (e) {
    const reason: GhostRefusedReason =
      e instanceof BestGhostRejected ? e.reason : "malformed";
    return {
      entry: null,
      replay: null,
      dropped: { key, reason, message: playerMessageFor(reason) },
    };
  }
}

/**
 * Record a completed run if it is valid, ghostable, and faster than any saved best in its namespace.
 * Never mutates the input store.
 */
export function recordBestGhost(
  store: BestGhostStore,
  candidate: RecordBestCandidate,
  check: GhostCheck = {},
): RecordBestResult {
  const ns = validateNamespace(candidate.namespace);
  const key = ghostNamespaceKey(ns);
  const existing = store.entries[key] ?? null;
  const previousBest = existing ? existing.finishTime : null;

  if (candidate.ghostable === false) {
    return {
      store,
      updated: false,
      previousBest,
      refused: {
        key,
        reason: "notGhostable",
        message: playerMessageFor("notGhostable"),
      },
    };
  }
  if (!Number.isFinite(candidate.finishTime) || candidate.finishTime <= 0) {
    return {
      store,
      updated: false,
      previousBest,
      refused: { key, reason: "score", message: playerMessageFor("score") },
    };
  }

  let entry: BestGhostEntry;
  try {
    const raw: BestGhostEntry = {
      schema: BEST_GHOST_SCHEMA,
      namespace: ns,
      finishTime: candidate.finishTime,
      ...(candidate.score === undefined ? {} : { score: candidate.score }),
      savedAtUtc: candidate.savedAtUtc ?? "",
      simVersion: candidate.replay.solver,
      paramsHash: replayParamsHash(candidate.replay),
      timeline: validateTimeline(candidate.timeline),
      ...(ns.mode === "serac"
        ? {
            seracGhost: makeRaceGhost(
              candidate.replay,
              ns.trackVersion,
              ns.easy,
            ),
          }
        : { replay: candidate.replay }),
    };
    entry = parseBestGhostEntry(raw, ns, check).entry;
  } catch (e) {
    const reason: GhostRefusedReason =
      e instanceof BestGhostRejected ? e.reason : "malformed";
    return {
      store,
      updated: false,
      previousBest,
      refused: { key, reason, message: playerMessageFor(reason) },
    };
  }

  const better =
    !existing ||
    (entry.score !== undefined && existing.score !== undefined
      ? entry.score > existing.score
      : entry.finishTime < existing.finishTime);
  if (!better) {
    return { store, updated: false, previousBest };
  }

  return {
    store: {
      schema: BEST_GHOST_STORE_SCHEMA,
      entries: { ...store.entries, [key]: entry },
    },
    updated: true,
    previousBest,
  };
}

/**
 * Compute live ahead/behind split time against a ghost timeline at `progress`.
 * Returns null if progress is outside the recorded timeline or values are not finite.
 */
export function computeSplitDelta(
  timeline: readonly GhostSample[],
  progress: number,
  elapsed: number,
): SplitDelta | null {
  if (
    timeline.length < 2 ||
    !Number.isFinite(progress) ||
    !Number.isFinite(elapsed)
  )
    return null;
  const first = timeline[0],
    last = timeline[timeline.length - 1];
  if (progress < first.progress || progress > last.progress) return null;

  let lo = 0,
    hi = timeline.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (timeline[mid].progress <= progress) lo = mid;
    else hi = mid;
  }
  const a = timeline[lo],
    b = timeline[hi];
  const span = b.progress - a.progress;
  const ghostTime =
    span > 1e-9
      ? a.time + ((progress - a.progress) / span) * (b.time - a.time)
      : a.time;
  const deltaSeconds = elapsed - ghostTime;
  const rounded = Math.abs(deltaSeconds) < 0.005 ? 0 : deltaSeconds;
  const sign = rounded > 0 ? "+" : rounded < 0 ? "-" : "";
  const label = `${sign}${Math.abs(rounded).toFixed(2)} s`;
  return { deltaSeconds, ghostTime, ahead: rounded < 0, label };
}

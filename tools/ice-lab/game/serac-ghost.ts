// tools/ice-lab/game/serac-ghost.ts — race ghosts for The Serac Descent (T2).
//
// A race ghost is an ordinary edgework-replay/1 clip inside a pinned envelope:
//
//   { schema: "edgework-serac-ghost/1",
//     header: { simVersion, paramsHash, trackId, trackVersion, easy },
//     replay: <edgework-replay/1, unchanged> }
//
// The replay format itself (sim/replay.ts, its fixture and CI's verify step)
// is a shared contract and is not touched: figure replays load exactly as
// before. Only the race's ghost loader requires the header, and it fails
// closed. A bare replay, a missing field, a different solver, params that do
// not hash to the header, params without the race overlay, another track
// version, the other Easy/standard namespace or any divergence on playback is
// refused with a reason. A ghost is never played "best effort": a 15.5-era
// ghost under 18-cap params would be a desync or a lie (owner, 2026-12-21).

import { crc32 } from "../sim/math.ts";
import type { Params } from "../sim/params.ts";
import { REPLAY_SOLVER, parseReplay, verifyReplay } from "../sim/replay.ts";
import type { Replay } from "../sim/replay.ts";
import { DOWNHILL_OVERLAY } from "./serac.ts";
import { act1Surface } from "./serac-act1v2.ts";

export const RACE_GHOST_SCHEMA = "edgework-serac-ghost/1";
export const SERAC_TRACK_ID = "serac-descent";

export interface RaceGhostHeader {
  /** The solver build that recorded it: REPLAY_SOLVER. */
  simVersion: string;
  /** crc32 (hex) of the canonical JSON of every params set the replay carries, overlay included. */
  paramsHash: string;
  trackId: string;
  /** The track data's own version; T3's corridor data supplies it. */
  trackVersion: string;
  /** Easy runs are their own namespace, not just a tag (owner, 2026-12-21). */
  easy: boolean;
}

export interface RaceGhost {
  schema: typeof RACE_GHOST_SCHEMA;
  header: RaceGhostHeader;
  replay: Replay;
}

export type RaceGhostReason =
  | "legacy" | "malformed" | "simVersion" | "paramsHash" | "overlay"
  | "track" | "trackVersion" | "namespace" | "divergence";

/** A refused ghost. `reason` is machine-readable; the message says what differed. */
export class RaceGhostRejected extends Error {
  readonly reason: RaceGhostReason;
  constructor(reason: RaceGhostReason, message: string) {
    super(`Race ghost refused (${reason}): ${message}`);
    this.name = "RaceGhostRejected";
    this.reason = reason;
  }
}

/** Canonical JSON: sorted object keys, arrays in order. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) => {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const o = v as Record<string, unknown>;
      return Object.fromEntries(Object.keys(o).sort().map(k => [k, o[k]]));
    }
    return v;
  });
}

/** The initial params and every mid-run params snapshot, in order. */
function paramsSets(replay: Replay): Params[] {
  return [replay.initial.params, ...replay.frames.flatMap(f => (f.params ? [f.params] : []))];
}

/** crc32 of the canonical JSON of every params set in the replay, as 8 hex digits. */
export function replayParamsHash(replay: Replay): string {
  return crc32(new TextEncoder().encode(canonical(paramsSets(replay)))).toString(16).padStart(8, "0");
}

/** Wrap a recorded race replay with its pins. */
export function makeRaceGhost(replay: Replay, trackVersion: string, easy: boolean): RaceGhost {
  return {
    schema: RACE_GHOST_SCHEMA,
    header: {
      simVersion: replay.solver,
      paramsHash: replayParamsHash(replay),
      trackId: SERAC_TRACK_ID,
      trackVersion,
      easy,
    },
    replay,
  };
}

export interface RaceGhostExpect {
  trackVersion: string;
  easy: boolean;
  /** false: every pin but the tick-by-tick check, for a caller that checks each tick as the ghost skates. */
  verify?: boolean;
}

const HEADER_FIELDS: Array<[keyof RaceGhostHeader, "string" | "boolean"]> = [
  ["simVersion", "string"], ["paramsHash", "string"], ["trackId", "string"],
  ["trackVersion", "string"], ["easy", "boolean"],
];

/**
 * Parse and check a race ghost; returns the replay only if every pin holds and
 * the replay verifies with no divergence. Throws RaceGhostRejected otherwise.
 */
export function parseRaceGhost(json: string, expect: RaceGhostExpect): Replay {
  let root: unknown;
  try { root = JSON.parse(json); } catch { throw new RaceGhostRejected("malformed", "not JSON"); }
  if (!root || typeof root !== "object" || Array.isArray(root))
    throw new RaceGhostRejected("malformed", "not an object");
  const r = root as Record<string, unknown>;
  if (r.schema !== RACE_GHOST_SCHEMA) {
    if (typeof r.schema === "string" && r.schema.startsWith("edgework-replay/"))
      throw new RaceGhostRejected("legacy", `a bare ${r.schema} clip has no race header; it cannot be raced against`);
    throw new RaceGhostRejected("malformed", `schema ${JSON.stringify(r.schema)} is not ${RACE_GHOST_SCHEMA}`);
  }
  const h = r.header as Record<string, unknown> | undefined;
  if (!h || typeof h !== "object") throw new RaceGhostRejected("legacy", "the race header is missing");
  for (const [k, type] of HEADER_FIELDS)
    if (typeof h[k] !== type) throw new RaceGhostRejected("malformed", `header.${k} is missing or not a ${type}`);
  const header = h as unknown as RaceGhostHeader;

  let replay: Replay;
  try { replay = parseReplay(JSON.stringify(r.replay)); } catch (e) {
    // parseReplay refuses a solver mismatch itself; report it under its own reason.
    const msg = e instanceof Error ? e.message : String(e);
    throw new RaceGhostRejected(/solver/i.test(msg) ? "simVersion" : "malformed", msg);
  }

  if (header.simVersion !== REPLAY_SOLVER || replay.solver !== header.simVersion)
    throw new RaceGhostRejected("simVersion", `recorded on ${header.simVersion}, this build is ${REPLAY_SOLVER}`);
  const actual = replayParamsHash(replay);
  if (header.paramsHash !== actual)
    throw new RaceGhostRejected("paramsHash", `header says ${header.paramsHash}, the replay's params hash to ${actual}`);
  for (const p of paramsSets(replay))
    for (const [k, v] of Object.entries(DOWNHILL_OVERLAY))
      if (p[k as keyof Params] !== v)
        throw new RaceGhostRejected("overlay", `params.${k} is ${String(p[k as keyof Params])}, the race overlay sets ${String(v)}`);
  if (header.trackId !== SERAC_TRACK_ID)
    throw new RaceGhostRejected("track", `track ${header.trackId} is not ${SERAC_TRACK_ID}`);
  if (header.trackVersion !== expect.trackVersion)
    throw new RaceGhostRejected("trackVersion", `recorded on track ${header.trackVersion}, this track is ${expect.trackVersion}`);
  if (header.easy !== expect.easy)
    throw new RaceGhostRejected("namespace", `an ${header.easy ? "Easy" : "standard"} ghost in the ${expect.easy ? "Easy" : "standard"} namespace`);

  if (expect.verify === false) return replay;
  const { divergence } = verifyReplay(replay, act1Surface());
  if (divergence) throw new RaceGhostRejected("divergence", `the replay diverges at tick ${divergence.tick}`);
  return replay;
}

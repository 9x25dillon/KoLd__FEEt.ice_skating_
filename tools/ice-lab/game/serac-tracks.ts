// tools/ice-lab/game/serac-tracks.ts — the Serac track registry and its lock gate.
//
// Every race track file under game/tracks/ is listed here with the sha256 of
// its bytes and the owner's lock state. Race mode loads a track ONLY through
// raceTrack(), which refuses an unlocked track, an unlisted one and one whose
// bytes no longer match the recorded hash. Audit tools read a track through
// evidenceTrack(), which checks the hash but not the lock.
//
// The lock is the owner's alone (owner response, 2026-12-22): a track turns
// locked:true only in a commit that quotes the owner's lock message, behind the
// owner-lock CI gate (docs/owner-lock.md). Nothing here is ever flipped to make
// a test or a race pass.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export type TrackStatus = "quarantined" | "experimental" | "locked";

export interface TrackEntry {
  /** Path under game/. */
  file: string;
  /** sha256 of the file's bytes, as committed. */
  sha256: string;
  locked: boolean;
  status: TrackStatus;
  note: string;
  /** The owner's lock message, quoted. Required on a locked entry; race mode refuses a locked entry without it. */
  ownerLock?: string;
}

export const TRACKS: Readonly<Record<string, Readonly<TrackEntry>>> = Object.freeze({
  "serac-act1-v1": Object.freeze({
    file: "tracks/serac-act1-v1.json",
    sha256: "1b62aa81c8ce6ccdcf117277d264b8ccc3870aeb70024917d42202756454b337",
    locked: false,
    status: "quarantined",
    note:
      "Merged to main unlocked via PR #261 (2026-12-22 05:49 UTC). NOT LOCKED by the owner: turn 0 on the 5 m/s " +
      "boundary, straight-line entry speeds, gate (d) carve limit without provenance, gate (b) at the cap only. " +
      "Its bytes came from CachyOS Node and do not regenerate on the official build. Kept as evidence; never raced.",
  }),
  "serac-act1-v2": Object.freeze({
    file: "tracks/serac-act1-v2.json",
    sha256: "187ecf4f197bc6546f061151afc6bc9573e70864ecefbd2e13952e504bf4be1b",
    locked: true,
    status: "locked",
    note:
      "Generated 2026-12-22 (serac-act1-gen/2, seed 1); regenerates byte for byte on every Node build. Locked by " +
      "the owner on these bytes. The file's own \"locked\": false is what the generator wrote before the lock and " +
      "stays, because it is inside the locked hash: the registry, not the file, carries the lock.",
    ownerLock:
      "OWNER RESPONSE — CI incident accepted; #262 approved; Act I v2 LOCKED with conditions; T5 gated. " +
      "ACT I v2: LOCKED. Turn list, seed 1, serac-act1-gen/2, file hash 187ecf4f…, constraint hash 48d44212… " +
      "approved as reported: turn 0 at 31.73 m / 6.49 m/s, all margins met, gate (d) on the validated 29.60 m " +
      "limit, 32 runs no fall/no skid, grip margin 33–73%, both Node builds + CI green.",
  }),
});

export class TrackRefused extends Error {
  readonly id: string;
  readonly reason: "unlisted" | "unlocked" | "hash";
  constructor(id: string, reason: "unlisted" | "unlocked" | "hash") {
    super(`track ${id} refused: ${reason}`);
    this.name = "TrackRefused";
    this.id = id;
    this.reason = reason;
  }
}

const HERE = dirname(fileURLToPath(import.meta.url));

/** The bytes as parsed JSON, refused unless they hash to what the registry recorded. */
export function checkTrackBytes(id: string, entry: Readonly<TrackEntry>, bytes: Uint8Array): unknown {
  if (createHash("sha256").update(bytes).digest("hex") !== entry.sha256) throw new TrackRefused(id, "hash");
  return JSON.parse(Buffer.from(bytes).toString("utf8"));
}

type Registry = Readonly<Record<string, Readonly<TrackEntry>>>;

function read(id: string, registry: Registry = TRACKS): { entry: Readonly<TrackEntry>; data: unknown } {
  const entry = registry[id];
  if (!entry) throw new TrackRefused(id, "unlisted");
  return { entry, data: checkTrackBytes(id, entry, readFileSync(join(HERE, entry.file))) };
}

/** For audits and reports: the hash is checked, the lock is not. */
export function evidenceTrack(id: string): { entry: Readonly<TrackEntry>; data: unknown } {
  return read(id);
}

/**
 * The only way race mode gets a track: refused unless the owner locked it (the
 * flag, the status and the quoted lock message, all three) and its bytes match.
 * `registry` is for tests; race mode uses TRACKS.
 */
export function raceTrack(id: string, registry: Registry = TRACKS): unknown {
  const entry = registry[id];
  if (!entry) throw new TrackRefused(id, "unlisted");
  if (!entry.locked || entry.status !== "locked" || !entry.ownerLock) throw new TrackRefused(id, "unlocked");
  return read(id, registry).data;
}

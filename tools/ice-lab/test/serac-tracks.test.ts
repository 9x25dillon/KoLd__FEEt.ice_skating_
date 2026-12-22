// The Serac track lock gate (containment, owner response 2026-12-22): race
// mode cannot load an unlocked track; Act I v1 is quarantined evidence.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { checkTrackBytes, evidenceTrack, raceTrack, TRACKS, TrackRefused } from "../game/serac-tracks.ts";

const refused = (reason: string) => (e: unknown) => e instanceof TrackRefused && e.reason === reason;

test("race mode refuses Act I v1: it is quarantined, never locked", () => {
  assert.equal(TRACKS["serac-act1-v1"].locked, false);
  assert.equal(TRACKS["serac-act1-v1"].status, "quarantined");
  assert.throws(() => raceTrack("serac-act1-v1"), refused("unlocked"));
});

test("race mode refuses every track the owner has not locked, and any track not listed", () => {
  for (const [id, t] of Object.entries(TRACKS)) {
    if (!t.locked || t.status !== "locked" || !t.ownerLock) assert.throws(() => raceTrack(id), refused("unlocked"), id);
  }
  assert.throws(() => raceTrack("serac-act1-v9"), refused("unlisted"));
});

test("every locked track quotes the owner's lock, naming its own file hash", () => {
  const locked = Object.entries(TRACKS).filter(([, t]) => t.locked);
  assert.deepEqual(locked.map(([id]) => id), ["serac-act1-v2"]);
  for (const [id, t] of locked) {
    assert.equal(t.status, "locked", id);
    assert.match(t.ownerLock ?? "", /^OWNER RESPONSE/, id);
    assert.ok((t.ownerLock ?? "").includes(t.sha256.slice(0, 8)), `${id}: the quote names another hash`);
  }
});

test("race mode needs all three marks of a lock: the flag, the status and the owner's quoted message", () => {
  const v2 = TRACKS["serac-act1-v2"];
  for (const fake of [{ ...v2, ownerLock: undefined }, { ...v2, ownerLock: "" }, { ...v2, status: "experimental" as const }, { ...v2, locked: false }]) {
    assert.throws(() => raceTrack("serac-act1-v2", { "serac-act1-v2": fake }), refused("unlocked"));
  }
  assert.doesNotThrow(() => raceTrack("serac-act1-v2", { "serac-act1-v2": { ...v2 } }));
});

test("race mode loads Act I v2, the owner-locked bytes", () => {
  const data = raceTrack("serac-act1-v2") as { version: string; seed: number; locked: boolean; constraintHash: string };
  assert.equal(data.version, "act1-v2");
  assert.equal(data.seed, 1);
  assert.equal(data.constraintHash, "48d44212672a7ae20f5ab3bdf156735d551b6fcd4749d4935c3afe9a23fe85eb");
  assert.equal(data.locked, false, "the file keeps what the generator wrote; the registry carries the lock");
});

test("the v1 evidence is kept byte for byte: its hash matches the registry", () => {
  const { entry, data } = evidenceTrack("serac-act1-v1");
  assert.equal(entry.file, "tracks/serac-act1-v1.json");
  assert.equal((data as { version: string }).version, "act1-v1");
  assert.equal((data as { seed: number }).seed, 1);
});

test("a track whose bytes changed by one character is refused, even as evidence", () => {
  const entry = TRACKS["serac-act1-v1"];
  const bytes = readFileSync(new URL("../game/" + entry.file, import.meta.url));
  assert.doesNotThrow(() => checkTrackBytes("serac-act1-v1", entry, bytes));
  const tampered = Buffer.from(bytes);
  tampered[tampered.length - 2] ^= 1;
  assert.throws(() => checkTrackBytes("serac-act1-v1", entry, tampered), refused("hash"));
});

test("every file in game/tracks is in the registry: no track ships unlisted", () => {
  const files = readdirSync(new URL("../game/tracks/", import.meta.url)).filter((f) => f.endsWith(".json"));
  const listed = new Set(Object.values(TRACKS).map((t) => t.file.replace(/^tracks\//, "")));
  for (const f of files) assert.ok(listed.has(f), `${f} is not in TRACKS`);
});

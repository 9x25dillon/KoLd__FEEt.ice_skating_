import { strict as assert } from "node:assert";
import { test } from "node:test";
import { AURORA_REFERENCE_LIBRARY } from "../game/aurora.ts";
import { MAX_POSE_BYTES, readReferenceFile } from "../game/aurora-file.ts";

const picked = (name: string, type: string, body = "", size = body.length) => ({ name, type, size, text: async () => body });

test("a pose file of the player's own drives the hologram", async () => {
  const body = JSON.stringify({ keyframes: [{ t: 1, x: 3, arms: 1 }, { t: 0, x: 2 }] });
  const { reference, video, note } = await readReferenceFile(picked("my-spiral.json", "application/json", body));
  assert.equal(video, false);
  assert.equal(reference?.name, "my-spiral.json");
  assert.deepEqual(reference?.keyframes.map(k => k.t), [0, 1]);
  assert.match(note, /2 keyframes/);
});

test("a video is shown, never read, and only a clip we authored poses for moves the hologram", async () => {
  const unread = (name: string) => ({ ...picked(name, "video/webm", "", 5e8), text: async () => { throw new Error("read the video"); } });
  const own = await readReferenceFile(unread("practice.webm"));
  assert.deepEqual([own.video, own.reference], [true, null]);
  assert.match(own.note, /cannot copy a video/);
  const known = await readReferenceFile(unread("ref_nina-pinzarrone-spins_CC-BY-4.0.webm"));
  assert.equal(known.reference, AURORA_REFERENCE_LIBRARY[1]);
});

test("a file that cannot be a reference says why", async () => {
  await assert.rejects(readReferenceFile(picked("photo.png", "image/png", "\x89PNG")), /photo\.png is neither a video nor a JSON pose file/);
  await assert.rejects(readReferenceFile(picked("empty.json", "application/json", '{"keyframes":[]}')), /non-empty keyframes/);
  await assert.rejects(readReferenceFile(picked("huge.json", "application/json", "{}", MAX_POSE_BYTES + 1)), /too big/);
});

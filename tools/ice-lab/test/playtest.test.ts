// The facilitator's URL — app/playtest.ts.
//
// A measured block is chosen before the controller is handed over, so these
// hold what a URL can and cannot ask for: only §7's blocks the rig runs, a
// tester CODE (never a name), session 1 or 2, one of the four segments.

import { strict as assert } from "node:assert";
import { test } from "node:test";

import { parsePlaytest, BLOCKS, SEGMENTS, SEGMENT_NAMES } from "../app/playtest.ts";

test("the full facilitator URL reads as written", () => {
  assert.deepEqual(parsePlaytest("?playtest=1&block=figure8&tester=t07&session=2&segment=fan"),
    { on: true, block: "figure8", tester: "T07", session: 2, segment: "fan" });
});

test("bare ?playtest=1 is the rig's old playtest: free play, nothing else known", () => {
  assert.deepEqual(parsePlaytest("?playtest=1"),
    { on: true, block: "free", tester: null, session: null, segment: null });
  assert.equal(parsePlaytest("").on, false);
  assert.equal(parsePlaytest("?block=figure8").on, false, "a block without playtest is not a measured block");
});

test("malformed values become unknown, never a guess", () => {
  const p = parsePlaytest("?playtest&block=jumps&tester=Jane%20Doe&session=3&segment=everyone");
  assert.equal(p.block, "free", "the jump challenge is not a §7 block");
  assert.equal(p.tester, null, "a name is not a code");
  assert.equal(p.session, null);
  assert.equal(p.segment, null);
  assert.equal(parsePlaytest("?playtest&tester=T123456789").tester, null, "codes are 1..8 characters");
  assert.equal(parsePlaytest("?playtest&block=edges").block, "free",
    "the edge course is not §7's Slalom until someone decides it is");
});

test("blocks and segments are the plan's, and every segment has its §7 name", () => {
  // Re-pinned 2026-12-16 for the owner's Porter Q5 call: the Slalom block is
  // the plain weave (app/slalom.ts); the edge course stays out.
  assert.deepEqual([...BLOCKS], ["free", "figure8", "slalom"]);
  assert.equal(SEGMENTS.length, 4);
  for (const s of SEGMENTS) assert.ok(SEGMENT_NAMES[s].length > 0, s);
});

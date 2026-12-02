import { test } from "node:test";
import assert from "node:assert/strict";
import { LEGS_SPENT, LEGS_TIRED, legsCue } from "../game/fatigue.ts";

test("legsCue buckets fresh, tired, and spent leg stamina against documented thresholds", () => {
  assert.ok(LEGS_SPENT < LEGS_TIRED && LEGS_TIRED < 1);
  assert.deepEqual(legsCue(1.0, "jump"), { level: "fresh", pct: 100, jumpRisk: false, tip: "" });
  assert.deepEqual(legsCue(LEGS_TIRED, "jump"), { level: "fresh", pct: 85, jumpRisk: false, tip: "" });

  const tired = legsCue(0.80, "jump");
  assert.equal(tired.level, "tired");
  assert.equal(tired.pct, 80);
  assert.equal(tired.jumpRisk, true);
  assert.match(tired.tip, /80%/);
  assert.match(tired.tip, /tiring/i);

  const spent = legsCue(0.68, "combo");
  assert.equal(spent.level, "spent");
  assert.equal(spent.pct, 68);
  assert.equal(spent.jumpRisk, true);
  assert.match(spent.tip, /68%/);
  assert.match(spent.tip, /spent/i);
});

test("legsCue only flags jumpRisk when the active element is a jump or combo", () => {
  for (const element of [null, "glide", "edge", "crossover", "spin", "step", "pose", "spiral"]) {
    const cue = legsCue(0.60, element);
    assert.equal(cue.level, "spent");
    assert.equal(cue.pct, 60);
    assert.equal(cue.jumpRisk, false);
    assert.equal(cue.tip, "");
  }
});

test("legsCue clamps out-of-range and non-finite inputs safely", () => {
  assert.equal(legsCue(-0.5, "jump").pct, 0);
  assert.equal(legsCue(-0.5, "jump").level, "spent");
  assert.equal(legsCue(1.4, "jump").pct, 100);
  assert.equal(legsCue(1.4, "jump").level, "fresh");
  assert.equal(legsCue(Number.NaN, "jump").level, "fresh");
  assert.equal(legsCue(Number.NaN, "jump").pct, 100);
});

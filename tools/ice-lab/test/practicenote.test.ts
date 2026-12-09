import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { SIM_DT } from "../sim/params.ts";
import { createState, step } from "../sim/solver.ts";
import { FALL, NEUTRAL_INPUT } from "../sim/types.ts";
import type { JumpResult } from "../sim/types.ts";
import { setupParams } from "../game/setups.ts";
import { FALL_SHORT, PracticeWatch, fallNote, landingNote } from "../game/practicenote.ts";
import type { PracticeNote } from "../game/practicenote.ts";

const landing = (over: Partial<JumpResult>): JumpResult =>
  ({ ...createState(setupParams("simulation"), 5).landed, tick: 600, turned: 1.02, shortBy: 0, ...over });

test("a landing says what happened, never a score", () => {
  assert.deepEqual(landingNote(landing({})), { tick: 600, title: "CLEAN LANDING", detail: "1.02 rotations" });
  assert.deepEqual(landingNote(landing({ fall: true, shortBy: 0.8, turned: 0.7 })),
    { tick: 600, title: "DOWN", detail: "came down 0.8 of a turn short" });
  assert.equal(landingNote(landing({ fall: true, shortBy: 0.3 })).detail, "the landing edge didn't hold", "short, but not short enough to be why");
  assert.deepEqual(landingNote(landing({ stepOut: true, shortBy: 0.3, turned: 0.72 })), { tick: 600, title: "STEP-OUT", detail: "0.3 turn short" });
  assert.equal(landingNote(landing({ stepOut: true, shortBy: 0.01 })).detail, "1.02 rotations", "too little short to say");
  assert.deepEqual(landingNote(landing({ twoFoot: true })), { tick: 600, title: "TWO-FOOT LANDING", detail: "1.02 rotations" });
  assert.equal(landingNote(landing({ twoFoot: true, stepOut: true })).title, "STEP-OUT", "the step-out is the bigger fault");
  for (const over of [{}, { fall: true }, { stepOut: true }, { twoFoot: true }]) {
    const n = landingNote(landing(over));
    assert.doesNotMatch(`${n.title} ${n.detail}`, /TES|score|points|GOE/i);
  }
});

test("how short is the fall's cause exactly where sim/jump.ts says a short landing falls", () => {
  const jump = readFileSync(new URL("../sim/jump.ts", import.meta.url), "utf8");
  const rule = jump.match(/const fall = landingQuality < [\d.]+ \|\| shortBy > ([\d.]+);/);
  assert.ok(rule, "sim/jump.ts's fall rule moved");
  assert.equal(Number(rule[1]), FALL_SHORT);
});

test("a fall says its reason; a landing's fall is left to the landing", () => {
  assert.equal(fallNote(FALL.LeanExceeded, 9)!.detail, "the lean went past what your edge could hold at that speed");
  assert.equal(fallNote(FALL.BalanceTimeout, 9)!.detail, "balance drifted off and stayed off too long");
  assert.equal(fallNote(FALL.ToePickTrip, 9)!.detail, "the toe pick caught the ice");
  assert.equal(fallNote(FALL.Collision, 9)!.detail, "hit the boards hard enough to go down");
  assert.equal(fallNote(FALL.Pitched, 9)!.detail, "pitched past what the blade could catch");
  assert.equal(fallNote(FALL.Pitched, 9)!.title, "DOWN");
  assert.equal(fallNote(FALL.Landing, 9), null);
  assert.equal(fallNote(FALL.None, 9), null);
});

test("the watch keeps the newest: a landing once, a fall when it begins, nothing while she stays down", () => {
  const p = setupParams("simulation"), s = createState(p, 5), w = new PracticeWatch(s.landed.tick);
  // Read through a function: assert.equal narrows what it is handed, and the note changes under it.
  const note = (): PracticeNote | null => w.note;
  w.observe(s);
  assert.equal(note(), null, "a run starts with nothing to say");
  // A real fall from the solver: a lean far past what the edge holds.
  for (let i = 0; i < 1200 && !s.fallen; i++) {
    step(s, { ...NEUTRAL_INPUT, lean: 1, knee: 0.2, weight: 0.5 }, p, SIM_DT, []);
    w.observe(s);
  }
  assert.ok(s.fallen, "the solver let her down");
  const first = note()!;
  assert.equal(first.title, "DOWN");
  assert.equal(first.detail, fallNote(s.fallReason, 0)!.detail);
  assert.equal(first.tick, s.tick);
  s.tick += 30; w.observe(s);
  assert.equal(note(), first, "still down is the same fall");
  s.landed = { ...s.landed, tick: s.tick + 1, turned: 1, shortBy: 0, fall: false, stepOut: false, twoFoot: false };
  s.fallen = false; w.observe(s);
  assert.equal(note()!.title, "CLEAN LANDING");
});

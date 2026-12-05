// Independent reviewer farm-audit (qwen) of the r5 practice-week gate.
// Originally kept outside test/ so it did not count toward `npm test`; integrated into
// the regular suite on 2026-12-04 (from ~/Work(EdgeWork)/edgework-review-qwen-r5).
// Run alone: node --test test/review-career-farm.test.ts (from tools/ice-lab)
import { test } from "node:test";
import { strict as assert } from "node:assert";
import { CareerState, Choreography, CAREER_EVENTS } from "../game/career.ts";
import type { CareerEvent } from "../game/career.ts";

function finish(event: CareerEvent, falls = 0) {
  const c = new Choreography(event); c.index = event.routine.length; c.falls = falls; return c;
}
function lockedCareer() {
  const c = new CareerState();
  c.award(finish(CAREER_EVENTS[0]));
  while (c.weeks > 0) c.drill("toe");
  return c;
}

test("FARM: 100 stuck repeats without spending bank exactly 1 week and 0 XP", () => {
  const c = lockedCareer();
  const xp0 = c.profile.xp;
  assert.ok(c.outOfWeeks, "precondition: stuck");
  for (let i = 0; i < 100; i++) c.award(finish(CAREER_EVENTS[0]));
  assert.equal(c.weeks, 1, "the weeks<1 gate caps the bank at one practice week");
  assert.equal(c.profile.xp, xp0, "a practice week pays no XP");
});

test("FARM: a timed-out (done, not complete, medal 0) run when stuck pays nothing", () => {
  const c = lockedCareer();
  const ev = CAREER_EVENTS[0];
  const timedOut = new Choreography(ev);
  timedOut.elapsed = ev.seconds + 1; // done via time, index 0 < length so not complete -> medal 0
  assert.ok(timedOut.done && !timedOut.complete && timedOut.medal === 0, "constructed a done, unmedalled run");
  const before = c.weeks;
  c.award(timedOut);
  assert.equal(c.weeks, before, "no medal -> no practice week");
});

test("FARM: a repeat of a stat-locked event (i > unlocked) pays nothing", () => {
  const c = lockedCareer();
  assert.equal(c.unlocked, 0);
  const before = c.weeks;
  const earned = c.award(finish(CAREER_EVENTS[2]));
  assert.equal(earned, 0);
  assert.equal(c.weeks, before, "cannot skate a locked event for practice");
});

test("FARM: a practice week does not raise statCap or medalCap (no runaway unlock)", () => {
  const c = lockedCareer();
  const sc = c.statCap, mc = c.medalCap;
  c.award(finish(CAREER_EVENTS[0]));
  assert.equal(c.weeks, 1);
  assert.equal(c.statCap, sc, "stats unchanged");
  assert.equal(c.medalCap, mc, "medals unchanged");
  assert.ok(c.outOfWeeks === false, "with a week in hand the gate is closed");
});

test("FARM: the earn/spend grind never banks >1 and stops paying once training unlocks", () => {
  const c = lockedCareer();
  let maxWeeks = 0;
  for (let i = 0; i < 10 && c.statCap < c.medalCap; i++) {
    if (c.weeks < 1) c.award(finish(CAREER_EVENTS[0]));
    maxWeeks = Math.max(maxWeeks, c.weeks);
    assert.ok(c.weeks <= 1, "never more than one week in hand");
    c.train("edgeControl");
  }
  assert.equal(maxWeeks, 1, "banked at most one practice week");
  assert.ok(c.statCap >= c.medalCap, "training escaped the stat lock");
  const w = c.weeks;
  c.award(finish(CAREER_EVENTS[0]));
  assert.equal(c.weeks, w, "an unlocked career earns no practice week");
});

test("FARM: a worse medalled run (falls, medal 1) when stuck still gates at 1, no bank", () => {
  const c = lockedCareer();
  c.award(finish(CAREER_EVENTS[0], 5)); // medal 1, improved 0, medal>0, stuck -> +1
  assert.equal(c.weeks, 1);
  c.award(finish(CAREER_EVENTS[0], 5)); // weeks now 1 -> gate closed
  assert.equal(c.weeks, 1, "second worse run pays nothing");
});

test("FARM: a not-stuck career (stats adequate) with 0 weeks earns nothing from a repeat", () => {
  const c = new CareerState();
  c.award(finish(CAREER_EVENTS[0]));
  while (c.statCap < 1) c.train("edgeControl");
  while (c.weeks > 0) c.drill("toe");
  assert.ok(c.statCap >= c.medalCap, "not stat-locked");
  assert.equal(c.weeks, 0);
  assert.ok(!c.outOfWeeks);
  c.award(finish(CAREER_EVENTS[0]));
  assert.equal(c.weeks, 0, "not stuck -> no practice week");
});

// Easy runs are tagged (the owner, 2026-12-18, Hand_off Open question 0): an Easy run counts the
// same, and every record it sets says so — the career's outings and bests, the arm drill's best,
// the arcade board, and the story's words about them. Saves from before the tag restore untagged.

import { test } from "node:test";
import { strict as assert } from "node:assert";

import { outing, addOuting, isOuting, remember, afterRun } from "../game/history.ts";
import type { Outing } from "../game/history.ts";
import { rollOfHonour } from "../game/lore.ts";
import { CAREER_EVENTS, CareerState, Choreography } from "../game/career.ts";
import type { CareerEvent } from "../game/career.ts";
import { ArcadeBoard, ArcadeRun } from "../game/modes.ts";
import { standings } from "../game/rivals.ts";

const top = (i: number) => Math.max(...standings(i, null).map(r => r.score));
const run = (i: number, over: number, easy?: boolean) => ({ complete: true, score: top(i) + over, medal: 3, falls: 0, ...(easy === undefined ? {} : { easy }) });

test("an outing skated on Easy carries easy: true; any other carries nothing, and both restore", () => {
  const plain = outing([], 0, run(0, 1));
  assert.equal("easy" in plain, false, "a normal run's outing is unchanged");
  assert.equal("easy" in outing([], 0, run(0, 1, false)), false);
  const easy = outing([], 0, run(0, 1, true));
  assert.equal(easy.easy, true);
  assert.ok(isOuting(plain) && isOuting(easy));
  assert.equal(isOuting({ ...easy, easy: false }), false, "only true is a tag");
  assert.equal(isOuting({ ...easy, easy: "yes" }), false);
});

test("the story says when the run it quotes was on Easy", () => {
  // Second normally, then first on Easy: the roll's season entry is the Easy win.
  let h: Outing[] = addOuting([], outing([], 0, run(0, -0.01)));
  assert.equal(h[0].place, 2);
  h = addOuting(h, outing(h, 0, run(0, 3, true)));
  assert.match(afterRun(h)[0], /^A personal best here: .*, on Easy\.$/);
  assert.match(remember(h, 0)[0], /^Last time here you finished first with [\d.]+, on Easy\./);
  const roll = rollOfHonour(CAREER_EVENTS[0].id, h);
  assert.equal(roll.at(-1)?.note, "on Easy");
  const plain = addOuting([], outing([], 0, run(0, 1)));
  assert.doesNotMatch(remember(plain, 0)[0], /Easy/);
  assert.equal(rollOfHonour(CAREER_EVENTS[0].id, plain).at(-1)?.note, undefined);
});

function finish(event: CareerEvent) { const c = new Choreography(event); c.index = event.routine.length; return c; }

test("a career best set on Easy is tagged until a better normal run replaces it, and saves", () => {
  const c = new CareerState();
  const r = finish(CAREER_EVENTS[0]);
  c.award(r, true);
  assert.equal(c.history.at(-1)?.easy, true);
  assert.equal(c.best[0], r.segmentScore);
  assert.equal(c.bestEasy[0], true);
  const back = CareerState.restore(c.serialize());
  assert.equal(back.bestEasy[0], true);
  assert.equal(back.history.at(-1)?.easy, true);
  // The same score again, normally: not a better one, so the tag stays with the best.
  c.award(finish(CAREER_EVENTS[0]));
  assert.equal(c.bestEasy[0], true);
  assert.equal("easy" in c.history.at(-1)!, false);
  // A save from before the tag: every best restores as a normal one.
  const old = JSON.parse(c.serialize()); delete old.bestEasy; delete old.armBestEasy;
  assert.deepEqual(CareerState.restore(JSON.stringify(old)).bestEasy, CAREER_EVENTS.map(() => false));
  // A tag on an event with no best is dropped.
  const odd = JSON.parse(c.serialize()); odd.bestEasy = CAREER_EVENTS.map(() => true);
  assert.deepEqual(CareerState.restore(JSON.stringify(odd)).bestEasy, c.best.map(b => b !== null));
});

test("an arm drill best set on Easy is tagged; a better normal one clears it", () => {
  const c = new CareerState();
  assert.equal(c.recordDrill(0, 40, true), 40);
  assert.deepEqual(c.armBestEasy, [true, false, false]);
  c.recordDrill(0, 30);
  assert.equal(c.armBestEasy[0], true, "a lower score changes nothing");
  c.recordDrill(0, 50);
  assert.equal(c.armBestEasy[0], false);
  c.recordDrill(1, 20, true);
  assert.deepEqual(CareerState.restore(c.serialize()).armBestEasy, [false, true, false]);
});

test("an arcade climb with any round on Easy goes on the board tagged, and the board restores it", () => {
  const board = new ArcadeBoard();
  const easy = new ArcadeRun("career");
  easy.record(easy.current!.target + 1, true);
  easy.record(easy.current!.target + 1, true, true);
  while (!easy.over) easy.record(0, false);
  assert.equal(easy.easy, true);
  const normal = new ArcadeRun("career");
  normal.record(normal.current!.target + 2, true);
  while (!normal.over) normal.record(0, false);
  board.add(easy, "A");
  board.add(normal, "B");
  const back = ArcadeBoard.restore(board.serialize());
  assert.deepEqual(back.entries.map(e => [e.name, e.easy ?? null]), board.entries.map(e => [e.name, e.name === "A" ? true : null]));
  assert.equal("easy" in back.entries.find(e => e.name === "B")!, false);
  const bad = JSON.parse(board.serialize()); bad.entries[0].easy = 1;
  assert.equal(ArcadeBoard.restore(JSON.stringify(bad)).entries.length, 1, "a malformed tag drops its entry");
});

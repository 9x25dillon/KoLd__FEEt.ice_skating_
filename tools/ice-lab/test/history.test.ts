// The story that remembers (owner, 2026-12-16): game/history.ts (what you did)
// and game/lore.ts (what was there before you, and what happens to everyone else).

import { test } from "node:test";
import { strict as assert } from "node:assert";

import { outing, addOuting, isOuting, ledger, ledgers, archive, remember, afterRun, MAX_OUTINGS } from "../game/history.ts";
import type { Outing } from "../game/history.ts";
import { COACH_STORY, EVENT_PAST, LIVES, RIVAL_SAYS, livesFor, rollOfHonour, rivalSays } from "../game/lore.ts";
import { CAREER_EVENTS, CareerState, SEASONS } from "../game/career.ts";
import type { Choreography } from "../game/career.ts";
import { RIVALS, YOU, standings } from "../game/rivals.ts";

const GALA = CAREER_EVENTS.findIndex(e => e.exhibition);
const S2 = SEASONS[1].first;
/** A score that places you exactly `place` in event `i`'s field. */
function scoreFor(i: number, place: number): number {
  const rivals = standings(i, null).map(r => r.score).sort((a, b) => b - a);
  if (place === 1) return rivals[0] + 5;
  if (place > rivals.length) return Math.max(0.5, rivals[rivals.length - 1] - 1);
  return (rivals[place - 2] + rivals[place - 1]) / 2;
}
const run = (i: number, place: number, falls = 0) => ({ complete: true, score: scoreFor(i, place), medal: falls ? 2 : 3, falls });
function skate(h: Outing[], i: number, place: number, falls = 0): Outing[] { return addOuting(h, outing(h, i, run(i, place, falls))); }

test("an outing places you against the event's field and names who was ahead and behind", () => {
  const o = outing([], 0, run(0, 3));
  assert.equal(o.place, 3);
  assert.equal(o.ahead.length, 2);
  assert.equal(o.behind.length, standings(0, null).length - 2);
  assert.ok(o.best, "the first finished score at an event is a best");
  assert.equal(o.season, 1);
  assert.ok(isOuting(o));
  const second = outing([o], 0, { ...run(0, 4) });
  assert.equal(second.best, false, "a lower score is not a best");
});

test("an unfinished run is remembered without a score or place; the gala places nobody", () => {
  const u = outing([], 0, { complete: false, score: 9, medal: 0, falls: 4 });
  assert.equal(u.score, null);
  assert.equal(u.place, null);
  assert.deepEqual([u.ahead, u.behind], [[], []]);
  const g = outing([], GALA, { complete: true, score: 20, medal: 3, falls: 0 });
  assert.equal(g.place, null);
  assert.equal(g.score, 20);
});

test("a ledger counts meetings across seasons and keeps the running streak", () => {
  let h: Outing[] = [];
  const rival = standings(0, null)[0].name;          // the strongest in season one's first field
  h = skate(h, 0, 2);                                 // behind her
  h = skate(h, 1, 1);                                 // ahead
  h = skate(h, 2, 1);                                 // ahead
  h = skate(h, S2, 1);                                // ahead, next season
  const l = ledger(h, rival);
  assert.deepEqual([l.met, l.wins, l.losses, l.streak], [4, 3, 1, 3]);
  assert.equal(l.last?.event, S2);
  assert.ok(ledgers(h).every(x => x.met > 0));
  assert.equal(ledger(h, "Teodora Wynn").met, 1, "she skates from season two only");
});

test("the archive is a season-by-season timeline", () => {
  let h: Outing[] = [];
  h = skate(h, 0, 1); h = skate(h, 0, 2, 2); h = skate(h, S2, 3, 1);
  const a = archive(h);
  assert.deepEqual(a.map(s => s.season), [1, 2]);
  assert.equal(a[0].outings.length, 2);
  assert.equal(a[0].medals[0], 3);
  assert.equal(a[0].falls, 2);
  assert.equal(a[1].finished, 1);
});

test("the briefing quotes your past: the last time here, falls skated through, a rivalry, a first meeting", () => {
  assert.deepEqual(remember([], 0), [], "nothing to quote before the first run");
  let h: Outing[] = [];
  h = skate(h, 0, 2, 2);
  const lines = remember(h, 0);
  assert.match(lines[0], /Last time here you finished second with [\d.]+\. You went down twice and finished anyway\./);
  h = skate(h, 1, 1); h = skate(h, 2, 1);
  // The rivalry quoted is the one in this field with the longest running streak.
  const field = standings(3, null).map(r => r.name);
  const longest = ledgers(h).filter(l => field.includes(l.name)).sort((a, b) => Math.abs(b.streak) - Math.abs(a.streak))[0];
  assert.ok(longest.streak >= 2);
  assert.ok(remember(h, 3).includes(`You have finished ahead of ${longest.name} ${longest.streak} times running.`), remember(h, 3).join(" | "));
  assert.ok(remember(h, S2).includes("You have never skated against Teodora Wynn."));
  assert.ok(remember(h, S2).length <= 3);
  const u = addOuting([], outing([], 4, { complete: false, score: 0, medal: 0, falls: 3 }));
  assert.match(remember(u, 4)[0], /music ran out/);
});

test("the result screen names a personal best, a comeback and a first time past a rival", () => {
  let h: Outing[] = [];
  const rival = standings(0, null)[0].name;
  h = skate(h, 0, 3, 2);                    // behind the top two, two falls
  h = skate(h, 0, 1, 0);                    // clean, first, a best
  const lines = afterRun(h);
  assert.ok(lines.some(l => l.startsWith("A personal best here:")), lines.join(" | "));
  assert.ok(lines.some(l => l.startsWith("Clean this time")), lines.join(" | "));
  assert.ok(lines.some(l => l === `Ahead of ${rival} for the first time.`) || lines.length === 3, lines.join(" | "));
  assert.deepEqual(afterRun([]), []);
});

/** A finished career run as CareerState.award reads it (test/custom-style.test.ts's shape, plus falls). */
const finished = (i: number, score: number, falls: number) => ({
  event: CAREER_EVENTS[i], done: true, complete: true, medal: falls === 0 ? 3 : 2, falls, hypeMean: 0, flowMean: 0, technicalScore: 0,
  bestSpinLevel: 0, bestStepLevel: 0, pcsScore: null, segmentScore: score, journal: { finish: () => ({}) },
}) as unknown as Choreography;

test("the career records every finished run, saves it, and the history changes no score, medal or XP", () => {
  const plain = new CareerState(), remembered = new CareerState();
  remembered.history = Array.from({ length: 40 }, (_, k) => outing([], k % 5, run(k % 5, 1 + (k % 4))));
  const a = plain.award(finished(0, 18, 1)), b = remembered.award(finished(0, 18, 1));
  assert.equal(a, b, "XP is the same with or without a past");
  assert.deepEqual(plain.medals, remembered.medals);
  assert.equal(plain.history.length, 1);
  assert.equal(plain.history[0].falls, 1);
  const back = CareerState.restore(plain.serialize());
  assert.deepEqual(back.history, plain.history);
  const saved = JSON.parse(plain.serialize());
  saved.history = [saved.history[0], { ...saved.history[0], place: 99 }, { event: 0 }, "x", { ...saved.history[0], ahead: ["Somebody Real"] }];
  assert.equal(CareerState.restore(JSON.stringify(saved)).history.length, 1, "untrustworthy outings are dropped one by one");
  delete saved.history;
  assert.deepEqual(CareerState.restore(JSON.stringify(saved)).history, [], "an old save starts with no history");
  let h: Outing[] = [];
  for (let k = 0; k < MAX_OUTINGS + 10; k++) h = addOuting(h, outing([], 0, run(0, 2)));
  assert.equal(h.length, MAX_OUTINGS);
});

test("lore: every character has a life each season they skate, and the coach has her story", () => {
  assert.ok(COACH_STORY.story.length > 100);
  for (const r of RIVALS) {
    for (let s = 1; s <= SEASONS.length; s++) {
      if (r.season <= s) assert.ok(LIVES[r.name][s], `${r.name}, season ${s}`);
      else assert.equal(LIVES[r.name][s], undefined, `${r.name} is not in season ${s} yet`);
    }
    assert.ok(RIVAL_SAYS[r.name]);
  }
  for (let s = 1; s <= SEASONS.length; s++) assert.equal(livesFor(s)[0].name, COACH_STORY.name);
  assert.ok(Object.keys(LIVES).every(n => n === COACH_STORY.name || RIVALS.some(r => r.name === n)));
});

test("lore: the sport's past belongs to real events, and the roll gains this career's winner", () => {
  const ids = CAREER_EVENTS.map(e => e.id as string);
  for (const id of Object.keys(EVENT_PAST)) assert.ok(ids.includes(id), id);
  const nationals = ids.indexOf("nationals");
  assert.equal(rollOfHonour("nationals", []).at(-1)!.name, "Teodora Wynn");
  let h: Outing[] = [];
  h = skate(h, nationals, 2);
  const second = rollOfHonour("nationals", h).at(-1)!;
  assert.equal(second.you, false);
  assert.equal(second.name, standings(nationals, scoreFor(nationals, 2))[0].name);
  h = skate(h, nationals, 1);
  const roll = rollOfHonour("nationals", h);
  assert.deepEqual([roll.at(-1)!.name, roll.at(-1)!.you], [YOU, true]);
  assert.equal(roll.filter(r => r.when.startsWith("Your season")).length, 1, "your best finish there, once");
});

test("lore: what a rival says follows your record with her", () => {
  const name = "Noor Ashdown";
  const says = RIVAL_SAYS[name];
  const l = (wins: number, losses: number) => ({ name, met: wins + losses, wins, losses, streak: 0, last: null });
  assert.equal(rivalSays(name, l(0, 0)), says.unmet);
  assert.equal(rivalSays(name, l(2, 1)), says.leading);
  assert.equal(rivalSays(name, l(1, 2)), says.trailing);
  assert.equal(rivalSays(name, l(1, 1)), says.even);
});

test("tone (bible § Anti-goals): no line in the story's history shames a fall or a loss", () => {
  const texts: string[] = [COACH_STORY.story, ...Object.values(EVENT_PAST).flatMap(p => p ? [p.history, ...p.champions.map(c => c.note ?? "")] : []),
    ...Object.values(LIVES).flatMap(by => Object.values(by).filter((t): t is string => typeof t === "string")),
    ...Object.values(RIVAL_SAYS).flatMap(s => Object.values(s))];
  let h: Outing[] = [];
  h = skate(h, 0, 5, 3); h = addOuting(h, outing(h, 1, { complete: false, score: 0, medal: 0, falls: 5 }));
  texts.push(...CAREER_EVENTS.flatMap((_, i) => remember(h, i)), ...afterRun(h));
  for (const t of texts) assert.doesNotMatch(t, /\b(fail(ed|ure)?|disappoint\w*|shame\w*|embarrass\w*|pathetic|useless)\b/i, t);
});

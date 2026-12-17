// The browser game's story screens (game/storyview.ts): the words game/main.ts draws.

import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";

import { eventStory, resultStory, storySoFar } from "../game/storyview.ts";
import { CareerState, CAREER_EVENTS } from "../game/career.ts";
import { CHAPTERS, outcome } from "../game/story.ts";
import { COACH_STORY, EVENT_PAST } from "../game/lore.ts";
import { addOuting, outing } from "../game/history.ts";
import { RIVALS, standings } from "../game/rivals.ts";

function withHistory(): CareerState {
  const c = new CareerState();
  const top = (i: number) => standings(i, null).map(r => r.score).sort((a, b) => b - a);
  let h = c.history;
  h = addOuting(h, outing(h, 0, { complete: true, score: (top(0)[0] + top(0)[1]) / 2, medal: 2, falls: 2 }));
  h = addOuting(h, outing(h, 1, { complete: true, score: top(1)[0] + 5, medal: 3, falls: 0 }));
  c.history = h;
  return c;
}

test("the story so far: the coach first, every season-one life, every rival with a record, then your record", () => {
  const fresh = storySoFar(new CareerState());
  assert.equal(fresh[0].lines[0], COACH_STORY.story);
  assert.equal(fresh[1].heading, "Season 1");
  assert.equal(fresh.find(b => b.heading === "Rivals")!.lines.length, RIVALS.filter(r => r.season === 1).length);
  assert.ok(fresh.find(b => b.heading === "Rivals")!.lines.every(l => l.includes("not met yet")));
  assert.equal(fresh.find(b => b.heading === "Your record"), undefined, "no record before the first run");
  const played = storySoFar(withHistory());
  assert.ok(played.find(b => b.heading === "Rivals")!.lines.some(l => /\(you [1-9]\d*, \w+ \d+\)/.test(l)));
  assert.deepEqual(played.find(b => b.heading === "Your record")!.lines, ["Season 1: 2 runs, 2 finished, 2 personal bests, 2 falls skated through."]);
});

test("an event's story: the chapter's briefing, then your past there, then the event's own past and roll", () => {
  const c = withHistory();
  const first = eventStory(c, 0);
  assert.equal(first[0], CHAPTERS[0].before);
  assert.match(first[1], /^Last time here you finished second/);
  assert.ok(first.includes(EVENT_PAST["first-ice"]!.history));
  const nationals = CAREER_EVENTS.findIndex(e => e.id === "nationals");
  const n = eventStory(c, nationals);
  assert.ok(n.some(l => l.startsWith("Champions: ") && l.includes("Teodora Wynn")));
  assert.ok(n.includes("You have never skated against Teodora Wynn."));
});

test("the result: the chapter's ending, then the run's meaning only when award() recorded it", () => {
  const c = withHistory();
  assert.equal(resultStory(c, 1, 3, true, false)[0], outcome(1, 3, true));
  assert.equal(resultStory(c, 1, 3, true, false).length, 1, "a run not recorded quotes no history");
  assert.ok(resultStory(c, 1, 3, true, true).length > 1);
});

test("the browser game draws them: career board, event cards, result card", () => {
  const main = readFileSync(new URL("../game/main.ts", import.meta.url), "utf8");
  const html = readFileSync(new URL("../game/index.html", import.meta.url), "utf8");
  assert.match(main, /el\("career-story"\)\.replaceChildren\(\.\.\.storySoFar\(career\)/);
  assert.match(main, /eventStory\(career, i\)/);
  assert.match(main, /resultStory\(career, careerEvent, c\.medal, c\.complete, career\.history\.at\(-1\) !== lastOuting\)/);
  for (const id of ["career-story", "result-story"]) assert.ok(html.includes(`id="${id}"`), id);
});

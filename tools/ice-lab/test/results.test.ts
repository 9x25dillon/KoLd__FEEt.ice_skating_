import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resultsCard, type ResultSource } from "../game/results.ts";

const pcs = { composition: 7.25, presentation: 6.5, skatingSkills: 7, total: 20.75, panels: { composition: [], presentation: [], skatingSkills: [] } };
const program = (over: Partial<Record<keyof ResultSource, unknown>> = {}): ResultSource => ({
  complete: true, segmentScore: 41.3, medal: 2, technicalScore: 21.55, pcsScore: pcs, deductions: 1, falls: 1,
  event: { title: "Harbour Open" }, sheet: { lines: ["2T", "2S*"] }, ...over,
} as ResultSource);

test("a complete program: official result, medal, the breakdown and the judges' marks", () => {
  const card = resultsCard(program(), 150, 41.3, true, { title: "Lakeside Classic" }, false);
  assert.equal(card.eyebrow, "OFFICIAL RESULT");
  assert.equal(card.title, "Harbour Open · program complete");
  assert.equal(card.score, "41.30");
  assert.equal(card.medal, "Silver medal");
  assert.equal(card.best, "NEW PERSONAL BEST");
  assert.deepEqual(card.breakdown, ["TES · 21.55", "PCS · 20.75", "Deductions · −1.00 · 1 fall", "Season XP · +150"]);
  assert.deepEqual(card.judges, ["Composition · 7.25", "Presentation · 6.50", "Skating skills · 7.00", "Jump protocol · 2T, 2S*"]);
  assert.match(card.next, /^Next up · Lakeside Classic is unlocked\./);
  assert.equal(card.nextAction, "Skate Lakeside Classic →");
});

test("the personal best line: kept best, or none yet", () => {
  assert.equal(resultsCard(program(), 0, 44.1, false, null, false).best, "Personal best · 44.10");
  assert.equal(resultsCard(program({ complete: false, medal: 0 }), 0, null, false, null, false).best, "No official result yet");
});

test("a rehearsal that ran out: review, no medal, no next-event button even when the next is open", () => {
  const card = resultsCard(program({ complete: false, medal: 0, falls: 0, deductions: 0 }), 0, null, false, { title: "Lakeside Classic" }, false);
  assert.equal(card.eyebrow, "PROGRAM REVIEW");
  assert.equal(card.title, "Harbour Open · rehearsal ended");
  assert.equal(card.medal, "No medal");
  assert.equal(card.breakdown[2], "Deductions · −0.00 · 0 falls");
  assert.equal(card.nextAction, null);
});

test("no PCS, no sheet, the next event locked, the last event", () => {
  const bare = resultsCard(program({ pcsScore: null, sheet: undefined, falls: 3 }), 0, null, false, null, false);
  assert.equal(bare.breakdown[1], "PCS · not available");
  assert.equal(bare.breakdown[2], "Deductions · −1.00 · 3 falls");
  assert.deepEqual(bare.judges, ["Judges' component marks unavailable"]);
  assert.match(bare.next, /^Next event locked/);
  assert.equal(bare.nextAction, null);
  assert.match(resultsCard(program(), 0, 41.3, false, null, true).next, /^Season complete/);
  assert.deepEqual(resultsCard(program({ sheet: { lines: [] } }), 0, null, false, null, false).judges.at(-1), "Jump protocol · no jumps called");
});

test("the game draws the card after a career program and hides it for the next run", () => {
  const html = readFileSync(new URL("../game/index.html", import.meta.url), "utf8");
  const main = readFileSync(new URL("../game/main.ts", import.meta.url), "utf8");
  for (const id of ["results", "results-eyebrow", "results-title", "results-medal", "results-score", "results-best", "results-breakdown", "results-judges-list", "results-next", "results-next-action", "results-career"]) {
    assert.ok(html.includes(`id="${id}"`), id);
  }
  assert.match(html, /<section id="results" hidden/);
  assert.match(main, /function start\(\) \{\n  el\("results"\)\.hidden = true;/);
  assert.match(main, /renderResults\(c, xp, career\.best\[careerEvent\] !== previousBest\)/);
  // The next-event button starts a program exactly as the career board's button does.
  assert.equal(main.match(/skateEvent\(/g)?.length, 3, "defined once, called from the board and from the card");
});

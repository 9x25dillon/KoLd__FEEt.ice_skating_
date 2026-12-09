// D4's tier router — app/router.ts.
//
// The router turns The Patch's tracing score into a recommended tier. What it
// must never do matters more than what it does: route anyone to Show or
// Patch, read a fumble as a verdict, or explain itself in words its own
// numbers do not support. Each test below holds one of those.

import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  parseRouter, bandFor, explain, recommend, loadHistory, pushHistory, HISTORY_KEY, HISTORY_KEEP,
  evaluateReoffer, routerAccuracy,
} from "../app/router.ts";
import type { Attempt, Recommendation, ProgramOutcome } from "../app/router.ts";
import { figureLines, routerLines } from "../app/figure8.ts";
import type { FigureResult } from "../app/figure8.ts";

const DATA = readFileSync(new URL("../../../data/assist-tiers.json", import.meta.url), "utf8");
const cfg = parseRouter(DATA);

/** The real data with one edit to its router block. */
function edited(change: (router: Record<string, unknown>) => void): string {
  const doc = JSON.parse(DATA) as { router: Record<string, unknown> };
  change(doc.router);
  return JSON.stringify(doc);
}

const fig = (rms: number, edgeShare = 0.9, drift = rms): Attempt => ({ rms, edgeShare, drift });

class Store {
  m = new Map<string, string>();
  getItem(k: string): string | null { return this.m.get(k) ?? null; }
  setItem(k: string, v: string): void { this.m.set(k, v); }
}

test("the data is D4's table: under 0.35 m Senior, to 0.90 m Novice, past it Club; Novice by default", () => {
  assert.deepEqual(cfg.bands, [
    { maxRms: 0.35, tier: "senior" }, { maxRms: 0.9, tier: "novice" }, { maxRms: Infinity, tier: "club" },
  ]);
  assert.equal(cfg.fallback, "novice");
  assert.equal(cfg.window, 5);
  assert.equal(cfg.best, 3);
  // The machine-readable sample must still say what the prose beside it says.
  const prose = String((JSON.parse(DATA) as { router: { sample: string } }).router.sample);
  assert.match(prose, new RegExp(`best ${cfg.best} of the final ${cfg.window}`));
});

test("bands are read as D4 words them: 'under' is exclusive", () => {
  assert.equal(bandFor(cfg, 0), "senior");
  assert.equal(bandFor(cfg, 0.349), "senior");
  assert.equal(bandFor(cfg, 0.35), "novice");
  assert.equal(bandFor(cfg, 0.899), "novice");
  assert.equal(bandFor(cfg, 0.9), "club");
  assert.equal(bandFor(cfg, 40), "club");
});

test("guardrail 1: data that routes to Show or Patch is refused, not obeyed", () => {
  for (const tier of ["show", "patch"]) {
    assert.throws(() => parseRouter(edited((r) => {
      (r.bands as { recommend: string }[])[2].recommend = tier;
    })), /never auto-routed/, tier);
  }
});

test("data that cannot be read in order is refused", () => {
  assert.throws(() => parseRouter(edited((r) => {
    const b = r.bands as { max_rms_m: number | null }[]; b[0].max_rms_m = 1.2;
  })), /ascend/);
  assert.throws(() => parseRouter(edited((r) => {
    (r.bands as { max_rms_m: number | null }[])[1].max_rms_m = null;
  })), /open-ended/);
  assert.throws(() => parseRouter(edited((r) => { r.fallback_tier = "olympic"; })), /fallback/);
  assert.throws(() => parseRouter(edited((r) => { r.sample_best = 6; })), /sample_best/);
  assert.throws(() => parseRouter(edited((r) => { delete r.sample_window; })), /sample_best/);
  assert.throws(() => parseRouter(edited((r) => { r.enabled = false; })), /disabled/);
});

test("fewer than five figures is the fallback, and it says how many are left", () => {
  const none = recommend(cfg, []);
  assert.equal(none.tier, "novice");
  assert.equal(none.fallback, true);
  assert.equal(none.toGo, 5);
  assert.equal(none.rms, null);
  // Four brilliant figures are still not a reading.
  const four = recommend(cfg, [fig(0.1), fig(0.1), fig(0.1), fig(0.1)]);
  assert.equal(four.tier, "novice");
  assert.equal(four.fallback, true);
  assert.equal(four.explanation, "1 more figure for a reading");
});

test("the first fumble is not a verdict: the best three of the last five are read", () => {
  // Two bad starts, then three clean figures: Senior, not the average.
  const learning = recommend(cfg, [fig(1.6), fig(1.2), fig(0.3), fig(0.25), fig(0.2)]);
  assert.equal(learning.tier, "senior");
  assert.ok(Math.abs(learning.rms! - 0.25) < 1e-12, `${learning.rms}`);
  // A brilliant figure six attempts ago has left the window.
  const old = recommend(cfg, [fig(0.05), fig(1.0), fig(1.0), fig(1.1), fig(1.2), fig(1.3)]);
  assert.equal(old.tier, "club");
});

test("a bad solution is read as one: five wild figures route to Club, not the fallback", () => {
  const r = recommend(cfg, [fig(1.4), fig(1.3), fig(1.5), fig(1.2), fig(1.45)]);
  assert.equal(r.tier, "club");
  assert.equal(r.fallback, false);
});

test("junk in the history is skipped, never averaged", () => {
  const r = recommend(cfg, [fig(Number.NaN), fig(0.5), fig(0.6), fig(0.5), fig(0.6), fig(0.55)]);
  assert.equal(r.fallback, false);
  assert.equal(r.tier, "novice");
  assert.ok(Number.isFinite(r.rms!));
});

test("guardrail 3: the explanation is the player's own line, and the numbers back every word", () => {
  // D4's own example: clean edges, lobes wide.
  assert.equal(explain(0.62, 0.95, 0.6), "edges held clean but lobes drifted wide +0.60 m");
  assert.equal(explain(0.5, 0.95, -0.45), "edges held clean but lobes came in tight −0.45 m");
  // Scatter with no steady drift is a wandering line, not a drift either way.
  assert.equal(explain(0.4, 0.6, 0.02), "edges mostly held, line wandered ±0.40 m");
  assert.equal(explain(0.1, 0.9, 0.05), "edges held clean, lobes stayed on the line");
  assert.equal(explain(0.9, 0.3, 0.85), "edges kept slipping, lobes drifted wide +0.85 m");
  // Good line, poor edges: the contrast still reads.
  assert.equal(explain(0.1, 0.3, 0), "edges kept slipping but lobes stayed on the line");
});

test("the history survives a reload, keeps only the last twenty, and junk is no history", () => {
  const store = new Store();
  let h = loadHistory(store);
  assert.deepEqual(h, []);
  for (let i = 0; i < HISTORY_KEEP + 7; i++) h = pushHistory(store, h, fig(i / 10));
  assert.equal(h.length, HISTORY_KEEP);
  assert.deepEqual(loadHistory(store), h);
  assert.equal(h[h.length - 1].rms, (HISTORY_KEEP + 6) / 10);
  store.setItem(HISTORY_KEY, "{not json");
  assert.deepEqual(loadHistory(store), []);
  store.setItem(HISTORY_KEY, JSON.stringify([{ rms: "x" }, fig(0.3)]));
  assert.deepEqual(loadHistory(store), [fig(0.3)]);
  assert.deepEqual(loadHistory(undefined), []);
});

const done = (over: Partial<FigureResult> = {}): FigureResult => ({
  state: "done", seconds: 20, rms: 0.3, edgeShare: 0.9, drift: 0.3, progress: 2,
  accuracy: 80, edge: 90, pace: 94, score: 85, ...over,
});

test("guardrail 2: a suggestion between runs, never a verdict mid-figure", () => {
  const rec = recommend(cfg, [fig(0.6), fig(0.7), fig(0.5), fig(0.6), fig(0.65)]);
  const after = figureLines(done(), null, false, rec).map(([t]) => t);
  assert.ok(after.some((t) => t === "START AT NOVICE · yours to change"), after.join("\n"));
  const during = figureLines(done({ state: "running", progress: 0.5 }), null, false, rec).map(([t]) => t);
  assert.ok(!during.some((t) => t.includes("START AT")), during.join("\n"));
  // No router data: the panel is what it always was.
  assert.deepEqual(figureLines(done(), null, false, null), figureLines(done(), null, false));
});

test("every router line fits the 360 px panel, at the extremes the numbers can take", () => {
  const recs: Recommendation[] = [
    recommend(cfg, []),
    recommend(cfg, [fig(9.99, 0, -9.99), fig(9.99, 0, -9.99), fig(9.99, 0, -9.99), fig(9.99, 0, -9.99), fig(9.99, 0, -9.99)]),
    recommend(cfg, [fig(9.99, 1, 0.01), fig(9.99, 1, 0.01), fig(9.99, 1, 0.01), fig(9.99, 1, 0.01), fig(9.99, 1, 0.01)]),
    recommend(cfg, [fig(0, 1, 0), fig(0, 1, 0), fig(0, 1, 0), fig(0, 1, 0), fig(0, 1, 0)]),
  ];
  // course.ts drawPanel: 360 px wide, text from x+10, 12 px Plex Mono at 0.6 em a glyph.
  const fits = Math.floor((360 - 10 - 4) / (12 * 0.6));
  for (const rec of recs) {
    for (const [text] of routerLines(rec)) assert.ok(text.length <= fits, `${text.length} > ${fits}: ${text}`);
  }
});

const prog = (falls: number, meanGoe: number | null = 2.0, complete = true): ProgramOutcome => ({
  complete, falls, meanGoe,
});

test("reoffer and beta_metric parse from data/assist-tiers.json and refuse broken thresholds", () => {
  assert.deepEqual(cfg.ladder, ["club", "novice", "senior"]);
  assert.deepEqual(cfg.reoffer, {
    enabled: true,
    maxPerCareer: 1,
    fallsInFirstProgram: 6,
    consecutiveCleanPrograms: 3,
    meanGoeAbove: 1.5,
  });
  assert.equal(cfg.accuracyTarget, 0.75);

  assert.throws(() => parseRouter(edited((r) => { delete r.reoffer; })), /reoffer/);
  assert.throws(() => parseRouter(edited((r) => { (r.reoffer as { max_per_career: number }).max_per_career = -1; })), /max_per_career/);
  assert.throws(() => parseRouter(edited((r) => {
    ((r.reoffer as { step_down_trigger: { falls_in_first_program: number } }).step_down_trigger).falls_in_first_program = 0;
  })), /falls_in_first_program/);
  assert.throws(() => parseRouter(edited((r) => {
    ((r.reoffer as { step_up_trigger: { consecutive_clean_programs: number } }).step_up_trigger).consecutive_clean_programs = 0;
  })), /consecutive_clean_programs/);
  const badTarget = JSON.parse(DATA) as { beta_metric: { target: number } };
  badTarget.beta_metric.target = 0;
  assert.throws(() => parseRouter(JSON.stringify(badTarget)), /beta_metric\.target/);
});

test("guardrail 4 step-down: six falls in the first program offers one step down, never into Show", () => {
  const downFromSenior = evaluateReoffer(cfg, "senior", [prog(6, -1.0)], 0);
  assert.equal(downFromSenior?.direction, "down");
  assert.equal(downFromSenior?.toTier, "novice");
  assert.match(downFromSenior!.reason, /6 falls/);

  const downFromNovice = evaluateReoffer(cfg, "novice", [prog(7, -2.0, false)], 0);
  assert.equal(downFromNovice?.direction, "down");
  assert.equal(downFromNovice?.toTier, "club");

  // Five falls is below the bar.
  assert.equal(evaluateReoffer(cfg, "senior", [prog(5, 0)], 0), null);
  // Second program with six falls is not the first program.
  assert.equal(evaluateReoffer(cfg, "senior", [prog(1, 0), prog(6, -1)], 0), null);
  // Guardrail 1: Club never auto-steps down to Show.
  assert.equal(evaluateReoffer(cfg, "club", [prog(8, -2)], 0), null);
});

test("guardrail 4 step-up: three consecutive clean programs above +1.5 GOE offers one step up, never into Patch", () => {
  const upFromClub = evaluateReoffer(cfg, "club", [prog(0, 1.6), prog(0, 1.7), prog(0, 1.8)], 0);
  assert.equal(upFromClub?.direction, "up");
  assert.equal(upFromClub?.toTier, "novice");
  assert.match(upFromClub!.reason, /3 clean programs/);

  const upFromNovice = evaluateReoffer(cfg, "novice", [prog(2, 0), prog(0, 1.5), prog(0, 1.8), prog(0, 2.1)], 0);
  assert.equal(upFromNovice?.direction, "up");
  assert.equal(upFromNovice?.toTier, "senior");

  // Exactly 1.5 is not strictly above 1.5.
  assert.equal(evaluateReoffer(cfg, "club", [prog(0, 1.5), prog(0, 1.5), prog(0, 1.5)], 0), null);
  // A fall or unfinished program breaks the clean streak.
  assert.equal(evaluateReoffer(cfg, "club", [prog(0, 2.0), prog(1, 2.0), prog(0, 2.0)], 0), null);
  assert.equal(evaluateReoffer(cfg, "club", [prog(0, 2.0), prog(0, 2.0), prog(0, 2.0, false)], 0), null);
  // Unjudged programs (null GOE) do not fabricate a step-up.
  assert.equal(evaluateReoffer(cfg, "club", [prog(0, 2.0), prog(0, null), prog(0, 2.0)], 0), null);
  // Guardrail 1: Senior never auto-steps up to Patch.
  assert.equal(evaluateReoffer(cfg, "senior", [prog(0, 3.0), prog(0, 3.0), prog(0, 3.0)], 0), null);
});

test("guardrail 4 anti-nag and manual-tier respect: once per career, and Show/Patch players stay untouched", () => {
  assert.equal(evaluateReoffer(cfg, "senior", [prog(6, -1)], 1), null);
  assert.equal(evaluateReoffer(cfg, "club", [prog(0, 2.5), prog(0, 2.5), prog(0, 2.5)], 1), null);
  assert.equal(evaluateReoffer(cfg, "show", [prog(0, 3.0), prog(0, 3.0), prog(0, 3.0)], 0), null);
  assert.equal(evaluateReoffer(cfg, "patch", [prog(9, -3.0)], 0), null);
});

test("Wave 1 beta metric: routerAccuracy measures 1 minus first-hour override rate against 0.75 target", () => {
  const empty = routerAccuracy([], cfg.accuracyTarget);
  assert.equal(empty.accuracy, null);
  assert.equal(empty.meetsTarget, null);

  const pass = routerAccuracy([
    { recommended: "novice", chosen: "novice", withinFirstHour: true },
    { recommended: "novice", chosen: "novice", withinFirstHour: true },
    { recommended: "senior", chosen: "senior", withinFirstHour: true },
    { recommended: "club", chosen: "novice", withinFirstHour: true }, // 1 override of 4 -> 0.75
  ], cfg.accuracyTarget);
  assert.equal(pass.overrides, 1);
  assert.equal(pass.accuracy, 0.75);
  assert.equal(pass.meetsTarget, true);

  // An override after the first hour does not count against first-hour accuracy.
  const laterChange = routerAccuracy([
    { recommended: "novice", chosen: "senior", withinFirstHour: false },
    { recommended: "novice", chosen: "club", withinFirstHour: true },
  ], cfg.accuracyTarget);
  assert.equal(laterChange.overrides, 1);
  assert.equal(laterChange.accuracy, 0.5);
  assert.equal(laterChange.meetsTarget, false);
});

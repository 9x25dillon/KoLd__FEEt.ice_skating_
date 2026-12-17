// The month-four kill gate, read off session cards — app/gate.ts, app/gate-cli.ts.
//
// pre-production-plan.md §8's thresholds were signed before any data existed.
// These hold that the reader applies them as written, and above all that a
// criterion with no data is never read as a pass.

import { strict as assert } from "node:assert";
import { test } from "node:test";

import { clean } from "../app/card.ts";
import type { CleanCard } from "../app/card.ts";
import { evaluateGate, median, GATE } from "../app/gate.ts";
import { parseAttribution, readCards } from "../app/gate-cli.ts";

const at = new Date("2026-12-09T00:00:00Z");

interface Spec {
  tester: string; session: 1 | 2; block: "free" | "figure8";
  scheme?: string; segment?: string; free?: number; retry?: number; rms?: number[];
}
function card(s: Spec): CleanCard {
  const c = clean({
    schema: "edgework-session/3", scheme: s.scheme ?? "A", preset: "responsive",
    tester: s.tester, session: s.session, block: s.block, segment: s.segment ?? "sim",
    figures: (s.rms ?? []).map((rms, i) => ({ second: 30 + i * 40, rms, edgeShare: 0.7, drift: 0.1, seconds: 30 })),
    metrics: { ticks: 1000, freePlaySeconds: s.free ?? 0, medianTimeToRetrySeconds: s.retry ?? -1 },
  }, at);
  assert.ok(c, "fixture cleans");
  return c;
}

/** Ten figures from `from` to `to` metres, evenly. */
const ten = (from: number, to: number): number[] => Array.from({ length: 10 }, (_, i) => from + (to - from) * i / 9);

/** One tester's whole protocol: Figure Eight ×10 in each session, free play in each. */
function tester(id: string, o: { s2Free: number; retry: number; first: number; twentieth: number; segment?: string; scheme?: string }): CleanCard[] {
  const mid = (o.first + o.twentieth) / 2;
  const base = { tester: id, segment: o.segment, scheme: o.scheme };
  return [
    card({ ...base, session: 1, block: "figure8", rms: ten(o.first, mid), retry: o.retry }),
    card({ ...base, session: 1, block: "free", free: 300, retry: o.retry }),
    card({ ...base, session: 2, block: "figure8", rms: ten(mid, o.twentieth), retry: o.retry }),
    card({ ...base, session: 2, block: "free", free: o.s2Free, retry: o.retry }),
  ];
}

const good = (id: string, extra: Partial<Parameters<typeof tester>[1]> = {}) =>
  tester(id, { s2Free: 600, retry: 2, first: 1.2, twentieth: 0.6, ...extra });

test("median is the middle value, or the mean of the middle two", () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.ok(Number.isNaN(median([])));
});

test("all three met, attribution supplied: GREEN", () => {
  const r = evaluateGate([...good("T01"), ...good("T02"), ...good("T03")], { A: { me: 15, asked: 20 } });
  const a = r.schemes[0];
  assert.equal(a.scheme, "A");
  assert.equal(a.testers, 3);
  assert.deepEqual(a.criteria.map((c) => c.met), [true, true, true]);
  assert.equal(a.verdict, "GREEN");
  assert.match(a.criteria[1].reading, /1\.200 m → 0\.600 m, 50% better/);
});

test("the attribution half missing makes criterion 3 unmeasured, and the verdict INCOMPLETE — never a pass", () => {
  const a = evaluateGate([...good("T01"), ...good("T02")]).schemes[0];
  assert.equal(a.criteria[2].met, null);
  assert.match(a.criteria[2].reading, /attribution not supplied/);
  assert.equal(a.verdict, "INCOMPLETE");
});

test("a failed half fails criterion 3 even when the other half is unmeasured", () => {
  const slow = evaluateGate([...good("T01", { retry: 4 }), ...good("T02", { retry: 5 })]).schemes[0];
  assert.equal(slow.criteria[2].met, false, "median time-to-retry 4.5 s");
  const blamed = evaluateGate([...good("T01")], { A: { me: 13, asked: 20 } }).schemes[0];
  assert.equal(blamed.criteria[2].met, false, "65% is under 70%");
});

test("two of three: AMBER; one: RED", () => {
  const att = { A: { me: 16, asked: 20 } };
  const amber = evaluateGate([...good("T01", { s2Free: 300 }), ...good("T02", { s2Free: 400 })], att).schemes[0];
  assert.deepEqual(amber.criteria.map((c) => c.met), [false, true, true]);
  assert.equal(amber.verdict, "AMBER");
  const red = evaluateGate([...good("T01", { s2Free: 300, twentieth: 1.0 })], att).schemes[0];
  assert.deepEqual(red.criteria.map((c) => c.met), [false, false, true]);
  assert.equal(red.verdict, "RED");
});

test("criterion 1 thresholds sit exactly where §8 put them", () => {
  const att = { A: { me: 20, asked: 20 } };
  const at8 = evaluateGate(good("T01", { s2Free: GATE.freePlayMedianSeconds }), att).schemes[0];
  assert.equal(at8.criteria[0].met, true, "≥ 8 minutes: exactly eight passes");
  const under = evaluateGate(good("T01", { s2Free: GATE.freePlayMedianSeconds - 1 }), att).schemes[0];
  assert.equal(under.criteria[0].met, false);
});

test("criterion 2 compares the medians at attempt 1 and attempt 20, across both sessions", () => {
  // 35% exactly passes; a hair under does not.
  const att = { A: { me: 20, asked: 20 } };
  const exact = evaluateGate(good("T01", { first: 1.0, twentieth: 0.65 }), att).schemes[0];
  assert.equal(exact.criteria[1].met, true);
  const under = evaluateGate(good("T01", { first: 1.0, twentieth: 0.66 }), att).schemes[0];
  assert.equal(under.criteria[1].met, false);
});

test("a tester short of attempt 20 is named and left out of criterion 2, not padded", () => {
  const short = [
    card({ tester: "T09", session: 1, block: "figure8", rms: ten(1, 0.5) }),
    card({ tester: "T09", session: 2, block: "free", free: 600, retry: 2 }),
  ];
  const a = evaluateGate([...good("T01"), ...short]).schemes[0];
  assert.deepEqual(a.shortOfAttempts, ["T09"]);
  assert.equal(a.criteria[1].n, 1);
  const alone = evaluateGate(short).schemes[0];
  assert.equal(alone.criteria[1].met, null, "nobody reached attempt 20: unmeasured");
});

test("attempts are ordered by session, then card, then second — not by file order alone", () => {
  // Session 2's card arrives first in the file; attempt 1 must still be session 1's first.
  const [s1fig, s1free, s2fig, s2free] = good("T01", { first: 2.0, twentieth: 0.5 });
  const a = evaluateGate([s2fig, s2free, s1fig, s1free], { A: { me: 20, asked: 20 } }).schemes[0];
  assert.match(a.criteria[1].reading, /2\.000 m → 0\.500 m/);
});

test("session-2 free play sums a tester's free-play cards and stops at the 20 available", () => {
  const split = [
    ...good("T01").filter((c) => !(c.session === 2 && c.block === "free")),
    card({ tester: "T01", session: 2, block: "free", free: 200, retry: 2 }),
    card({ tester: "T01", session: 2, block: "free", free: 300, retry: 2 }),
  ];
  assert.match(evaluateGate(split).schemes[0].criteria[0].reading, /median 8\.3 min/);
  const over = evaluateGate(good("T01", { s2Free: 5000 })).schemes[0];
  assert.match(over.criteria[0].reading, /median 20\.0 min of 20\.0 min/);
});

test("a card that saw no fall (-1) gives no time-to-retry sample", () => {
  const cards = good("T01", { retry: -1 });
  const a = evaluateGate(cards, { A: { me: 20, asked: 20 } }).schemes[0];
  assert.equal(a.criteria[2].met, null);
  assert.match(a.criteria[2].reading, /no falls to time/);
});

test("schemes are reported separately; cards that cannot be placed are counted, not guessed", () => {
  const old = clean({ schema: "edgework-session/2", scheme: "A", metrics: { ticks: 10, freePlaySeconds: 900 } }, at)!;
  const r = evaluateGate([...good("T01"), ...good("T02", { scheme: "B" }), old]);
  assert.deepEqual(r.schemes.map((s) => s.scheme), ["A", "B"]);
  assert.equal(r.skipped, 1);
});

test("signal 7: a segment whose median free play is under four minutes is flagged", () => {
  const r = evaluateGate([...good("T01", { segment: "sim" }), ...good("T02", { segment: "general", s2Free: 200 })]).schemes[0];
  assert.deepEqual(r.segments.map((g) => [g.segment, g.belowFloor]), [["sim", false], ["general", true]]);
});

test("the CLI reads JSONL as the collector wrote it and refuses what it cannot clean", () => {
  const lines = [...good("T01"), ...good("T02")].map((c) => JSON.stringify(c));
  const { cards, refused } = readCards([...lines, "not json", "{\"schema\":\"edgework-session/9\"}", ""].join("\n"));
  assert.equal(cards.length, 8);
  assert.equal(refused, 2);
  assert.equal(cards[0].at, at.toISOString(), "the collector's receipt time is kept");
  assert.deepEqual(parseAttribution(["A=14/20", "b=9/18"]), { A: { me: 14, asked: 20 }, B: { me: 9, asked: 18 } });
  assert.throws(() => parseAttribution(["A=21/20"]), /me\/asked/);
  assert.throws(() => parseAttribution(["A=14"]), /me\/asked/);
});

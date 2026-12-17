// app/gate.ts — a folder of session cards, read against the month-four kill gate.
//
// pre-production-plan.md §8. The thresholds below are that document's, copied
// with the line they come from, because §8's whole point is that they were
// signed before any data existed: "Writing thresholds after seeing results is
// how kill gates become theatre." Nothing here is tuned; a change to a number
// in this file is a change to the gate, and belongs in the plan first.
//
// What it reads: cards as app/card.ts cleans them, schema /3 (app/playtest.ts
// names the fields). Older cards carry no tester, session or block, so they
// cannot be placed in the protocol and are counted as skipped, not guessed at.
//
// What it cannot read, and says so rather than passing it:
//   - criterion 3's attribution half ("was that you or the game?") is an exit
//     question on paper. The facilitator supplies the count; without it,
//     criterion 3 is unmeasured.
//   - signals 4 and 5 (unprompted experimentation, unprompted build requests)
//     are coded from video and verbatims. Not here.
//   - signal 6 (ceiling not reached) needs a definition of "still improving"
//     the plan does not give. Not invented here.
//
// The decision rule is §8's: GREEN all three met, AMBER two, RED one or none.
// A criterion with no data makes the verdict INCOMPLETE — never a pass. The
// "all three met on a fallback scheme but not on A" branch of AMBER compares
// schemes, so it is read off the per-scheme reports by a person.
//
// A pure module: no file system. app/gate-cli.ts reads the JSONL.

import type { CleanCard } from "./card.ts";
import { SEGMENTS } from "./playtest.ts";

/** §8, signed in week 12. Each with its source line. */
export const GATE = {
  /** #1 "Median ≥ 8 minutes of the 20 available" — voluntary free play, session 2. */
  freePlayMedianSeconds: 8 * 60,
  freePlayAvailableSeconds: 20 * 60,
  /** #2 "Median figure-eight deviation improves ≥ 35% from attempt 1 to attempt 20 (across both sessions)". */
  skillImprovement: 0.35,
  skillAttempt: 20,
  /** #3 "≥ 70% answer 'me' to the attribution question, and median time-to-retry < 3 s". */
  attributionShare: 0.70,
  retryMedianSeconds: 3,
  /** Signal 7 "No segment's median free-play under 4 minutes". */
  segmentFreePlayFloorSeconds: 4 * 60,
} as const;

export type Verdict = "GREEN" | "AMBER" | "RED" | "INCOMPLETE";

export interface Criterion {
  id: 1 | 2 | 3;
  name: string;
  /** Null when there was nothing to measure it on. */
  met: boolean | null;
  /** Testers it was measured on. */
  n: number;
  /** The measured value(s), in words, with the threshold. */
  reading: string;
}

export interface SegmentReading { segment: string; n: number; medianFreePlaySeconds: number; belowFloor: boolean }

export interface SchemeReport {
  scheme: string;
  /** Distinct tester codes with at least one placed card. */
  testers: number;
  criteria: Criterion[];
  verdict: Verdict;
  /** Signal 7, by segment; segments with no session-2 free play are left out. */
  segments: SegmentReading[];
  /** Testers short of attempt 20, by code: not counted in criterion 2. */
  shortOfAttempts: string[];
}

export interface GateReport {
  schemes: SchemeReport[];
  /** Cards that could not be placed in the protocol (no tester, session or block). */
  skipped: number;
}

/** "me" answers and answers given, per scheme, from the facilitator's exit sheets. */
export type Attribution = Record<string, { me: number; asked: number }>;

export function median(xs: readonly number[]): number {
  if (xs.length === 0) return NaN;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const metric = (c: CleanCard, k: string): number | null => {
  const v = c.metrics[k];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
};

interface Placed { card: CleanCard; tester: string; session: 1 | 2; block: string; order: number }

function place(cards: readonly CleanCard[]): { placed: Placed[]; skipped: number } {
  const placed: Placed[] = [];
  let skipped = 0;
  cards.forEach((card, order) => {
    if (card.tester && card.session && card.block) {
      placed.push({ card, tester: card.tester, session: card.session, block: card.block, order });
    } else skipped++;
  });
  return { placed, skipped };
}

/** One tester's session-2 free play, summed over their free-play cards and capped at what was available. */
function freePlay(cards: readonly Placed[]): number | null {
  const free = cards.filter((p) => p.session === 2 && p.block === "free");
  if (free.length === 0) return null;
  const total = free.reduce((sum, p) => sum + (metric(p.card, "freePlaySeconds") ?? 0), 0);
  return Math.min(total, GATE.freePlayAvailableSeconds);
}

/**
 * One tester's Figure Eights across both sessions, in the order skated:
 * session, then the order the collector received the cards, then the second
 * within the session.
 */
function attempts(cards: readonly Placed[]): number[] {
  return [...cards]
    .sort((a, b) => a.session - b.session || a.order - b.order)
    .flatMap((p) => [...(p.card.figures ?? [])].sort((a, b) => (a.second ?? 0) - (b.second ?? 0)).map((f) => f.rms));
}

const minutes = (s: number): string => `${(s / 60).toFixed(1)} min`;

function verdictOf(criteria: readonly Criterion[]): Verdict {
  if (criteria.some((c) => c.met === null)) return "INCOMPLETE";
  const met = criteria.filter((c) => c.met).length;
  return met === 3 ? "GREEN" : met === 2 ? "AMBER" : "RED";
}

function reportScheme(scheme: string, cards: readonly Placed[], attribution: Attribution): SchemeReport {
  const byTester = new Map<string, Placed[]>();
  for (const p of cards) byTester.set(p.tester, [...(byTester.get(p.tester) ?? []), p]);

  // #1 — median session-2 free play, over testers who had a session-2 free-play block.
  const plays = [...byTester.values()].map(freePlay).filter((v): v is number => v !== null);
  const playMedian = median(plays);
  const c1: Criterion = {
    id: 1, name: "Voluntary free play, session 2", n: plays.length,
    met: plays.length ? playMedian >= GATE.freePlayMedianSeconds : null,
    reading: plays.length
      ? `median ${minutes(playMedian)} of ${minutes(GATE.freePlayAvailableSeconds)} (needs ≥ ${minutes(GATE.freePlayMedianSeconds)})`
      : "no session-2 free-play cards",
  };

  // #2 — the median deviation at attempt 1 against the median at attempt 20,
  // over testers who reached attempt 20. "Median figure-eight deviation
  // improves" is read literally: the median of the deviations, not of each
  // tester's improvement.
  const shortOfAttempts: string[] = [];
  const first: number[] = [], twentieth: number[] = [];
  for (const [tester, own] of byTester) {
    const a = attempts(own);
    if (a.length >= GATE.skillAttempt) { first.push(a[0]); twentieth.push(a[GATE.skillAttempt - 1]); }
    else if (a.length > 0) shortOfAttempts.push(tester);
  }
  const m1 = median(first), m20 = median(twentieth);
  const improvement = first.length && m1 > 0 ? 1 - m20 / m1 : NaN;
  const c2: Criterion = {
    id: 2, name: "Skill improves", n: first.length,
    met: Number.isFinite(improvement) ? improvement >= GATE.skillImprovement : null,
    reading: Number.isFinite(improvement)
      ? `median deviation ${m1.toFixed(3)} m → ${m20.toFixed(3)} m, ${(improvement * 100).toFixed(0)}% better (needs ≥ ${GATE.skillImprovement * 100}%)`
      : `no tester reached attempt ${GATE.skillAttempt}`,
  };

  // #3 — both halves. Time-to-retry: each tester's median over their cards
  // that saw a fall (a card with none reports -1), then the median of those.
  const retries = [...byTester.values()].map((own) => {
    const r = own.map((p) => metric(p.card, "medianTimeToRetrySeconds")).filter((v): v is number => v !== null && v >= 0);
    return r.length ? median(r) : null;
  }).filter((v): v is number => v !== null);
  const retry = median(retries);
  const att = attribution[scheme];
  const share = att && att.asked > 0 ? att.me / att.asked : NaN;
  const retryOk = retries.length ? retry < GATE.retryMedianSeconds : null;
  const attOk = Number.isFinite(share) ? share >= GATE.attributionShare : null;
  const c3: Criterion = {
    id: 3, name: "Failure feels fair", n: retries.length,
    met: retryOk === false || attOk === false ? false : retryOk === null || attOk === null ? null : true,
    reading: [
      retries.length ? `median time-to-retry ${retry.toFixed(2)} s (needs < ${GATE.retryMedianSeconds} s)` : "no falls to time",
      Number.isFinite(share) ? `"me" ${att!.me}/${att!.asked} = ${(share * 100).toFixed(0)}% (needs ≥ ${GATE.attributionShare * 100}%)`
        : "attribution not supplied (exit sheets)",
    ].join("; "),
  };

  // Signal 7 — each segment's median session-2 free play.
  const segments: SegmentReading[] = [];
  for (const segment of SEGMENTS) {
    const own = [...byTester.values()].filter((ps) => ps.some((p) => p.card.segment === segment));
    const s = own.map(freePlay).filter((v): v is number => v !== null);
    if (!s.length) continue;
    const m = median(s);
    segments.push({ segment, n: s.length, medianFreePlaySeconds: m, belowFloor: m < GATE.segmentFreePlayFloorSeconds });
  }

  const criteria = [c1, c2, c3];
  return { scheme, testers: byTester.size, criteria, verdict: verdictOf(criteria), segments, shortOfAttempts: shortOfAttempts.sort() };
}

/** Read a set of cleaned cards against §8, one report per scheme (A, B, C). */
export function evaluateGate(cards: readonly CleanCard[], attribution: Attribution = {}): GateReport {
  const { placed, skipped } = place(cards);
  const schemes = [...new Set(placed.map((p) => p.card.scheme))].sort();
  return {
    schemes: schemes.map((s) => reportScheme(s, placed.filter((p) => p.card.scheme === s), attribution)),
    skipped,
  };
}

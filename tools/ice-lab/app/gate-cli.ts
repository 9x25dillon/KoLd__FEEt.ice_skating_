// app/gate-cli.ts — read the collector's sessions.jsonl against the §8 kill gate.
//
//   node app/gate-cli.ts sessions.jsonl [--attribution A=14/20 B=9/18] [--json]
//
// sessions.jsonl is what `GET /api/sessions` hands back (app/collect.mjs).
// Every line is cleaned again with app/card.ts, so a hand-edited file is read
// under the same rules the collector applied. --attribution is the count of
// "me" answers to exit question 1 out of those asked, per scheme, from the
// facilitator's sheets: the half of criterion 3 telemetry cannot see.
//
// Exit code 0 always: this reports a gate, it does not fail a build.

import { readFileSync } from "node:fs";
import { clean } from "./card.ts";
import type { CleanCard } from "./card.ts";
import { evaluateGate, GATE } from "./gate.ts";
import type { Attribution } from "./gate.ts";
import { SEGMENT_NAMES } from "./playtest.ts";
import type { Segment } from "./playtest.ts";

/** Parse `A=14/20` pairs; anything malformed is refused loudly. */
export function parseAttribution(args: readonly string[]): Attribution {
  const out: Attribution = {};
  for (const a of args) {
    const m = /^([A-Za-z])=(\d+)\/(\d+)$/.exec(a);
    if (!m || Number(m[2]) > Number(m[3])) throw new Error(`--attribution wants SCHEME=me/asked, e.g. A=14/20; got "${a}"`);
    out[m[1].toUpperCase()] = { me: Number(m[2]), asked: Number(m[3]) };
  }
  return out;
}

/** Parse the JSONL into cleaned cards; returns how many lines were refused. */
export function readCards(text: string): { cards: CleanCard[]; refused: number } {
  const cards: CleanCard[] = [];
  let refused = 0;
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let card: CleanCard | null = null;
    try {
      const raw = JSON.parse(line);
      // Keep the collector's receipt time: it orders cards within a session.
      card = clean(raw, typeof raw?.at === "string" && !Number.isNaN(Date.parse(raw.at)) ? new Date(raw.at) : undefined);
    } catch { card = null; }
    if (card) cards.push(card); else refused++;
  }
  return { cards, refused };
}

function main(argv: readonly string[]): void {
  const file = argv.find((a) => !a.startsWith("--") && !/^[A-Za-z]=/.test(a));
  if (!file) {
    console.log("usage: node app/gate-cli.ts sessions.jsonl [--attribution A=14/20 ...] [--json]");
    return;
  }
  const at = argv.indexOf("--attribution");
  const attArgs = at < 0 ? [] : argv.slice(at + 1).filter((a) => /^[A-Za-z]=/.test(a));
  const { cards, refused } = readCards(readFileSync(file, "utf8"));
  const report = evaluateGate(cards, parseAttribution(attArgs));
  if (argv.includes("--json")) {
    console.log(JSON.stringify({ ...report, refused }, null, 2));
    return;
  }
  console.log(`Kill gate (pre-production-plan.md §8) — ${cards.length} cards read, ${refused} refused, ${report.skipped} not placed (no tester/session/block).`);
  for (const s of report.schemes) {
    console.log(`\nScheme ${s.scheme} — ${s.testers} testers — ${s.verdict}`);
    for (const c of s.criteria) {
      const mark = c.met === null ? "  ?" : c.met ? " ok" : " NO";
      console.log(`${mark}  #${c.id} ${c.name} (n=${c.n}): ${c.reading}`);
    }
    for (const g of s.segments) {
      console.log(`     signal 7 · ${SEGMENT_NAMES[g.segment as Segment] ?? g.segment} (n=${g.n}): median free play ${(g.medianFreePlaySeconds / 60).toFixed(1)} min${g.belowFloor ? ` — UNDER ${GATE.segmentFreePlayFloorSeconds / 60} min` : ""}`);
    }
    if (s.shortOfAttempts.length) console.log(`     short of attempt ${GATE.skillAttempt}: ${s.shortOfAttempts.join(", ")}`);
  }
  console.log("\nNot read here: signals 4–6 (coded from video and verbatims). The AMBER fallback-scheme branch compares the schemes above.");
}

if (import.meta.main) main(process.argv.slice(2));

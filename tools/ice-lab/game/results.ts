// The career results card (PR #174, merged into phase17-assurance on 2026-12-09 and never carried to
// main; ported here): after a career program, the official result as a card — the segment score, the
// medal, the event's personal best, TES / PCS / deductions / XP, the judges' component marks and the jump
// protocol, and the next event when it is open. Pure words from the Choreography; game/main.ts draws them.
import { MEDALS } from "./career.ts";
import type { Choreography } from "./career.ts";

/** What the card needs from a finished program (a Choreography satisfies it). */
export type ResultSource = Pick<Choreography, "complete" | "segmentScore" | "medal" | "technicalScore" | "pcsScore" | "deductions" | "falls"> & {
  readonly event: { readonly title: string };
  readonly sheet?: { readonly lines: readonly string[] };
};

export interface ResultsCard {
  eyebrow: string;
  title: string;
  score: string;
  medal: string;
  best: string;
  breakdown: string[];
  judges: string[];
  next: string;
  /** The "Skate <next event>" button's text, or null when there is no open next event to go to. */
  nextAction: string | null;
}

/**
 * `best` is CareerState.best for the event after award() (null until a complete program is recorded);
 * `newBest` is whether award() just raised it. `nextEvent` is the following event when it is unlocked;
 * `lastEvent` says there is no following event at all.
 */
export function resultsCard(c: ResultSource, xp: number, best: number | null, newBest: boolean,
  nextEvent: { readonly title: string } | null, lastEvent: boolean): ResultsCard {
  const complete = c.complete;
  const judges = c.pcsScore
    ? [`Composition · ${c.pcsScore.composition.toFixed(2)}`, `Presentation · ${c.pcsScore.presentation.toFixed(2)}`, `Skating skills · ${c.pcsScore.skatingSkills.toFixed(2)}`]
    : ["Judges' component marks unavailable"];
  if (c.sheet) judges.push(`Jump protocol · ${c.sheet.lines.length ? c.sheet.lines.join(", ") : "no jumps called"}`);
  return {
    eyebrow: complete ? "OFFICIAL RESULT" : "PROGRAM REVIEW",
    title: `${c.event.title} · ${complete ? "program complete" : "rehearsal ended"}`,
    score: c.segmentScore.toFixed(2),
    medal: complete ? `${MEDALS[c.medal]} medal` : "No medal",
    best: newBest ? "NEW PERSONAL BEST" : best !== null ? `Personal best · ${best.toFixed(2)}` : "No official result yet",
    breakdown: [
      `TES · ${c.technicalScore.toFixed(2)}`,
      `PCS · ${c.pcsScore ? c.pcsScore.total.toFixed(2) : "not available"}`,
      `Deductions · −${c.deductions.toFixed(2)} · ${c.falls} fall${c.falls === 1 ? "" : "s"}`,
      `Season XP · +${xp}`,
    ],
    judges,
    next: nextEvent
      ? `Next up · ${nextEvent.title} is unlocked. Skate it now, or open Career to train first.`
      : lastEvent
        ? "Season complete · replay any event to improve its medal and sharpen your total."
        : "Next event locked · improve your medal or train to unlock the next rung.",
    nextAction: complete && nextEvent ? `Skate ${nextEvent.title} →` : null,
  };
}

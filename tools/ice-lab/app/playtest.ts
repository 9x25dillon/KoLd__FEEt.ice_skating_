// app/playtest.ts — what the facilitator's URL says about a measured block.
//
// pre-production-plan.md §7 runs each tester through blocks: cold hands,
// Figure Eight ×10 (instrumented), Slalom ×5, free play. `?playtest=1` alone
// has only ever been free play: the G key that starts a course is locked out,
// because a tester must not be able to wander into a task. So the facilitator
// picks the block, in the URL, before handing over the controller:
//
//   ?playtest=1&block=figure8&tester=T07&session=1&segment=sim
//
// The blocks are `free`, `figure8` and `slalom`. The rig's edge course is a
// slalom whose gates name the edge ("LFI") — a lesson, not §7's "alternating
// lobes under time pressure" — so it is not the Slalom block. The owner's
// call (2026-12-16, Porter Q5): the Slalom is the plain weave in
// app/slalom.ts, the same gates with no names.
//
// `tester` is a code the facilitator assigns from their own sheet (T01..T20),
// never a name: it exists so session 1 and session 2 can be paired, which
// gate criterion 2 needs ("attempt 1 to attempt 20, across both sessions").
// The card carries the code and nothing else about the person; the sheet that
// maps codes to people stays with the facilitator. `segment` is §7's
// recruitment segment, so a wrong-audience result shows (gate signal 7).
//
// A pure module: no DOM, no storage. app/lab.ts reads location.search into it.

/** §7's measured blocks that the rig can run. */
export const BLOCKS = ["free", "figure8", "slalom"] as const;
export type Block = typeof BLOCKS[number];

/** §7's four recruitment segments, by short id. */
export const SEGMENTS = ["sim", "general", "fan", "skater"] as const;
export type Segment = typeof SEGMENTS[number];
export const SEGMENT_NAMES: Record<Segment, string> = {
  sim: "Sim-curious",
  general: "General gamers",
  fan: "Skating fans",
  skater: "Skaters who barely game",
};

export interface PlaytestSetup {
  /** `?playtest` present at all. */
  on: boolean;
  /** The block to run. `free` when absent or unknown: the rig's old playtest. */
  block: Block;
  /** Facilitator's code, `^[A-Za-z0-9]{1,8}$`, or null when not given. */
  tester: string | null;
  /** §7 session 1 or 2, or null when not given. */
  session: 1 | 2 | null;
  segment: Segment | null;
}

const TESTER = /^[A-Za-z0-9]{1,8}$/;

/**
 * Read the facilitator's URL. Anything malformed becomes null (or `free`)
 * rather than an error: a session skated under a typo is still a session, and
 * the card says plainly what was missing.
 */
export function parsePlaytest(search: string): PlaytestSetup {
  const q = new URLSearchParams(search);
  const block = q.get("block");
  const tester = q.get("tester");
  const session = q.get("session");
  const segment = q.get("segment");
  return {
    on: q.has("playtest"),
    block: (BLOCKS as readonly string[]).includes(block ?? "") ? block as Block : "free",
    tester: tester !== null && TESTER.test(tester) ? tester.toUpperCase() : null,
    session: session === "1" ? 1 : session === "2" ? 2 : null,
    segment: (SEGMENTS as readonly string[]).includes(segment ?? "") ? segment as Segment : null,
  };
}

/** One finished Figure Eight in a session, as the card carries it. */
export interface FigureAttempt {
  /** Seconds into the session when the figure finished. */
  second: number;
  /** §6 figure-eight deviation, m. */
  rms: number;
  edgeShare: number;
  drift: number;
  seconds: number;
}

/** A session's attempts kept on a card: §7 asks for ten; room for a few spares. */
export const MAX_CARD_FIGURES = 40;

/** One finished Slalom in a session, as the card carries it (app/slalom.ts). */
export interface SlalomAttempt {
  /** Seconds into the session when the run finished. */
  second: number;
  /** Time the run took, s: §7's "under time pressure". */
  seconds: number;
  /** Gates passed through, of the course's eight. */
  through: number;
  /** RMS distance from the weave, m. */
  rms: number;
  score: number;
}

/** §7 asks for five slaloms; room for spares, as with the figures. */
export const MAX_CARD_SLALOMS = 20;

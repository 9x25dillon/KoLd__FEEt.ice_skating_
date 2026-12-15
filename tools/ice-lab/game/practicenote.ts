// Free skate's practice note: after a landing or a fall, one line on what
// happened, from what the sim already decided. Presentation only: it reads
// sim/jump.ts's JumpResult and the solver's fall reason and changes nothing.
// No score is said: free skate is the owner's practice ice (2026-12-08).

import type { Fall, JumpResult, SkaterState } from "../sim/types.ts";
import { FALL } from "../sim/types.ts";

export interface PracticeNote {
  /** The sim tick it happened on; a client shows each note once. */
  tick: number;
  title: string;
  detail: string;
}

/** sim/jump.ts: a landing more than this many turns short is a fall, whatever its quality. */
export const FALL_SHORT = 0.70;
/** Short by less than this is not said: it would print as 0.0. */
export const SHORT_SAID = 0.05;

const turnsShort = (shortBy: number) => shortBy.toFixed(1);

/** A landing's note. A short landing that falls says how short; another fall, that the edge didn't hold. */
export function landingNote(l: JumpResult): PracticeNote {
  const rotations = `${l.turned.toFixed(2)} rotations`;
  const short = l.shortBy >= SHORT_SAID ? `${turnsShort(l.shortBy)} turn short` : "";
  if (l.fall) {
    return {
      tick: l.tick, title: "DOWN",
      detail: l.shortBy > FALL_SHORT ? `came down ${turnsShort(l.shortBy)} of a turn short` : "the landing edge didn't hold",
    };
  }
  if (l.stepOut) return { tick: l.tick, title: "STEP-OUT", detail: short || rotations };
  if (l.twoFoot) return { tick: l.tick, title: "TWO-FOOT LANDING", detail: short || rotations };
  return { tick: l.tick, title: "CLEAN LANDING", detail: rotations };
}

const FALL_WORDS: Partial<Record<Fall, string>> = {
  [FALL.LeanExceeded]: "the lean went past what your edge could hold at that speed",
  [FALL.BalanceTimeout]: "balance drifted off and stayed off too long",
  [FALL.ToePickTrip]: "the toe pick caught the ice",
  [FALL.Collision]: "hit the boards hard enough to go down",
  [FALL.Pitched]: "pitched past what the blade could catch",
};

/** A fall's note from the solver's reason; null for a landing's fall (landingNote says it) or no reason. */
export function fallNote(reason: Fall, tick: number): PracticeNote | null {
  const detail = FALL_WORDS[reason];
  return detail ? { tick, title: "DOWN", detail } : null;
}

/**
 * Follows a run tick by tick and keeps the latest note: a new landing, else a
 * fall that has just begun. Free skate's bridge runs one; other modes don't.
 */
export class PracticeWatch {
  note: PracticeNote | null = null;
  private landingTick: number;
  private down = false;

  constructor(startLandingTick = -1) {
    this.landingTick = startLandingTick;
  }

  observe(s: Pick<SkaterState, "tick" | "fallen" | "fallReason" | "landed">): void {
    if (s.landed.tick > this.landingTick) {
      this.landingTick = s.landed.tick;
      this.note = landingNote(s.landed);
    } else if (s.fallen && !this.down) {
      this.note = fallNote(s.fallReason, s.tick) ?? this.note;
    }
    this.down = s.fallen;
  }
}

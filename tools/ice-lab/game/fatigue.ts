// game/fatigue.ts — plain-language leg-fatigue cues for the HUD and coach.
//
// Presentation only: reads SkaterState.legs and the next routine element, and
// never touches the solver, scoring, career rules, or replays.
//
// Thresholds follow the measured career-difficulty ladder in
// docs/reports/career-difficulty-2026-11-23.md (Option 5: "Tell the player"):
//   - At legs = 0.88, a fresh skater (spring 50) drops to 0.48–0.50 rev on a
//     half-turn jump; below 0.85, a brief easy glide before takeoff noticeably
//     helps rotation.
//   - Below 0.72 (0.70 measured), even trained spring 80 only reaches
//     0.47–0.48 rev, so a jump is likely to come up short until legs recover.

export type LegsLevel = "fresh" | "tired" | "spent";

/** Below this share of leg stamina, a jump element starts losing clean rotation margin. */
export const LEGS_TIRED = 0.85;
/** Below this share of leg stamina, a jump element is likely to under-rotate until rested. */
export const LEGS_SPENT = 0.72;

export interface LegsCue {
  /** Overall fatigue bucket for bar tinting and accessibility hooks. */
  readonly level: LegsLevel;
  /** Whole-number percentage (0..100) for display. */
  readonly pct: number;
  /** True when the skater is lining up a jump or combo with tired or spent legs. */
  readonly jumpRisk: boolean;
  /** Short coach line when `jumpRisk` is true; empty string otherwise. */
  readonly tip: string;
}

const JUMP_ELEMENTS = new Set(["jump", "combo"]);

/** Classify current leg stamina (`0..1`) and warn before a jump/combo when fatigued. */
export function legsCue(legs: number, nextElement: string | null = null): LegsCue {
  const clamped = Number.isFinite(legs) ? Math.max(0, Math.min(1, legs)) : 1;
  const pct = Math.round(clamped * 100);
  const level: LegsLevel = clamped < LEGS_SPENT ? "spent" : clamped < LEGS_TIRED ? "tired" : "fresh";
  const isJump = nextElement !== null && JUMP_ELEMENTS.has(nextElement);
  const jumpRisk = isJump && level !== "fresh";
  const tip = !jumpRisk
    ? ""
    : level === "spent"
      ? `Legs are spent (${pct}%) — glide easy on two feet to recover before taking off, or a jump will come up short.`
      : `Legs are tiring (${pct}%) — a brief easy glide before takeoff helps your rotation.`;
  return { level, pct, jumpRisk, tip };
}

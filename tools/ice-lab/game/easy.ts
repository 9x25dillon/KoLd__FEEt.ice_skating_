// game/easy.ts — Easy mode: one switch that turns up assists the game already has.
//
// The owner, 2026-12-17: "make an easy mode for the skating game" (it is very
// hard on purpose; this is the way in for a player who wants to skate first).
// Like game/tiers.ts it invents no new physics: every change below is a
// setting some setup or preset already ships with, except the two AUTHORED
// scales at the bottom, which are untuned and say so, and EASY_ARMS, measured.
//
//   balance          PRESETS.assisted in full (sim/params.ts): the damping,
//                    latency and recovery authority Full Repertoire skates
//                    with, and fallAuthorityCredit 1 so using the arms and free
//                    leg to recover is no longer itself scored as falling.
//   jumps            PRESETS.assisted.jumpAssist (0.8), Repertoire's: the
//                    whip and the air position are helped toward the rotation
//                    the jump's geometry asks for.
//   blade catches    slipMode 0 and torqueMode 0, as Repertoire and every
//                    measurement before stages B/C: the blades follow their
//                    arc and never skid out (the trunk model needs slip).
//   jump rotation    with the trunk off, the arms' whip goes back to the one put
//                    in at takeoff (armsWhipMode 0) and the tuck to the inertia
//                    that whip was measured with (0.95, not the 0.5 that goes with
//                    the swung one). MEASURED 2026-12-25: left at 0.5, every jump on
//                    Explorer turned about four times and 32 of 32 loops fell.
//   steadying hand   Firm (game/steady.ts's strongest level).
//   arms             they hold a correction longer (EASY_ARMS), so a wobble is
//                    saved instead of let go.
//   boards assist    on (game/rink.ts), as Beginner mode and the lessons.
//   lean assist      Blade Explorer's assistance at its top, 1.
//
// It is the player's own choice, so like an explicit steadying-hand choice it
// applies in any setup; a player who never turns it on sees no change. It
// lives in Params, so the recorder carries it and a replay skates the same.
// Never applied to the computer's showcase. Scoring and career rules are
// untouched: easy mode changes how the skater moves, not how a run is judged.

import { DEFAULT_PARAMS, PRESETS } from "../sim/params.ts";
import type { Params } from "../sim/params.ts";
import type { SteadyLevel } from "./steady.ts";

/** The steadying hand easy mode skates with when the player hasn't picked one. */
export const EASY_STEADY: SteadyLevel = "firm";

/** Blade Explorer's balance and lean assistance (game/setups.ts, 0.5–1) under easy mode. */
export const EASY_ASSISTANCE = 1;

/** Taken whole from PRESETS.assisted: the full assisted balance model and its jump assist. */
export const EASY_FROM_ASSISTED = [
  "balanceKd", "angulationLimit", "controlLatency", "internalRateGain", "internalWashout", "internalMax",
  "fallAuthorityCredit", "copRateGain", "copCommandShare", "jumpAssist",
] as const;

/**
 * AUTHORED, untuned (2026-12-17). A zero-quality landing kicks half the lean
 * rate into the body, and an off-balance lean has twice as long to be
 * recovered before it counts as a fall. Both scale the setup's own value.
 */
export const EASY_AUTHORED = { landingShockScale: 0.5, fallErrorTimeScale: 2 } as const;

/**
 * How long the arms and free leg hold a correction, s: the assisted preset lets it go over 1.5, and the body
 * then tips on past what a slow edge can carry. The owner, playing on Easy, 2026-12-31: "the ballance assist
 * could be a little stronger" (12 falls in 187 s, most of them just that).
 * MEASURED, a beginner's jerky thumb in the rink, 30 minutes in each of the five setups: 1.31 falls a minute to
 * 0.64 (4 s: 0.99; 8 s: 0.62; 12 s: 0.49). It costs a little of the turn: a full stick turns her 30 degrees in
 * 1.80 s, not 1.50, and 12 s would make it 1.88. Never letting go (0) left nobody falling at all; more strength
 * (gain, internalMax) did not help.
 * Since her body is squared up to her travel (squaresUp, below) few falls are left for it to catch: 19 in 56 minutes
 * against 29 at 1.5 s. It stays, as the owner asked for it.
 */
export const EASY_ARMS = { internalWashout: 6 } as const;

/**
 * The owner, playing on Easy, 2026-12-31: "spinning in place for more than a single rotation was difficult". The one spin
 * of that session was asked for at 2.05 m/s, under the 3 it takes, and never started; they averaged 2.3. MEASURED: a spin
 * from 1.2 m/s turns about four times. And their legs were empty from 90 s in, to the end: a push now costs less than a
 * third of what it did, so they last.
 */
export const EASY_MOVES = { spinMinSpeed: 1.2, twizzleMinSpeed: 1.2, staminaLegsPerPush: 0.003 } as const;

/**
 * Whether these params are an Easy run's since 2026-12-31, which has her body squared up to her travel between ticks
 * (game/rink.ts squareUp). Read from what every clip records, as a replay must do the same and takes no new key: an
 * Easy clip from before has the older entry speed and skates on as it was.
 */
export const squaresUp = (p: Partial<Params>): boolean =>
  p.slipMode === 0 && p.spinMinSpeed === EASY_MOVES.spinMinSpeed && p.staminaLegsPerPush === EASY_MOVES.staminaLegsPerPush;

/** One-line description for menus. */
export const EASY_DESCRIPTION =
  "Full balance and jump assist, the firm steadying hand, the boards ease you off, and the blades never skid out. " +
  "Falls and landings are more forgiving. Scoring is unchanged.";

/** The params to skate with under easy mode: a copy, the input untouched. */
export function easyParams(p: Params): Params {
  const out: Params = { ...p };
  for (const key of EASY_FROM_ASSISTED) out[key] = PRESETS.assisted[key];
  Object.assign(out, EASY_ARMS, EASY_MOVES);
  out.slipMode = 0;
  out.torqueMode = 0;
  // sim/params.ts validate(): the swung whip needs the trunk, which is off here.
  if (out.armsWhipMode === 1) {
    out.armsWhipMode = 0;
    out.jumpInertiaTucked = Math.max(out.jumpInertiaTucked, DEFAULT_PARAMS.jumpInertiaTucked);
  }
  // The turned feet need slip and the swung free leg needs the trunk. The solver already ignores both with those
  // off, so this changes no skating; it only says so in params validate() accepts.
  out.footMode = 0;
  out.freeLegMode = 0;
  out.landingShock = p.landingShock * EASY_AUTHORED.landingShockScale;
  out.fallErrorTime = p.fallErrorTime * EASY_AUTHORED.fallErrorTimeScale;
  out.boardsAssistMode = 1;
  return out;
}

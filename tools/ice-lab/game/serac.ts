// tools/ice-lab/game/serac.ts — The Serac Descent, the downhill race mode
// (docs/serac-descent-design.md). Phase 1, Act I slice.
//
// T1: the race's params overlay. It works like floating.ts's floatingParams:
// it spreads onto a NEW object and never writes to the params it is given.
// Figure modes never see it, because main.ts rebuilds params from the setup on
// every mode change, and nothing here can reach back into a base it was handed.

import type { Params } from "../sim/params.ts";

/**
 * Race blade rocker, m. Owner decision D0, 2026-12-21; equipment-grounded
 * (design doc §6.6): Bont's long-track rockering service grinds 22/23 m, and
 * the long-track band is 21-25 m. The exact value is the D1 anchor: 48 deg
 * balances near 18 m/s. Rig-verified in test/race-rocker.test.ts.
 */
export const RACE_ROCKER = 22;

/**
 * Everything the race changes about the skater, and nothing else. Only the
 * blade: biteC0/biteC1 stay at their baseline, and no grip constant is
 * invented (D0). The tuck's drag and the terminal-speed behaviour belong to
 * later tasks, if they are added at all.
 */
export const DOWNHILL_OVERLAY: Readonly<Partial<Params>> = Object.freeze({
  rocker: RACE_ROCKER,
});

/**
 * Race-mode params from any figure-mode params. Pure: the input is not
 * touched. Compose it the way main.ts composes floatingParams, after the
 * setup, profile and Easy overlays. Easy's race-only track changes (bridge
 * shoulders) are track data, not params.
 */
export function downhillParams(p: Params): Params {
  return { ...p, ...DOWNHILL_OVERLAY };
}

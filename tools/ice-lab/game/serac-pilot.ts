// tools/ice-lab/game/serac-pilot.ts — a closed-loop bot that skates a Serac line.
//
// The pre-lock turning audit (owner response 2026-12-22) and, later, T5: the
// bot follows the track's centreline on the real surface in the real sim, from
// exact rest with the push start, and reports per turn what the owner asked
// for: entry speed, minimum speed, skid/fall state, line error, grip/demand.
//
// The controller is D3's carve pilot (bench/serac-steer.ts) made a path
// follower, steering by the edge alone (the D3 lock is edge steering): lean =
// the balanced lean for the line's curvature at this speed, less the slope's
// sideways pull (feed-forward), plus bounded feedback on the lateral and
// heading error. No foot turning: in Simulation (footMode) turned feet point
// the blades off the travel, the support blade goes to Skid, and slipMode's
// scrape rule then holds the tilt flat (measured 2026-12-22: skid through
// turn 0 and a lean-exceeded fall); with the feet straight the same turn
// carves on the Edge at demand ≤ 0.1. No pushes beyond the stated policy.
// Recorded seeds perturb the start (lateral offset ±0.5 m, heading ±2°) and add
// held lean noise (±0.02 rad, re-drawn every 0.1 s).
//
// Propulsion policies, all from exact rest with the push start (12 ticks):
//   glide         nothing more: the slowest honest run, the speed floor;
//   pump          a stroke every 0.6 s under the cap, on straights only (no
//                 stroke while the line ahead or here curves): a racer's run;
//   pump-through  the same strokes in the turns too. A diagnostic, not a policy:
//                 stroking mid-carve at 12–15 m/s skids and can fall (measured
//                 2026-12-22), which says something about the bot, not the line.
// The stroking foot is left out of skid and grip counts while its stroke runs,
// as the solver leaves it out of the grip it weighs (strokeTime > 0).
//
// Deterministic on every Node build: sim/math.ts trigonometry, sqrt, integer RNG.

import { SIM_DT } from "../sim/params.ts";
import type { Params } from "../sim/params.ts";
import { createState, step } from "../sim/solver.ts";
import { FALL_NAME, NEUTRAL_INPUT, REGIME } from "../sim/types.ts";
import type { SkatingInput } from "../sim/types.ts";
import type { Surface } from "../sim/surface.ts";
import { atan2, cos, sin } from "../sim/math.ts";
import { setupParams } from "./setups.ts";
import { downhillParams } from "./serac.ts";
import { rng } from "./serac-act1.ts";

export interface PilotLine {
  /** Centreline at a fixed spacing of s from 0: position, heading and curvature in the sim's plane. */
  samples: ReadonlyArray<{ s: number; x: number; y: number; heading: number; kappa: number }>;
  spacing: number;
  turns: ReadonlyArray<{ index: number; from: number; to: number }>;
  length: number;
}

export interface TurnStat {
  index: number;
  entrySpeed: number; minSpeed: number;
  ticks: number; skidTicks: number;
  maxLineError: number; meanLineError: number;
  /** Worst needed / capacity of any blade in contact (sim BladeState.demandRatio). */
  maxDemand: number;
  /** Worst blade tilt against the ice, degrees, and the share of the turn's ticks a loaded blade spent past the validated 48°. */
  maxTilt: number;
  overValidatedShare: number;
  /** Where in the turn (track s, m) the worst tilt came. */
  maxTiltAt: number;
}

export type PilotMode = "glide" | "pump" | "pump-through";

export interface PilotRun {
  setup: string; mode: PilotMode; seed: number;
  finished: boolean; why: string; seconds: number; endSpeed: number;
  /** Skid ticks outside every turn (untagged skid there too). */
  skidOutside: number; maxLineErrorOutside: number;
  turns: TurnStat[];
}

/**
 * The pilot's two free numbers, chosen by measured sweeps on Act I v2 seed 1
 * (2026-12-22; 2 setups × glide/pump × 5 seeds each):
 *   quietBefore  s of no stroke before a turn. At lookahead 0.4 s, pumping
 *                runs finish 0/10, 1/10, 2/10 with 0, 1, 2 s (a stroke at
 *                ≥ 7 m/s leaves the gliding blade in a flat Skid that slipMode's
 *                scrape rule holds; entering a turn in it, the edge never
 *                bites), and 10/10 with no turn skid at 3 s and at 4 s.
 *                (bench/serac-act1v2.ts --diagnostics prints the sweep.)
 *   lookahead    s of curvature preview in the feed-forward. 0.2 → 0.8 s cuts
 *                the turn ticks past 48° tilt (mean 9.8% → 0.4%, worst 41% →
 *                7%) and grows the line error (1.7 → 3.5 m). 0.4 s: line error
 *                unchanged from 0.2 s, mean past 48° 3.4%. No setting keeps the
 *                peak tilt under 48° (52.5° at best).
 */
export const PILOT = Object.freeze({ quietBefore: 3, lookahead: 0.4 });

/**
 * The threshold the turning audit reports blade tilt against, degrees: 48°, the
 * carve-validated tilt the v2 lock was audited on (D3). Since 2026-12-22 the rig
 * covers carve and onset to 55° of BLADE tilt (test/race-rocker.test.ts); the
 * pilot's 48–54° excursions are logged as an observed operational region, not a
 * validated capability (owner ruling 2). Kept at 48 so v1's numbers stand.
 */
export const VALIDATED_TILT = 48;

/**
 * Reference bot v1, LOCKED by the owner (2026-12-22, ruling 4) and frozen before
 * T5: a measurement instrument, not the game's AI. Every number below is the
 * code's own; test/serac-act1v2.test.ts pins this file's sha256, so any edit is
 * serac-reference-bot/2 and needs the owner's word.
 */
export const REFERENCE_BOT = Object.freeze({
  id: "serac-reference-bot/1",
  steering: "edge only: lean = feed-forward + feedback + noise; no toeOut (foot turning skids in Simulation: logged capability gap)",
  quietBefore: PILOT.quietBefore,                  // s: no stroke within this many seconds of the next turn
  lookahead: PILOT.lookahead,                      // s of curvature preview
  feedback: Object.freeze({ lateralPerM: 0.5 / 30, heading: 0.4, clamp: 0.15 }),
  leanLimit: 0.98,                                 // × maxLean
  posture: Object.freeze({ knee: 0.6, weight: 0.5 }),
  pushStartTicks: 12,
  strokeEveryTicks: 72, strokeTicks: 6,            // 0.6 s cycle, 0.05 s push, under the cap
  seedPerturbation: Object.freeze({ lateralM: 0.5, headingDeg: 2, leanNoiseRad: 0.02, noiseHoldTicks: 12, rng: "rng(0x5e7ac + seed * 7919)" }),
  sweeps: "quiet window 0-4 s and lookahead 0.2-0.8 s: docs/serac-descent-design.md §6.11, bench/serac-act1v2.ts --diagnostics",
});

const wrap = (a: number) => (a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a);
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export function pilotRun(line: PilotLine, surface: Surface, setup: "simulation" | "explorer", mode: PilotMode, seed: number, cap = 18, quietBefore: number = PILOT.quietBefore, lookahead: number = PILOT.lookahead): PilotRun {
  const p: Params = downhillParams(setupParams(setup));
  const rand = rng(0x5e7ac + seed * 7919);
  const s = createState(p, 0, 0);
  const y0 = (rand() * 2 - 1) * 0.5, a0 = (rand() * 2 - 1) * 2 * Math.PI / 180;
  s.pos = { x: 0, y: y0 };
  s.heading = { x: cos(a0), y: sin(a0) };
  const g = p.gravity, L = line.samples, n = L.length;
  const stats: TurnStat[] = line.turns.map((t) => ({ index: t.index, entrySpeed: NaN, minSpeed: Infinity, ticks: 0, skidTicks: 0, maxLineError: 0, meanLineError: 0, maxDemand: 0, maxTilt: 0, overValidatedShare: 0, maxTiltAt: NaN }));
  let j = 0, noise = 0, skidOutside = 0, maxErrOut = 0, why = "time", finished = false, k = 0;
  const kMax = Math.ceil(120 / SIM_DT);
  for (; k < kMax; k++) {
    const sp = Math.sqrt(s.vel.x * s.vel.x + s.vel.y * s.vel.y);
    // Nearest centreline sample, searched forward and back from the last one.
    let best = Infinity, bj = j;
    for (let i = Math.max(0, j - 200); i < Math.min(n, j + 400); i++) {
      const dx = s.pos.x - L[i].x, dy = s.pos.y - L[i].y, d2 = dx * dx + dy * dy;
      if (d2 < best) { best = d2; bj = i; }
    }
    j = bj;
    const c = L[j], cs = cos(c.heading), sn = sin(c.heading);
    const e = -(s.pos.x - c.x) * sn + (s.pos.y - c.y) * cs;              // + left of the line
    const dirX = sp > 1e-6 ? s.vel.x / sp : s.heading.x, dirY = sp > 1e-6 ? s.vel.y / sp : s.heading.y;
    const eh = wrap(atan2(dirY, dirX) - c.heading);                      // + pointing left of the line
    const ahead = L[Math.min(n - 1, j + Math.round((lookahead * sp) / line.spacing))].kappa;
    const G = surface.gradient(s.pos), N = Math.sqrt(1 + G.x * G.x + G.y * G.y);
    const helpLeft = (-g * G.x / N) * -dirY + (-g * G.y / N) * dirX;
    const aN = g / N + sp * sp * surface.normalCurvature(s.pos, { x: dirX, y: dirY });
    const ff = atan2(sp * sp * ahead - helpLeft, Math.max(aN, 0.1));
    const fb = clamp(-0.5 * e / 30 - 0.4 * eh, -0.15, 0.15);
    if (k % 12 === 0) noise = (rand() * 2 - 1) * 0.02;
    const lean = clamp(ff + fb + noise, -0.98 * p.maxLean, 0.98 * p.maxLean);
    const input: SkatingInput = { ...NEUTRAL_INPUT, lean: lean / p.maxLean, knee: 0.6, weight: 0.5 };
    const nextTurn = line.turns.find((t) => t.to >= c.s);
    const quiet = nextTurn !== undefined && nextTurn.from - c.s <= quietBefore * sp;
    const straight = ahead === 0 && c.kappa === 0 && !quiet;
    input.push = k < 12 || ((mode === "pump-through" || (mode === "pump" && straight)) && sp < cap && k % 72 < 6);
    step(s, input, p, SIM_DT, [], undefined, surface);
    if (s.fallen) { why = `fall: ${FALL_NAME[s.fallReason]} at s ${c.s.toFixed(1)} m`; break; }
    const at = c.s, speed = Math.sqrt(s.vel.x * s.vel.x + s.vel.y * s.vel.y);
    const stroke = s.strokeTime > 0 ? s.strokeFoot : -1;
    const skid = s.blade.some((b, i) => i !== stroke && b.inContact && b.regime === REGIME.Skid);
    const ti = line.turns.findIndex((t) => at >= t.from && at <= t.to);
    if (ti >= 0) {
      const st = stats[ti];
      if (Number.isNaN(st.entrySpeed)) st.entrySpeed = speed;
      st.minSpeed = Math.min(st.minSpeed, speed);
      st.ticks++; if (skid) st.skidTicks++;
      st.maxLineError = Math.max(st.maxLineError, Math.abs(e));
      st.meanLineError += Math.abs(e);
      let over = false;
      for (let i = 0; i < s.blade.length; i++) {
        const b = s.blade[i];
        if (i === stroke || !b.inContact || !(b.normalLoad > 0)) continue;
        st.maxDemand = Math.max(st.maxDemand, b.demandRatio);
        const tilt = Math.abs(b.tilt) * 180 / Math.PI;
        if (tilt > st.maxTilt) { st.maxTilt = tilt; st.maxTiltAt = at; }
        if (tilt > VALIDATED_TILT) over = true;
      }
      if (over) st.overValidatedShare++;
    } else {
      if (skid) skidOutside++;
      if (at > 0.5) maxErrOut = Math.max(maxErrOut, Math.abs(e));
    }
    if (at >= line.length - 0.5) { why = "finished"; finished = true; break; }
  }
  for (const st of stats) {
    st.meanLineError = st.ticks ? st.meanLineError / st.ticks : NaN;
    st.overValidatedShare = st.ticks ? st.overValidatedShare / st.ticks : 0;
  }
  return {
    setup, mode, seed, finished, why, seconds: (k + 1) * SIM_DT,
    endSpeed: Math.sqrt(s.vel.x * s.vel.x + s.vel.y * s.vel.y), skidOutside, maxLineErrorOutside: maxErrOut, turns: stats,
  };
}

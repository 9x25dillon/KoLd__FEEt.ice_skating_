// Shared scenario code for the surface digest pins (test/surface-legacy.test.ts).
//
// Each scenario takes the solver's modules as an argument, so the very same
// code can be run against an older tree (git archive <rev> tools/ice-lab) to
// produce the digest the current build is pinned to:
//
//   legacy: the floating rink's precessing tilt over one whole precession, and
//           the lab's crown and bowl relief, recorded on 8ae029c (the parent of
//           D2, dcc37e5): figure-side slopes that never go through a Surface.
//   parity: a plane bank and a cone from rest, recorded on dcc37e5 (D2): where
//           the ice does not curve, or nothing moves, D2b reads as D2.

import type { Params } from "../sim/params.ts";

export interface Mods {
  createState: (p: Params, speed?: number, lean?: number) => any;
  step: (s: any, input: any, p: Params, dt: number, events: any[], ice?: any, surface?: any) => void;
  replayDigest: (s: any, events: any[]) => number;
  NEUTRAL_INPUT: any;
  setupParams: (setup: any) => Params;
  floatingParams: (p: Params) => Params;
  PRESETS: Readonly<Record<string, Params>>;
  RINKS: Readonly<Record<string, number>>;
}

const DT = 1 / 120;
/**
 * A smooth wave of period `p` ticks in exact arithmetic: two parabolas, peak ±1.
 * Not Math.sin: Node builds round sin differently in the last bit (CachyOS's
 * /usr/bin/node and the official build CI runs disagree on sin(0.48)), and a
 * pin must come out the same on every machine (containment, 2026-12-22).
 */
export function wave(k: number, p: number): number {
  const u = (k % p) / p, h = u < 0.5 ? u : u - 0.5, v = 16 * h * (0.5 - h);
  return u < 0.5 ? v : -v;
}
/** A busy pad: strokes on alternate feet, a slow lean wave, a breathing knee. */
function input(m: Mods, k: number) {
  return {
    ...m.NEUTRAL_INPUT, lean: 0.3 * wave(k, 565), knee: 0.3 + 0.15 * wave(k, 314),
    weight: k % 360 < 180 ? 1 : 0, push: k % 180 === 90, pushFoot: k % 360 < 180 ? 1 : 0,
  };
}
function go(m: Mods, p: Params, ticks: number, at?: { x: number; y: number }, speed = 4, surface?: unknown): number {
  const s = m.createState(p, speed, 0), ev: unknown[] = [];
  if (at) s.pos = { ...at };
  for (let k = 0; k < ticks; k++) m.step(s, input(m, k), p, DT, ev, undefined, surface);
  // D2b's observability field (present only over a surface) is not physics: leave it out of the comparison.
  delete s.bodyCarveNeed;
  return m.replayDigest(s, ev);
}

/** One whole precession of the floating rink (48 s), in Simulation and Explorer. */
export function floatingRink(m: Mods): Record<string, number> {
  return {
    simulation: go(m, m.floatingParams(m.setupParams("simulation")), 48 * 120),
    explorer: go(m, m.floatingParams(m.setupParams("explorer")), 48 * 120),
  };
}

/** The lab's crown ("public") and bowl ("barn") relief, off centre where the slope is felt, 20 s. */
export function labRelief(m: Mods): Record<string, number> {
  const out: Record<string, number> = {};
  for (const rink of ["public", "barn"]) {
    const p = { ...m.PRESETS.responsive, rinkRelief: m.RINKS[rink] };
    out[rink] = go(m, p, 20 * 120, { x: 12, y: 9 });
  }
  return out;
}

/** D2 parity: a 7.4° plane bank (no curvature) for 10 s, and one tick from rest on a 7.4° banked turn. */
export function d2Parity(m: Mods): Record<string, number> {
  // tan 7.4° as a literal (both Node builds give this double), so no pin rests on a libm.
  const tb = 0.12987732371691979, R = 30;
  const plane = { gradient: () => ({ x: 0, y: tb }), normalCurvature: () => 0 };
  const cone = {
    gradient: (q: { x: number; y: number }) => {
      const dx = q.x, dy = q.y - R, r = Math.sqrt(dx * dx + dy * dy);
      return { x: tb * dx / r, y: tb * dy / r };
    },
    normalCurvature: (q: { x: number; y: number }, d: { x: number; y: number }) => {
      const dx = q.x, dy = q.y - R, r = Math.sqrt(dx * dx + dy * dy), along = (-dy * d.x + dx * d.y) / r;
      return tb / r * along * along;
    },
  };
  const sim = m.setupParams("simulation");
  return {
    planeBank: go(m, sim, 1200, undefined, 8, plane),
    coneFromRest: go(m, sim, 1, undefined, 0, cone),
  };
}

/**
 * A crossover letting go on a 6.8° plane bank (closure C3): Responsive, moves
 * on, a soft edge (biteC1 1.5), 4 m/s, leaning in two-footed for 2 s and then
 * holding the push for 6 s. 197 of its ticks take the crossover let-go branch
 * with the push helping (helped > 0) and the slope pulling (gH ≠ 0), measured
 * by an instrumented copy. Recorded on a103369, before the let-go radius was
 * made one function: the closure changed no bit.
 */
export function crossLetGo(m: Mods): Record<string, number> {
  const p = { ...m.PRESETS.responsive, movesMode: 1, biteC1: 1.5 };
  const plane = { gradient: () => ({ x: 0, y: 0.12 }), normalCurvature: () => 0 };
  const s = m.createState(p, 4), ev: unknown[] = [];
  for (let k = 0; k < 960 && !s.fallen; k++) {
    m.step(s, { ...m.NEUTRAL_INPUT, lean: 0.35, knee: 0.9, weight: 0.5, push: k >= 240 }, p, DT, ev, undefined, plane);
  }
  delete s.bodyCarveNeed;
  return { bank: m.replayDigest(s, ev) };
}

// tools/ice-lab/game/serac-act1.ts — D1: the Act I planform, generated.
//
// Owner decision D1 (2026-12-21), with the D3 envelope the owner locked:
//   - turns of horizontal radius r ∈ [30, 43] m only (edge steering is locked
//     there from 5 m/s, tilt 30–48°, r ≥ ρ); bank ≤ 10°;
//   - the launch stays straight: no turn until the local speed is ≥ 5 m/s AND
//     the racer is ≥ 10 m from the start (push start, no passive slide);
//   - turn feasibility at the LOCAL speed, from a speed profile measured in the
//     sim, never the cap;
//   - banks from the D2b implicit balance β = φ − asin(ρ cos β / r), tan φ =
//     v² / (g r), solved numerically (the T4 explicit table stays invalid);
//   - the sim reads the ice unrolled: a horizontal radius r is r / cos β in
//     the ice's plane, so the LUT carries that in-plane curvature too;
//   - the spline is measured, not assumed: Catmull-Rom through control points
//     every 3 m first; if a turn's radius deviates more than 0.5%, the turns
//     are clothoid blends (curvature ramps linearly in and out). MEASURED
//     (2026-12-21): uniform Catmull-Rom at 3 m misses badly (it is only C1:
//     its curvature jumps at every knot), so the centreline IS the clothoid
//     blend — straights, spirals and arcs, given exactly — and the LUT is
//     sampled from that exact geometry with its exact curvature, never
//     re-splined. checkSpline() keeps the Catmull-Rom measurement on record;
//   - deterministic: a recorded seed and a versioned output.
//
// Act I (design doc §3): 0–250 m of track (arc length along the ice), grade
// 5° → 7° (linear, which gives the approved 26 m drop), width 28 → 22 m (the
// funnel narrowing into Act II).
//
// Pure: the speed profile runs the sim, but nothing here changes it.

import { SIM_DT } from "../sim/params.ts";
import type { Params } from "../sim/params.ts";
import { createState, step } from "../sim/solver.ts";
import { NEUTRAL_INPUT } from "../sim/types.ts";
import type { Surface } from "../sim/surface.ts";
import { buildCorridor } from "./serac-corridor.ts";
import type { ControlPoint, Corridor, LutSample } from "./serac-corridor.ts";
import { setupParams } from "./setups.ts";
import { downhillParams, RACE_ROCKER } from "./serac.ts";

export const ACT1_SCHEMA = "serac-track/1";
export const ACT1_GENERATOR = "serac-act1-gen/1";
const DEG = Math.PI / 180;

/** The approved and locked numbers the generator works inside. */
export const ACT1 = Object.freeze({
  length: 250,             // m of track, along the ice
  gradeFrom: 5 * DEG, gradeTo: 7 * DEG,
  widthFrom: 28, widthTo: 22,
  rMin: 30, rMax: 43,      // locked D3/D1 band, horizontal m
  bankMax: 10 * DEG,
  launchMin: 10,           // m: no turn before this
  launchSpeed: 5,          // m/s: nor before the local speed reaches this
  turnDeg: [15, 35] as const,     // heading change per turn, degrees (generator choice)
  straight: [12, 30] as const,    // m between turns (generator choice)
  headingMax: 30 * DEG,    // the line never points more than this off the fall line
  cap: 18,                 // m/s, provisional (owner D1): gate (b) is also read here
  spiral: 8,               // m: each clothoid, or half the turn if that is shorter (generator choice)
  splineTolerance: 0.005,  // the owner's 0.5% radius-deviation rule for Catmull-Rom
});

/** Grade at track position s, rad, positive downhill. */
export const gradeAt = (s: number): number =>
  ACT1.gradeFrom + (ACT1.gradeTo - ACT1.gradeFrom) * Math.min(1, Math.max(0, s / ACT1.length));

/**
 * The straight Act I fall line as a sim Surface, in intrinsic coordinates
 * (x down the ice): downhill along +x at gradeAt(x). Its curvature is stated,
 * as sim/surface.ts requires: d · ∂G/∂d, here −dx² sec²θ θ'.
 */
export function fallLineSurface(): Surface {
  const dTheta = (ACT1.gradeTo - ACT1.gradeFrom) / ACT1.length;
  return {
    gradient: (q) => ({ x: -Math.tan(gradeAt(q.x)), y: 0 }),
    normalCurvature: (q, d) => {
      const inside = q.x > 0 && q.x < ACT1.length;
      const c = Math.cos(gradeAt(q.x));
      return inside ? -d.x * d.x * dTheta / (c * c) : 0;
    },
  };
}

export interface SpeedProfile {
  setup: string; mode: "glide" | "pump";
  /** Speed, m/s, at each whole metre of track from 0 to ACT1.length. */
  v: number[];
}

/**
 * Speed down Act I's fall line, measured in the sim (race params): from exact
 * rest with one explicit push, then gliding ("glide"), or with a push tapped
 * every 0.6 s while under the cap ("pump"). Straight, so it is an upper bound
 * on a turning run's speed at the same place; the turn floor reads the slowest
 * glide of the two setups.
 */
export function speedProfile(setup: "simulation" | "explorer", mode: "glide" | "pump"): SpeedProfile {
  const p: Params = downhillParams(setupParams(setup));
  const surface = fallLineSurface();
  const s = createState(p, 0, 0);
  const v: number[] = [0];
  for (let k = 0; k < 120 * 120 && v.length <= ACT1.length; k++) {
    const sp = Math.hypot(s.vel.x, s.vel.y);
    const push = k < 12 || (mode === "pump" && sp < ACT1.cap && k % 72 < 6);
    step(s, { ...NEUTRAL_INPUT, knee: 0.6, weight: 0.5, push }, p, SIM_DT, [], undefined, surface);
    while (v.length <= ACT1.length && s.pos.x >= v.length) v.push(Math.hypot(s.vel.x, s.vel.y));
  }
  return { setup, mode, v };
}

/** Linear read of a per-metre profile at s, m/s. */
export const speedAt = (prof: readonly number[], s: number): number => {
  const i = Math.max(0, Math.min(prof.length - 2, Math.floor(s)));
  return prof[i] + (prof[i + 1] - prof[i]) * Math.min(1, Math.max(0, s - i));
};

/**
 * The D2b balanced bank for horizontal radius r at speed v: β = φ − asin(ρ cos β / r),
 * tan φ = v² / (g r). Solved by bisection on [−π/4, π/4] (the right side minus
 * β falls monotonically there for r ≥ ρ). NaN where r < ρ.
 */
export function balancedBank(v: number, r: number, rho: number, g: number): number {
  if (!(r >= rho)) return NaN;
  const phi = Math.atan2(v * v, g * r);
  const f = (b: number) => b - phi + Math.asin(Math.min(1, rho * Math.cos(b) / r));
  let lo = -Math.PI / 4, hi = Math.PI / 4;
  for (let it = 0; it < 200; it++) {
    const m = (lo + hi) / 2;
    if (f(m) > 0) hi = m; else lo = m;
  }
  return (lo + hi) / 2;
}

/** Curvature in the ice's own plane, 1/m: the sim's plane is the ice unrolled, so horizontal r reads r / cos β (§6.8). */
export const iceCurvature = (kappa: number, bank: number): number => kappa * Math.cos(bank);

/** The bank the track is built with: the balanced bank, never off-camber, never past 10°. */
export const trackBank = (v: number, r: number, rho: number, g: number): number =>
  Math.min(ACT1.bankMax, Math.max(0, balancedBank(v, r, rho, g)));

// ── the planform ────────────────────────────────────────────────────────────

/** Deterministic PRNG (mulberry32): the seed is the whole of the randomness. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One element of the centreline, in horizontal arc length: curvature linear from k0 to k1. */
export interface Piece { kind: "straight" | "spiral-in" | "arc" | "spiral-out"; from: number; to: number; k0: number; k1: number; turn: number }

export interface TurnSpec {
  index: number;
  /** +1 left, −1 right. */
  side: number;
  /** Horizontal radius, m. */
  radius: number;
  /** Heading change, degrees. */
  degrees: number;
  /** Clothoid length each side, m (0: none). */
  spiral: number;
}

export interface Design {
  seed: number;
  spiral: number;
  pieces: Piece[];
  turns: TurnSpec[];
  /** Horizontal length the 250 m of track needs, m. */
  horizontal: number;
}

/**
 * Lay out Act I from a seed. Horizontal arc length h; the track's own s (along
 * the ice) is h / cos(grade) integrated. A turn may start only where s ≥ the
 * launch point; the last turn must leave room for a straight before the end.
 */
export function design(seed: number, launchAt: number, spiralMax: number): Design {
  const rand = rng(seed);
  const pick = (lo: number, hi: number, stepSize: number) => lo + stepSize * Math.floor(rand() * ((hi - lo) / stepSize + 1));
  const sOf = (h: number) => trackS(h);
  const hEnd = horizontalFor(ACT1.length);
  const pieces: Piece[] = [], turns: TurnSpec[] = [];
  let h = horizontalFor(launchAt), heading = 0, side = rand() < 0.5 ? 1 : -1;
  pieces.push({ kind: "straight", from: 0, to: h, k0: 0, k1: 0, turn: -1 });
  for (;;) {
    const radius = pick(ACT1.rMin, ACT1.rMax, 0.5);
    let degrees = pick(ACT1.turnDeg[0], ACT1.turnDeg[1], 1);
    // Steer back toward the fall line rather than past the heading limit.
    if (Math.abs(heading + side * degrees * DEG) > ACT1.headingMax) side = -side;
    if (Math.abs(heading + side * degrees * DEG) > ACT1.headingMax) degrees = Math.max(ACT1.turnDeg[0], Math.floor((ACT1.headingMax - Math.abs(heading)) / DEG));
    const turnRad = degrees * DEG, k = side / radius;
    // A clothoid of length L turns L / (2r) on each side; the arc does the rest.
    const spiral = Math.min(spiralMax, 0.5 * radius * turnRad);
    const arcLen = radius * turnRad - spiral;
    const turnLen = arcLen + 2 * spiral, gap = pick(ACT1.straight[0], ACT1.straight[1], 1);
    if (h + turnLen + ACT1.straight[0] > hEnd) break;
    const index = turns.length;
    if (spiral > 0) pieces.push({ kind: "spiral-in", from: h, to: h + spiral, k0: 0, k1: k, turn: index });
    pieces.push({ kind: "arc", from: h + spiral, to: h + spiral + arcLen, k0: k, k1: k, turn: index });
    if (spiral > 0) pieces.push({ kind: "spiral-out", from: h + spiral + arcLen, to: h + turnLen, k0: k, k1: 0, turn: index });
    turns.push({ index, side, radius, degrees, spiral });
    h += turnLen; heading += side * turnRad; side = -side;
    const next = Math.min(h + gap, hEnd);
    pieces.push({ kind: "straight", from: h, to: next, k0: 0, k1: 0, turn: -1 });
    h = next;
    if (h >= hEnd || sOf(h) >= ACT1.length - ACT1.straight[0]) break;
  }
  if (h < hEnd) pieces.push({ kind: "straight", from: h, to: hEnd, k0: 0, k1: 0, turn: -1 });
  return { seed, spiral: spiralMax, pieces, turns, horizontal: hEnd };
}

/** Design curvature at horizontal arc length h, 1/m. */
export function curvatureAt(d: Design, h: number): number {
  for (const pc of d.pieces) if (h >= pc.from && h <= pc.to) {
    const u = pc.to > pc.from ? (h - pc.from) / (pc.to - pc.from) : 0;
    return pc.k0 + (pc.k1 - pc.k0) * u;
  }
  return 0;
}

// Track s (along the ice) against horizontal h: ds = dh / cos(grade(s)).
const H_STEP = 0.01;
let sTable: number[] | undefined;
function table(): number[] {
  if (sTable) return sTable;
  const t = [0];
  let s = 0;
  for (let i = 1; s < ACT1.length + 20; i++) { s += H_STEP / Math.cos(gradeAt(s)); t.push(s); }
  return (sTable = t);
}
/** Track s at horizontal h, m. */
export function trackS(h: number): number {
  const t = table(), i = Math.min(t.length - 2, Math.max(0, Math.floor(h / H_STEP)));
  return t[i] + (t[i + 1] - t[i]) * (h / H_STEP - i);
}
/** Horizontal h at track s, m. */
export function horizontalFor(s: number): number {
  const t = table();
  let lo = 0, hi = t.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (t[m] <= s) lo = m; else hi = m; }
  return (lo + (s - t[lo]) / (t[hi] - t[lo])) * H_STEP;
}

export interface DenseSample { h: number; s: number; x: number; y: number; z: number; heading: number; kappa: number }

/** The exact centreline, integrated at 1 cm (midpoint heading), x down the fall line, y left. */
export function centreline(d: Design): DenseSample[] {
  const out: DenseSample[] = [];
  let x = 0, y = 0, z = 0, psi = 0;
  const n = Math.ceil(d.horizontal / H_STEP);
  for (let i = 0; i <= n; i++) {
    const h = Math.min(i * H_STEP, d.horizontal), s = trackS(h);
    out.push({ h, s, x, y, z, heading: psi, kappa: curvatureAt(d, h) });
    const dh = Math.min(H_STEP, d.horizontal - h);
    if (dh <= 0) break;
    const kMid = curvatureAt(d, h + dh / 2), psiMid = psi + kMid * dh / 2;
    x += Math.cos(psiMid) * dh; y += Math.sin(psiMid) * dh;
    z -= Math.tan(gradeAt(trackS(h + dh / 2))) * dh;
    psi += kMid * dh;
  }
  return out;
}

/** Control points every `spacing` m of track s (and the end), read off the exact centreline. */
export function controlPoints(dense: readonly DenseSample[], spacing: number): ControlPoint[] {
  const pts: ControlPoint[] = [];
  const end = dense[dense.length - 1].s;
  let j = 0;
  for (let target = 0; ; target = Math.min(end, target + spacing)) {
    while (j < dense.length - 2 && dense[j + 1].s < target) j++;
    const a = dense[j], b = dense[j + 1], u = b.s > a.s ? Math.min(1, Math.max(0, (target - a.s) / (b.s - a.s))) : 0;
    pts.push({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u });
    if (target >= end) break;
  }
  return pts;
}

/**
 * The LUT sampled from the exact centreline at `spacing` m of track s: position
 * and heading interpolated from the 1 cm integration, curvature exact from the
 * design. A Corridor, so the gate (d) audit reads it unchanged.
 */
export function exactCorridor(d: Design, dense: readonly DenseSample[], spacing = 0.5): Corridor {
  const lut: LutSample[] = [];
  const end = dense[dense.length - 1].s;
  let j = 0;
  for (let k = 0; k * spacing <= end + 1e-9; k++) {
    const target = Math.min(k * spacing, end);
    while (j < dense.length - 2 && dense[j + 1].s < target) j++;
    const a = dense[j], b = dense[j + 1], u = b.s > a.s ? Math.min(1, Math.max(0, (target - a.s) / (b.s - a.s))) : 0;
    const h = a.h + (b.h - a.h) * u, psi = a.heading + (b.heading - a.heading) * u;
    const piece = d.pieces.findIndex((pc) => h >= pc.from && h <= pc.to);
    const pc = d.pieces[Math.max(0, piece)];
    lut.push({
      s: target, x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u,
      hx: Math.cos(psi), hy: Math.sin(psi), kappa: curvatureAt(d, h), grade: gradeAt(target),
      seg: Math.max(0, piece), t: pc.to > pc.from ? (h - pc.from) / (pc.to - pc.from) : 0,
    });
  }
  return { points: [], length: end, spacing, lut };
}

export interface SplineCheck {
  /** Per turn: worst |r_LUT − r| / r over the arc body, and how far the LUT dips under r anywhere in the turn. */
  turns: Array<{ index: number; radius: number; arcDeviation: number; dip: number; lutMinRadius: number }>;
  worst: number;
}

/** How faithfully the Catmull-Rom corridor through the control points reproduces each turn's radius. */
export function checkSpline(d: Design, c: Corridor): SplineCheck {
  const turns = d.turns.map((t) => {
    const pcs = d.pieces.filter((p) => p.turn === t.index);
    const arc = pcs.find((p) => p.kind === "arc")!;
    const from = trackS(pcs[0].from), to = trackS(pcs[pcs.length - 1].to);
    const a0 = trackS(arc.from), a1 = trackS(arc.to);
    let arcDeviation = 0, lutMinRadius = Infinity;
    for (const smp of c.lut) {
      if (smp.s < from - 1 || smp.s > to + 1) continue;
      const r = Math.abs(smp.kappa) > 1e-12 ? 1 / Math.abs(smp.kappa) : Infinity;
      lutMinRadius = Math.min(lutMinRadius, r);
      if (smp.s >= a0 && smp.s <= a1) arcDeviation = Math.max(arcDeviation, Math.abs(r - t.radius) / t.radius);
    }
    return { index: t.index, radius: t.radius, arcDeviation, dip: Math.max(0, (t.radius - lutMinRadius) / t.radius), lutMinRadius };
  });
  return { turns, worst: Math.max(0, ...turns.map((t) => Math.max(t.arcDeviation, t.dip))) };
}

export interface TrackSample {
  s: number; x: number; y: number; z: number; hx: number; hy: number;
  /** Horizontal curvature, 1/m (+ left), from the LUT. */
  kappa: number;
  /** Curvature in the ice's own plane (the sim's unrolled radius r / cos β), 1/m. */
  kappaIce: number;
  grade: number; bank: number; widthLeft: number; widthRight: number;
}

export interface TurnRow {
  index: number; side: "left" | "right"; radius: number; degrees: number;
  /** Track s where the turn starts (curvature leaves zero) and ends, m; its length along the track, m. */
  from: number; to: number; arcLength: number;
  /** Measured straight-line entry speed at `from`: glide (slowest setup) and pumping (fastest), m/s. */
  entryGlide: number; entryPump: number;
  /** The bank built: the balanced bank at the pumping entry speed, clamped to [0°, 10°], degrees. */
  bank: number;
  /** Gate (b): the balanced bank at the cap and at the glide entry, before clamping, degrees. */
  bankAtCap: number; bankAtGlide: number;
  /**
   * The balanced body lean against the ice at the pumping entry on the built
   * bank, φ − β, degrees (the T4 model). Not the blade's tilt: in the sim the
   * blade tilts far past the body (angulation; D3 measured 40–50° in this band).
   */
  lean: number;
}

export interface Act1Track {
  schema: string; generator: string; seed: number; version: string;
  params: { rocker: number; gravity: number; spiral: number; lutSpacing: number };
  /** How the centreline is represented, and the Catmull-Rom measurement that decided it. */
  representation: "clothoid-blend";
  splineCheck: { method: "catmull-rom"; controlSpacing: number; lineArcWorst: number; clothoidWorst: number; tolerance: number };
  launchAt: number;
  turns: TurnRow[];
  /** The exact centreline: horizontal arc length, curvature linear from k0 to k1 along each piece. */
  pieces: Piece[];
  lut: TrackSample[];
}

export interface Generated {
  track: Act1Track;
  design: Design;
  corridor: Corridor;
  /** Catmull-Rom at the control spacing, on this design and on its line-and-arc twin. */
  spline: SplineCheck;
  splineLineArc: SplineCheck;
  profiles: SpeedProfile[];
}

/** The whole pipeline for one seed. */
export function generateAct1(seed: number, spiral: number = ACT1.spiral, controlSpacing = 3, profiles?: SpeedProfile[]): Generated {
  const prof = profiles ?? [
    speedProfile("simulation", "glide"), speedProfile("explorer", "glide"),
    speedProfile("simulation", "pump"), speedProfile("explorer", "pump"),
  ];
  const glide = prof.filter((p) => p.mode === "glide"), pump = prof.filter((p) => p.mode === "pump");
  const vGlide = (s: number) => Math.min(...glide.map((p) => speedAt(p.v, s)));
  const vPump = (s: number) => Math.max(...pump.map((p) => speedAt(p.v, s)));
  // The launch point: the later of 10 m and where the slowest glide reaches 5 m/s.
  let launchAt = ACT1.launchMin;
  while (vGlide(launchAt) < ACT1.launchSpeed && launchAt < ACT1.length) launchAt += 0.5;
  const d = design(seed, launchAt, spiral);
  const dense = centreline(d);
  // The owner's rule, measured: Catmull-Rom through control points every 3 m, on this design and on its line-and-arc twin.
  const spline = checkSpline(d, buildCorridor(controlPoints(dense, controlSpacing), 0.5));
  const twin = design(seed, launchAt, 0);
  const splineLineArc = checkSpline(twin, buildCorridor(controlPoints(centreline(twin), controlSpacing), 0.5));
  const corridor = exactCorridor(d, dense, 0.5);
  const p = downhillParams(setupParams("simulation"));
  const rho = RACE_ROCKER, g = p.gravity;
  const turns: TurnRow[] = d.turns.map((t) => {
    const pcs = d.pieces.filter((pc) => pc.turn === t.index);
    const from = trackS(pcs[0].from), to = trackS(pcs[pcs.length - 1].to);
    const entryGlide = vGlide(from), entryPump = vPump(from);
    const bank = trackBank(entryPump, t.radius, rho, g);
    const lean = Math.atan2(entryPump * entryPump, g * t.radius) - bank;
    return {
      index: t.index, side: t.side > 0 ? "left" : "right", radius: t.radius, degrees: t.degrees,
      from, to, arcLength: to - from, entryGlide, entryPump, bank: bank / DEG,
      bankAtCap: balancedBank(ACT1.cap, t.radius, rho, g) / DEG, bankAtGlide: balancedBank(entryGlide, t.radius, rho, g) / DEG,
      lean: lean / DEG,
    };
  });
  const bankAt = (s: number, kappa: number): number => {
    const row = turns.find((t) => s >= t.from && s <= t.to);
    if (!row || Math.abs(kappa) < 1e-9) return 0;
    // Through a clothoid the bank follows the curvature up to the turn's own.
    return row.bank * DEG * Math.min(1, Math.abs(kappa) * row.radius);
  };
  const lut: TrackSample[] = corridor.lut.map((smp) => {
    const bank = bankAt(smp.s, smp.kappa), w = ACT1.widthFrom + (ACT1.widthTo - ACT1.widthFrom) * Math.min(1, smp.s / ACT1.length);
    return {
      s: smp.s, x: smp.x, y: smp.y, z: smp.z, hx: smp.hx, hy: smp.hy, kappa: smp.kappa,
      kappaIce: iceCurvature(smp.kappa, bank), grade: smp.grade, bank, widthLeft: w / 2, widthRight: w / 2,
    };
  });
  return {
    track: {
      schema: ACT1_SCHEMA, generator: ACT1_GENERATOR, seed, version: "act1-v1",
      params: { rocker: rho, gravity: g, spiral, lutSpacing: 0.5 },
      representation: "clothoid-blend",
      splineCheck: { method: "catmull-rom", controlSpacing, lineArcWorst: splineLineArc.worst, clothoidWorst: spline.worst, tolerance: ACT1.splineTolerance },
      launchAt, turns, pieces: d.pieces, lut,
    },
    design: d, corridor, spline, splineLineArc, profiles: prof,
  };
}

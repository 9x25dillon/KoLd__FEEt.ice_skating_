// tools/ice-lab/game/serac-corridor.ts — the Serac Descent corridor (T3) and
// the turn physics its gates read (T4). Pure functions only: nothing here
// touches the solver.
//
// The corridor is a uniform cubic Catmull-Rom spline through world control
// points (x, y horizontal, z elevation; design doc §6.1), resampled into a
// lookup table at 0.5 m of ARC LENGTH. The arc length is integrated with
// 8-point Gauss-Legendre per segment, bisected until two levels agree to 1e-9 m,
// and each LUT sample is placed by Newton iteration on that arc length.
//
// No Act I planform exists yet: the approved Five Acts (§3) give each act's
// length, grade, width and drop, and no turns. This file is the machinery;
// the track data is the owner's to approve.

export interface ControlPoint { x: number; y: number; z: number }

export interface LutSample {
  /** Arc length from the start, m (3D, along the surface). */
  s: number;
  x: number; y: number; z: number;
  /** Unit horizontal heading. */
  hx: number; hy: number;
  /** Signed horizontal curvature, 1/m (+ = turning left). */
  kappa: number;
  /** Grade, rad, positive downhill. */
  grade: number;
  /** Spline segment and local parameter the sample sits at. */
  seg: number; t: number;
}

export interface Corridor {
  points: readonly ControlPoint[];
  /** Total arc length, m, from the reference integration. */
  length: number;
  spacing: number;
  lut: LutSample[];
}

// ── the spline ─────────────────────────────────────────────────────────────

type V3 = [number, number, number];

/** Segment i runs P[i] -> P[i+1]; the ends are extended by reflection. */
function segmentPoints(pts: readonly ControlPoint[], i: number): [V3, V3, V3, V3] {
  const at = (k: number): V3 => {
    if (k < 0) { const a = pts[0], b = pts[1]; return [2 * a.x - b.x, 2 * a.y - b.y, 2 * a.z - b.z]; }
    if (k >= pts.length) {
      const a = pts[pts.length - 1], b = pts[pts.length - 2];
      return [2 * a.x - b.x, 2 * a.y - b.y, 2 * a.z - b.z];
    }
    return [pts[k].x, pts[k].y, pts[k].z];
  };
  return [at(i - 1), at(i), at(i + 1), at(i + 2)];
}

/** Position and first two derivatives of segment i at local t in [0, 1]. */
function evalSeg(pts: readonly ControlPoint[], i: number, t: number): { p: V3; d1: V3; d2: V3 } {
  const [p0, p1, p2, p3] = segmentPoints(pts, i);
  const p: V3 = [0, 0, 0], d1: V3 = [0, 0, 0], d2: V3 = [0, 0, 0];
  const t2 = t * t, t3 = t2 * t;
  for (let c = 0; c < 3; c++) {
    const a = -p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c];
    const b = 2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c];
    const e = -p0[c] + p2[c];
    const f = 2 * p1[c];
    p[c] = 0.5 * (a * t3 + b * t2 + e * t + f);
    d1[c] = 0.5 * (3 * a * t2 + 2 * b * t + e);
    d2[c] = 0.5 * (6 * a * t + 2 * b);
  }
  return { p, d1, d2 };
}

const speedAt = (pts: readonly ControlPoint[], i: number, t: number): number => {
  const { d1 } = evalSeg(pts, i, t);
  return Math.hypot(d1[0], d1[1], d1[2]);
};

// 8-point Gauss-Legendre on [-1, 1].
const GL_X = [-0.9602898564975363, -0.7966664774136267, -0.5255324099163290, -0.1834346424956498,
  0.1834346424956498, 0.5255324099163290, 0.7966664774136267, 0.9602898564975363];
const GL_W = [0.1012285362903763, 0.2223810344533745, 0.3137066458778873, 0.3626837833783620,
  0.3626837833783620, 0.3137066458778873, 0.2223810344533745, 0.1012285362903763];

function gl(pts: readonly ControlPoint[], i: number, a: number, b: number): number {
  const h = (b - a) / 2, m = (a + b) / 2;
  let sum = 0;
  for (let k = 0; k < 8; k++) sum += GL_W[k] * speedAt(pts, i, m + h * GL_X[k]);
  return sum * h;
}

/** Arc length of segment i over local [a, b], m: Gauss-Legendre, bisected until two levels agree to 1e-9 m. */
export function segmentArc(pts: readonly ControlPoint[], i: number, a = 0, b = 1, depth = 0): number {
  const whole = gl(pts, i, a, b);
  const m = (a + b) / 2;
  const halves = gl(pts, i, a, m) + gl(pts, i, m, b);
  if (Math.abs(whole - halves) < 1e-9 || depth > 20) return halves;
  return segmentArc(pts, i, a, m, depth + 1) + segmentArc(pts, i, m, b, depth + 1);
}

/** Local t on segment i whose arc from 0 is `target`, m (Newton, guarded by bisection). */
function invertArc(pts: readonly ControlPoint[], i: number, target: number, segLen: number): number {
  let lo = 0, hi = 1, t = Math.min(1, Math.max(0, target / segLen));
  for (let it = 0; it < 50; it++) {
    const f = segmentArc(pts, i, 0, t) - target;
    if (Math.abs(f) < 1e-10) break;
    if (f > 0) hi = t; else lo = t;
    const step = f / Math.max(speedAt(pts, i, t), 1e-12);
    let next = t - step;
    if (!(next > lo && next < hi)) next = (lo + hi) / 2;
    t = next;
  }
  return t;
}

function sampleAt(pts: readonly ControlPoint[], i: number, t: number, s: number): LutSample {
  const { p, d1, d2 } = evalSeg(pts, i, t);
  const hx0 = d1[0], hy0 = d1[1], hlen = Math.hypot(hx0, hy0);
  // Horizontal (plan-view) curvature of the projected curve.
  const kappa = (d1[0] * d2[1] - d1[1] * d2[0]) / Math.pow(Math.max(hlen, 1e-12), 3);
  return { s, x: p[0], y: p[1], z: p[2], hx: hx0 / hlen, hy: hy0 / hlen, kappa, grade: Math.atan2(-d1[2], hlen), seg: i, t };
}

/** Build the corridor and its LUT at `spacing` m of arc length (0.5 m by the doc, §6.1). */
export function buildCorridor(points: readonly ControlPoint[], spacing = 0.5): Corridor {
  if (points.length < 2) throw new Error("a corridor needs at least two control points");
  const segLen = Array.from({ length: points.length - 1 }, (_, i) => segmentArc(points, i));
  const length = segLen.reduce((a, b) => a + b, 0);
  const lut: LutSample[] = [];
  let seg = 0, segStart = 0;
  const n = Math.floor(length / spacing + 1e-9);
  for (let k = 0; k <= n; k++) {
    const s = k * spacing;
    while (seg < segLen.length - 1 && s > segStart + segLen[seg]) { segStart += segLen[seg]; seg++; }
    lut.push(sampleAt(points, seg, invertArc(points, seg, Math.min(s - segStart, segLen[seg]), segLen[seg]), s));
  }
  return { points, length, spacing, lut };
}

// ── the LUT's own error, measured against the spline ────────────────────────

export interface LutError {
  /** Largest |chord between consecutive samples - spacing|, m. */
  maxChordDeficit: number;
  /** Largest |dense-chord arc length at a sample - its nominal s|, m (independent of the LUT's own integrator). */
  maxArcPlacement: number;
  /** Sum over the corridor of (spacing - chord): the length a polyline walk of the LUT loses, m. */
  polylineShortfall: number;
}

/** Re-measure every LUT sample against the spline: chord against spacing, and placement against the reference arc. */
export function lutError(c: Corridor): LutError {
  let maxChordDeficit = 0, polylineShortfall = 0;
  for (let k = 1; k < c.lut.length; k++) {
    const a = c.lut[k - 1], b = c.lut[k];
    const chord = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    maxChordDeficit = Math.max(maxChordDeficit, Math.abs(c.spacing - chord));
    polylineShortfall += c.spacing - chord;
  }
  // Placement, measured independently of the Gauss-Legendre/Newton path that
  // placed the samples: a dense chord sum (`dense` steps per segment, error
  // O(1/dense^2)) gives each sample's arc length from its own (seg, t).
  const dense = 4096;
  const denseArc = (i: number, t: number): number => {
    let len = 0, prev = evalSeg(c.points, i, 0).p;
    const steps = Math.max(1, Math.round(dense * t));
    for (let k = 1; k <= steps; k++) {
      const q = evalSeg(c.points, i, (t * k) / steps).p;
      len += Math.hypot(q[0] - prev[0], q[1] - prev[1], q[2] - prev[2]);
      prev = q;
    }
    return len;
  };
  const segDense = Array.from({ length: c.points.length - 1 }, (_, i) => denseArc(i, 1));
  const segStartDense = segDense.map((_, i) => segDense.slice(0, i).reduce((x, y) => x + y, 0));
  let maxArcPlacement = 0;
  for (const smp of c.lut)
    maxArcPlacement = Math.max(maxArcPlacement, Math.abs(segStartDense[smp.seg] + denseArc(smp.seg, smp.t) - smp.s));
  return { maxChordDeficit, maxArcPlacement, polylineShortfall };
}

// ── per-act radius audit (gate (d)) ─────────────────────────────────────────

export interface Act { name: string; from: number; to: number }
export interface SkidFeature { from: number; to: number; why: string }

export interface ActRadius {
  act: string;
  /** Tightest horizontal radius in the act, m, and where. */
  minRadius: number;
  at: number;
  /** ρ / sin(tilt_max): the tightest arc the race blade can carve at all, m. */
  carveLimit: number;
  /** Samples tighter than the carve limit that no skid feature covers. */
  violations: Array<{ s: number; radius: number }>;
}

/** Gate (d): every turn at least ρ / sin(tilt_max), or inside a tagged skid feature. */
export function auditRadii(c: Corridor, acts: readonly Act[], rho: number, tiltMax: number,
  skids: readonly SkidFeature[] = []): ActRadius[] {
  const carveLimit = rho / Math.sin(tiltMax);
  return acts.map(act => {
    let minRadius = Infinity, at = act.from;
    const violations: Array<{ s: number; radius: number }> = [];
    for (const smp of c.lut) {
      if (smp.s < act.from || smp.s > act.to) continue;
      const r = Math.abs(smp.kappa) > 1e-12 ? 1 / Math.abs(smp.kappa) : Infinity;
      if (r < minRadius) { minRadius = r; at = smp.s; }
      if (r < carveLimit && !skids.some(f => smp.s >= f.from && smp.s <= f.to)) violations.push({ s: smp.s, radius: r });
    }
    return { act: act.name, minRadius, at, carveLimit, violations };
  });
}

// ── T4: turn physics at speed (gates (a) and (b)) ───────────────────────────
//
// A balanced carve of radius r at speed v leans φ from vertical with
// tan φ = v² / (g r). The race blade carves r = ρ / sin(τ), τ its tilt
// against the ICE. On a surface banked β into the turn, τ = φ - β. So the
// bank that makes the blade's own arc the turn is
//
//   β = φ - asin(ρ / r)        (needs r ≥ ρ)
//
// On flat ice (β = 0) a balanced carve exists only where cos φ = g ρ / v²:
// one radius per speed, ρ / sin φ, and none at all below sqrt(g ρ).

/** Lean from vertical that balances radius r at speed v, rad. */
export const balanceLean = (v: number, r: number, g: number): number => Math.atan2(v * v, g * r);

/** Bank into the turn that lets the race blade carve radius r balanced at speed v, rad (NaN if r < ρ). */
export function requiredBank(v: number, r: number, rho: number, g: number): number {
  if (r < rho) return NaN;
  return balanceLean(v, r, g) - Math.asin(rho / r);
}

/** The one radius a flat, balanced carve takes at speed v, m (Infinity below sqrt(g ρ)). */
export function flatBalancedRadius(v: number, rho: number, g: number): number {
  const c = g * rho / (v * v);
  if (c >= 1) return Infinity;
  return rho / Math.sin(Math.acos(c));
}

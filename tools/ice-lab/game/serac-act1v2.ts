// tools/ice-lab/game/serac-act1v2.ts — Act I v2, generated (owner response 2026-12-22).
//
// v1 (game/serac-act1.ts) is quarantined evidence; this is a fresh generator,
// not an edit of it. What changed, and why:
//   - Deterministic on every Node build. All trigonometry is sim/math.ts (pure
//     JS on exact IEEE operations); no Math.sin/cos/tan/atan2/asin/hypot. v1's
//     bytes came from CachyOS Node's libm and do not regenerate on the official
//     build CI runs.
//   - The planform lives in the ice's own plane: the sim's intrinsic
//     coordinates on the Act I fall-line surface (x down the ice, y across).
//     The track's s is arc length in that plane, the same s the sim skates, and
//     a turn's radius is its radius on the ice (with every bank 0° this is also
//     the "unrolled" radius of the D1 rule). Each turn's horizontal radius is
//     reported beside it and held in the band too. v1 took the grade from track
//     s and treated the path as pointing down the fall line even 30° off it,
//     which a skater on the real slope does not get.
//   - The owner's v2 requirements: turn 0 at radius 32–35 m, starting late
//     enough to be entered at ≥ 6 m/s in a measured turning run; every other
//     turn entered at ≥ 5.5 m/s; the launch straight may run to 40 m. The
//     turning audit (game/serac-pilot.ts) measures those; this file only lays
//     the line out.
//   - Owner-approved provisional constraints (2026-12-22): heading change
//     15–35° a turn, straights 12–30 m, spirals ≤ 8 m, the line within 30° of
//     the fall line.
//
// The surface: Act I's fall line, grade 5° → 7° linear over 250 m of fall line,
// the same surface v1's speed profiles were measured on. A track of 250 m that
// turns covers less fall line than that, so it ends before the 7° point and
// drops less than 26 m; the drop is measured and reported, not assumed.

import { createHash } from "node:crypto";
import { SIM_DT } from "../sim/params.ts";
import type { Params } from "../sim/params.ts";
import { createState, step } from "../sim/solver.ts";
import { NEUTRAL_INPUT } from "../sim/types.ts";
import type { Surface } from "../sim/surface.ts";
import { asin, atan2, cos, sin, tan } from "../sim/math.ts";
import { setupParams } from "./setups.ts";
import { downhillParams, RACE_ROCKER } from "./serac.ts";
import { rng } from "./serac-act1.ts";

export const ACT1V2_SCHEMA = "serac-track/2";
export const ACT1V2_GENERATOR = "serac-act1-gen/2";
export const ACT1V2_VERSION = "act1-v2";
const DEG = Math.PI / 180;

/** Every number the generator works inside, by provenance. Its hash is the constraint hash. */
export const ACT1V2 = Object.freeze({
  approved: Object.freeze({          // design doc §3, D1, the D3 lock
    length: 250, gradeFrom: 5, gradeTo: 7, fallLine: 250, widthFrom: 28, widthTo: 22,
    rMin: 30, rMax: 43, bankMax: 10, launchMin: 10, launchSpeed: 5, rocker: RACE_ROCKER, cap: 18,
  }),
  ownerProvisional: Object.freeze({  // owner response 2026-12-22, provisional
    turnDeg: [15, 35], straight: [12, 30], spiralMax: 8, headingMax: 30, launchStraightMax: 40,
  }),
  ownerV2: Object.freeze({           // owner response 2026-12-22, Act I v2 requirements
    turn0Radius: [32, 35], turn0Entry: 6, laterEntry: 5.5, validatedTilt: 48,
  }),
  generator: Object.freeze({         // my choices, not approved numbers
    turn0EntryTarget: 6.5,           // m/s: straight glide at turn 0's start; the turning audit must still read ≥ 6
    radiusStep: 0.5, degreeStep: 1, straightStep: 1, gridStep: 0.5, lutSpacing: 0.5, dense: 0.01,
  }),
});

export const constraintHash = (): string => createHash("sha256").update(JSON.stringify(ACT1V2)).digest("hex");

const A = ACT1V2.approved, P = ACT1V2.ownerProvisional, V2 = ACT1V2.ownerV2, GEN = ACT1V2.generator;
const DTHETA = (A.gradeTo - A.gradeFrom) * DEG / A.fallLine;

/** Grade at fall-line position x (intrinsic, m down the ice), rad. */
export const gradeAt = (x: number): number => A.gradeFrom * DEG + DTHETA * Math.min(A.fallLine, Math.max(0, x));

/** The Act I fall line as a sim Surface (intrinsic coordinates), curvature stated: −dx² θ' / cos²θ. */
export function act1Surface(): Surface {
  return {
    gradient: (q) => ({ x: -tan(gradeAt(q.x)), y: 0 }),
    normalCurvature: (q, d) => {
      if (!(q.x > 0 && q.x < A.fallLine)) return 0;
      const c = cos(gradeAt(q.x));
      return -d.x * d.x * DTHETA / (c * c);
    },
  };
}

export interface SpeedProfile { setup: string; mode: "glide" | "pump"; v: number[] }

/** Straight down the fall line from exact rest, one push, then glide or pump (a push every 0.6 s under the cap); speed per metre. */
export function speedProfile(setup: "simulation" | "explorer", mode: "glide" | "pump"): SpeedProfile {
  const p: Params = downhillParams(setupParams(setup));
  const surface = act1Surface();
  const s = createState(p, 0, 0);
  const v: number[] = [0];
  for (let k = 0; k < 120 * 120 && v.length <= A.length; k++) {
    const sp = Math.sqrt(s.vel.x * s.vel.x + s.vel.y * s.vel.y);
    const push = k < 12 || (mode === "pump" && sp < A.cap && k % 72 < 6);
    step(s, { ...NEUTRAL_INPUT, knee: 0.6, weight: 0.5, push }, p, SIM_DT, [], undefined, surface);
    while (v.length <= A.length && s.pos.x >= v.length) v.push(Math.sqrt(s.vel.x * s.vel.x + s.vel.y * s.vel.y));
  }
  return { setup, mode, v };
}

export const speedAt = (prof: readonly number[], x: number): number => {
  const i = Math.max(0, Math.min(prof.length - 2, Math.floor(x)));
  return prof[i] + (prof[i + 1] - prof[i]) * Math.min(1, Math.max(0, x - i));
};

/** D2b balanced bank, β = φ − asin(ρ cos β / r), tan φ = v² / (g r); bisection; NaN where r < ρ. */
export function balancedBank(v: number, r: number, rho: number, g: number): number {
  if (!(r >= rho)) return NaN;
  const phi = atan2(v * v, g * r);
  const f = (b: number) => b - phi + asin(Math.min(1, rho * cos(b) / r));
  let lo = -Math.PI / 4, hi = Math.PI / 4;
  for (let it = 0; it < 200; it++) { const m = (lo + hi) / 2; if (f(m) > 0) hi = m; else lo = m; }
  return (lo + hi) / 2;
}

export const trackBank = (v: number, r: number, rho: number, g: number): number =>
  Math.min(A.bankMax * DEG, Math.max(0, balancedBank(v, r, rho, g)));

/** One element of the centreline in track s: curvature (in the ice's plane) linear from k0 to k1. */
export interface Piece { kind: "straight" | "spiral-in" | "arc" | "spiral-out"; from: number; to: number; k0: number; k1: number; turn: number }
export interface TurnSpec { index: number; side: number; radius: number; degrees: number; spiral: number }
export interface Design { seed: number; turn0At: number; pieces: Piece[]; turns: TurnSpec[] }

/** Lay out the line from a seed, turn 0 starting at turn0At. */
export function design(seed: number, turn0At: number): Design {
  const rand = rng(seed);
  const pick = (lo: number, hi: number, st: number) => lo + st * Math.floor(rand() * ((hi - lo) / st + 1));
  const pieces: Piece[] = [], turns: TurnSpec[] = [];
  let s = turn0At, heading = 0, side = rand() < 0.5 ? 1 : -1;
  pieces.push({ kind: "straight", from: 0, to: s, k0: 0, k1: 0, turn: -1 });
  const hMax = P.headingMax * DEG;
  for (;;) {
    const first = turns.length === 0;
    const radius = first ? pick(V2.turn0Radius[0], V2.turn0Radius[1], GEN.radiusStep) : pick(A.rMin, A.rMax, GEN.radiusStep);
    let degrees = pick(P.turnDeg[0], P.turnDeg[1], GEN.degreeStep);
    if (Math.abs(heading + side * degrees * DEG) > hMax) side = -side;
    if (Math.abs(heading + side * degrees * DEG) > hMax) degrees = Math.max(P.turnDeg[0], Math.floor((hMax - Math.abs(heading)) / DEG + 1e-9));
    const turnRad = degrees * DEG, k = side / radius;
    const spiral = Math.min(P.spiralMax, 0.5 * radius * turnRad);
    const arcLen = radius * turnRad - spiral, turnLen = arcLen + 2 * spiral;
    const gap = pick(P.straight[0], P.straight[1], GEN.straightStep);
    if (s + turnLen + P.straight[0] > A.length) break;
    const index = turns.length;
    if (spiral > 0) pieces.push({ kind: "spiral-in", from: s, to: s + spiral, k0: 0, k1: k, turn: index });
    pieces.push({ kind: "arc", from: s + spiral, to: s + spiral + arcLen, k0: k, k1: k, turn: index });
    if (spiral > 0) pieces.push({ kind: "spiral-out", from: s + spiral + arcLen, to: s + turnLen, k0: k, k1: 0, turn: index });
    turns.push({ index, side, radius, degrees, spiral });
    s += turnLen; heading += side * turnRad; side = -side;
    const next = Math.min(s + gap, A.length);
    pieces.push({ kind: "straight", from: s, to: next, k0: 0, k1: 0, turn: -1 });
    s = next;
    if (s >= A.length - P.straight[0]) break;
  }
  if (s < A.length) pieces.push({ kind: "straight", from: s, to: A.length, k0: 0, k1: 0, turn: -1 });
  return { seed, turn0At, pieces, turns };
}

export function curvatureAt(d: Design, s: number): number {
  for (const pc of d.pieces) if (s >= pc.from && s <= pc.to) {
    const u = pc.to > pc.from ? (s - pc.from) / (pc.to - pc.from) : 0;
    return pc.k0 + (pc.k1 - pc.k0) * u;
  }
  return 0;
}

export interface DenseSample {
  s: number; x: number; y: number; z: number; heading: number;
  /** In the ice's plane (geodesic), 1/m, + left. */
  kappa: number;
  /** Of the line's horizontal projection, 1/m, + left. */
  kappaH: number;
  grade: number;
}

/** The exact centreline at 1 cm of s (midpoint rule), in the ice's plane, with height and horizontal curvature. */
export function centreline(d: Design): DenseSample[] {
  const n = Math.round(A.length / GEN.dense);
  const out: DenseSample[] = [];
  let x = 0, y = 0, z = 0, psi = 0;
  for (let i = 0; i <= n; i++) {
    const s = i * GEN.dense, kappa = curvatureAt(d, s), th = gradeAt(x);
    const ct = cos(th), st = sin(th), cp = cos(psi), sp = sin(psi);
    const thP = x > 0 && x < A.fallLine ? DTHETA : 0;
    const xh1 = ct * cp, y1 = sp, xh2 = -ct * kappa * sp - st * thP * cp * cp, y2 = kappa * cp;
    const m = xh1 * xh1 + y1 * y1;
    out.push({ s, x, y, z, heading: psi, kappa, kappaH: (xh1 * y2 - y1 * xh2) / (m * Math.sqrt(m)), grade: th });
    if (i === n) break;
    const kMid = curvatureAt(d, s + GEN.dense / 2), psiMid = psi + kMid * GEN.dense / 2;
    const cm = cos(psiMid), xMid = x + cm * GEN.dense / 2;
    x += cm * GEN.dense; y += sin(psiMid) * GEN.dense;
    z -= sin(gradeAt(xMid)) * cm * GEN.dense;
    psi += kMid * GEN.dense;
  }
  return out;
}

export interface TrackSample {
  s: number; x: number; y: number; z: number; hx: number; hy: number;
  kappa: number; kappaH: number; grade: number; bank: number; widthLeft: number; widthRight: number;
}

export interface TurnRow {
  index: number; side: "left" | "right";
  /** On the ice, m; and the tightest horizontal radius of the turn, m. */
  radius: number; radiusH: number;
  degrees: number; spiral: number;
  /** Track s where the turn starts and ends, and its length, m. */
  from: number; to: number; arcLength: number;
  /** Fall-line position at the turn's start, m. */
  fallLineAt: number;
  /** Bank built, degrees: the balanced bank at the straight-line pumping speed at fallLineAt (an upper bound), clamped to [0, 10]. */
  bank: number;
}

export interface Act1V2Track {
  schema: string; generator: string; version: string; seed: number; locked: false;
  constraintHash: string; constraints: typeof ACT1V2;
  coordinates: "ice-plane-intrinsic";
  representation: "clothoid-blend";
  launchAt: number; turn0At: number;
  turns: TurnRow[];
  pieces: Piece[];
  end: { s: number; x: number; y: number; drop: number; heading: number; grade: number };
  lut: TrackSample[];
}

export interface Generated2 { track: Act1V2Track; design: Design; dense: DenseSample[]; profiles: SpeedProfile[] }

export function act1Profiles(): SpeedProfile[] {
  return [speedProfile("simulation", "glide"), speedProfile("explorer", "glide"), speedProfile("simulation", "pump"), speedProfile("explorer", "pump")];
}

/** The whole pipeline for one seed. Throws (a STOP, not a relaxation) if turn 0 cannot start inside the 40 m launch straight. */
export function generateAct1v2(seed: number, profiles: SpeedProfile[] = act1Profiles()): Generated2 {
  const glide = profiles.filter((p) => p.mode === "glide"), pump = profiles.filter((p) => p.mode === "pump");
  const vGlide = (x: number) => Math.min(...glide.map((p) => speedAt(p.v, x)));
  const vPump = (x: number) => Math.max(...pump.map((p) => speedAt(p.v, x)));
  let launchAt = A.launchMin;
  while (vGlide(launchAt) < A.launchSpeed && launchAt < A.length) launchAt += GEN.gridStep;
  let turn0At = launchAt;
  while (vGlide(turn0At) < GEN.turn0EntryTarget && turn0At < A.length) turn0At += GEN.gridStep;
  if (turn0At > P.launchStraightMax) throw new Error(`STOP: turn 0 needs ${turn0At} m of launch straight, over the ${P.launchStraightMax} m allowed`);
  const d = design(seed, turn0At);
  const dense = centreline(d);
  const at = (s: number) => dense[Math.round(s / GEN.dense)];
  const p = downhillParams(setupParams("simulation"));
  const g = p.gravity, rho = A.rocker;
  const turns: TurnRow[] = d.turns.map((t) => {
    const pcs = d.pieces.filter((pc) => pc.turn === t.index);
    const from = pcs[0].from, to = pcs[pcs.length - 1].to;
    let kH = 0;
    for (let i = Math.round(from / GEN.dense); i <= Math.round(to / GEN.dense); i++) kH = Math.max(kH, Math.abs(dense[i].kappaH));
    const fallLineAt = at(from).x;
    return {
      index: t.index, side: t.side > 0 ? "left" : "right", radius: t.radius, radiusH: 1 / kH, degrees: t.degrees, spiral: t.spiral,
      from, to, arcLength: to - from, fallLineAt, bank: trackBank(vPump(fallLineAt), t.radius, rho, g) / DEG,
    };
  });
  const bankAt = (s: number, kappa: number): number => {
    const row = turns.find((t) => s >= t.from && s <= t.to);
    return !row || kappa === 0 ? 0 : row.bank * DEG * Math.min(1, Math.abs(kappa) * row.radius);
  };
  const lut: TrackSample[] = [];
  for (let k = 0; k * GEN.lutSpacing <= A.length; k++) {
    const q = dense[Math.round(k * GEN.lutSpacing / GEN.dense)];
    const w = A.widthFrom + (A.widthTo - A.widthFrom) * Math.min(1, q.s / A.length);
    lut.push({
      s: q.s, x: q.x, y: q.y, z: q.z, hx: cos(q.heading), hy: sin(q.heading), kappa: q.kappa, kappaH: q.kappaH,
      grade: q.grade, bank: bankAt(q.s, q.kappa), widthLeft: w / 2, widthRight: w / 2,
    });
  }
  const last = dense[dense.length - 1];
  return {
    track: {
      schema: ACT1V2_SCHEMA, generator: ACT1V2_GENERATOR, version: ACT1V2_VERSION, seed, locked: false,
      constraintHash: constraintHash(), constraints: ACT1V2, coordinates: "ice-plane-intrinsic", representation: "clothoid-blend",
      launchAt, turn0At, turns, pieces: d.pieces,
      end: { s: last.s, x: last.x, y: last.y, drop: -last.z, heading: last.heading / DEG, grade: last.grade / DEG },
      lut,
    },
    design: d, dense, profiles,
  };
}

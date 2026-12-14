// tools/ice-lab/game/carvefeel.ts — 30-second Figure-Eight Carving Feel Test
// and continuous physics-driven sensory feedback (audio, haptics, visual weight shift).
//
// Presentation & game-mode layer only: reads SkaterState / Params, never writes them.
// `sim/solver.ts` and `/39` replays stay untouched.
//
// Geometry sits dead-centre inside the rink (x in [-28, 28], y in [-10, 46]):
//   Start: (0, 0) heading +x
//   Stage 0: Lower lobe first half  — LFO CCW around (0,  6), radius 6 m, (0, 0) -> (0, 12)
//   Stage 1: Upper lobe full circle — RFO CW  around (0, 18), radius 6 m, (0, 12) -> (0, 12)
//   Stage 2: Lower lobe closing half — LFO CCW around (0,  6), radius 6 m, (0, 12) -> (0, 0)
// Total arc length is 2 * 2*pi*6 = 75.4 m (~19-24 s at 3.2-4.0 m/s), leaving clear ice
// margin >= 10 m from every board and fitting cleanly inside a 30-second feel test.

import { EDGE_CODE_NONE, REGIME, codeToString } from "../sim/types.ts";
import type { SkaterState } from "../sim/types.ts";
import { JUMP_PHASE } from "../sim/jump.ts";
import { supportSignal } from "../sim/support.ts";
import type { Params } from "../sim/params.ts";

export const CARVE_FEEL_SECONDS = 30;
export const CARVE_RADIUS = 6.0;
export const CARVE_CENTRES = [
  { x: 0, y: 6 },   // Lobe 0: LFO counter-clockwise (y in [0, 12])
  { x: 0, y: 18 },  // Lobe 1: RFO clockwise (y in [12, 24])
] as const;

const STAGES = [
  { lobe: 0, dir: 1, edge: "LFO", targetSweep: Math.PI, title: "Lobe 1 · Left outside edge (LFO)" },
  { lobe: 1, dir: -1, edge: "RFO", targetSweep: Math.PI * 2, title: "Lobe 2 · Shift right onto RFO" },
  { lobe: 0, dir: 1, edge: "LFO", targetSweep: Math.PI, title: "Closing arc · Shift left onto LFO" },
] as const;

const DEG = Math.PI / 180;
const RMS_ZERO = 1.5;

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
const smoothstep = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function wrapPi(a: number): number {
  let x = a;
  while (x > Math.PI) x -= 2 * Math.PI;
  while (x < -Math.PI) x += 2 * Math.PI;
  return x;
}

function angleOnLobe(x: number, y: number, lobe: number): number {
  const c = CARVE_CENTRES[lobe];
  return Math.atan2(y - c.y, x - c.x);
}

/** Distance in metres from (x, y) to the nearest point on either 6 m figure-eight circle. */
export function figureEightDeviation(x: number, y: number): number {
  const d0 = Math.abs(Math.hypot(x - CARVE_CENTRES[0].x, y - CARVE_CENTRES[0].y) - CARVE_RADIUS);
  const d1 = Math.abs(Math.hypot(x - CARVE_CENTRES[1].x, y - CARVE_CENTRES[1].y) - CARVE_RADIUS);
  return Math.min(d0, d1);
}

/** D4 Patch recommendation based on figure-eight RMS tracing deviation (open-decisions.md). */
export function patchTierRecommendation(rms: number): "Senior" | "Novice" | "Club" {
  if (rms < 0.35) return "Senior";
  if (rms <= 0.90) return "Novice";
  return "Club";
}

export interface CarveFeelSnapshot {
  readonly seconds: number;
  readonly elapsed: number;
  readonly stage: number;
  readonly lobe: number;
  readonly requiredEdge: string;
  readonly title: string;
  readonly hint: string;
  readonly progress: number;      // 0..1 across full figure-eight
  readonly rms: number;           // metres
  readonly edgeShare: number;     // 0..1 on required edge
  readonly cleanGripShare: number;// 0..1 unskidded ticks
  readonly falls: number;
  readonly score: number;         // 0..100
  readonly done: boolean;
  readonly completed: boolean;
  readonly recommendation: "Senior" | "Novice" | "Club";
  readonly guide: { readonly x: number; readonly y: number };
}

export class FigureEightChallenge {
  seconds = CARVE_FEEL_SECONDS;
  elapsed = 0;
  stage = 0;
  swept = 0;
  falls = 0;
  completed = false;
  private prevAngle: number;
  private wasFallen = false;
  private sq = 0;
  private samples = 0;
  private onEdge = 0;
  private cleanTicks = 0;
  private totalSwept = 0;

  constructor(s: SkaterState) {
    this.prevAngle = angleOnLobe(s.pos.x, s.pos.y, STAGES[0].lobe);
  }

  get done(): boolean {
    return this.completed || this.seconds <= 0;
  }

  /** Advance one simulation tick. Reads SkaterState; never writes it. */
  sample(s: SkaterState, dt: number): void {
    if (this.done || !Number.isFinite(dt) || dt <= 0) return;
    this.elapsed += dt;
    this.seconds = Math.max(0, this.seconds - dt);

    if (s.fallen && !this.wasFallen) this.falls++;
    this.wasFallen = s.fallen;

    const st = STAGES[this.stage];
    const angle = angleOnLobe(s.pos.x, s.pos.y, st.lobe);
    const delta = wrapPi(angle - this.prevAngle) * st.dir;
    this.prevAngle = angle;

    if (!s.fallen) {
      this.swept = Math.max(0, this.swept + delta);
      if (delta > 0) this.totalSwept = Math.min(Math.PI * 4, this.totalSwept + delta);
    }

    const blade = s.blade[s.supportFoot];
    if (blade.inContact && !s.fallen) {
      const dev = figureEightDeviation(blade.contact.x, blade.contact.y);
      this.sq += dev * dev;
      this.samples++;
      if (codeToString(blade.code) === st.edge) this.onEdge++;
      if (blade.regime !== REGIME.Skid) this.cleanTicks++;
    }

    if (this.swept >= st.targetSweep - 0.12) {
      this.stage++;
      this.swept = 0;
      if (this.stage >= STAGES.length) {
        this.completed = true;
      } else {
        this.prevAngle = angleOnLobe(s.pos.x, s.pos.y, STAGES[this.stage].lobe);
      }
    }
  }

  private guidePoint(): { x: number; y: number } {
    const st = STAGES[Math.min(this.stage, STAGES.length - 1)];
    const c = CARVE_CENTRES[st.lobe];
    const a = this.prevAngle + st.dir * 0.45;
    return { x: c.x + Math.cos(a) * CARVE_RADIUS, y: c.y + Math.sin(a) * CARVE_RADIUS };
  }

  snapshot(s?: SkaterState): CarveFeelSnapshot {
    const rms = this.samples > 0 ? Math.sqrt(this.sq / this.samples) : 0;
    const edgeShare = this.samples > 0 ? this.onEdge / this.samples : 0;
    const cleanGripShare = this.samples > 0 ? this.cleanTicks / this.samples : 1;
    const progress = clamp01(this.totalSwept / (Math.PI * 4));
    const accScore = 100 * clamp01(1 - rms / RMS_ZERO);
    const edgeScore = 100 * edgeShare;
    const gripScore = 100 * cleanGripShare;
    const completionScale = this.completed ? 1 : Math.max(0.25, progress);
    const score = Math.round(Math.max(0, (0.45 * accScore + 0.35 * edgeScore + 0.20 * gripScore) * completionScale - this.falls * 10));

    const st = STAGES[Math.min(this.stage, STAGES.length - 1)];
    let hint = this.stage === 0
      ? "Lean left onto your left outside edge (LFO) and follow the first 6 m circle toward the centre crossing."
      : this.stage === 1
        ? "Cross centre cleanly — shift your weight right onto RFO around the upper circle."
        : "Shift left back onto LFO and bring your double line smoothly back to the start.";
    if (s && !s.fallen) {
      const b = s.blade[s.supportFoot];
      if (b.regime === REGIME.Skid || b.demandRatio > 0.85) {
        hint = "Edge chattering near its limit — ease the lean slightly to keep the blade biting clean.";
      } else if (this.stage === 0 && this.swept > Math.PI * 0.78) {
        hint = "Approaching the centre crossing — prepare to shift weight right onto RFO.";
      } else if (this.stage === 1 && this.swept > Math.PI * 1.78) {
        hint = "Back at the crossing — shift weight left onto LFO to close the figure eight.";
      }
    }

    return {
      seconds: this.seconds,
      elapsed: this.elapsed,
      stage: Math.min(this.stage, STAGES.length - 1),
      lobe: st.lobe,
      requiredEdge: st.edge,
      title: this.completed ? "Figure eight complete" : st.title,
      hint,
      progress,
      rms,
      edgeShare,
      cleanGripShare,
      falls: this.falls,
      score,
      done: this.done,
      completed: this.completed,
      recommendation: patchTierRecommendation(rms),
      guide: this.guidePoint(),
    };
  }
}

// ── Continuous sensory feedback (audio, haptics, visual weight shift) ───────

export type EdgeStateLabel = "air" | "fallen" | "flat" | "inside" | "outside";

export interface SensorySnapshot {
  /** Max carrying-blade demand / bite capacity (0..1.5). */
  readonly demandRatio: number;
  /** Remaining grip headroom before skidding (1 = deep clean bite, 0 = skidding). */
  readonly gripHeadroom: number;
  /** Pre-skid blade chatter intensity (0..1); rises before the edge lets go. */
  readonly chatter: number;
  /** Normalized edge tilt depth (0 = flat, 1 = deep 45 deg carve). */
  readonly edgeDepth: number;
  /** Knee compression load (0..1), emphasized during jump gather. */
  readonly kneeLoad: number;
  /** Impulse (0..1) on the exact tick a loaded knee pops off the ice. */
  readonly takeoffPop: number;
  /** Continuous dual-motor controller haptics (0..1 each). */
  readonly rumbleStrong: number;
  readonly rumbleWeak: number;
  /** Signed lateral weight shift (-1 full left .. 0 centred .. +1 full right). */
  readonly weightShift: number;
  readonly edgeState: EdgeStateLabel;
}

/**
 * Pure presentation telemetry from solver state: drives pre-skid audio chatter,
 * continuous controller rumble (knee load + blade bite + takeoff pop), and
 * unmistakable visual weight transfer across flat -> inside -> outside edges.
 */
export function sensoryFeedback(
  s: SkaterState,
  _p?: Params,
  prevJumpPhase: number = JUMP_PHASE.None,
): SensorySnapshot {
  const air = s.jump.phase === JUMP_PHASE.Air;
  const loading = s.jump.phase === JUMP_PHASE.Load;
  const takeoffPop = prevJumpPhase === JUMP_PHASE.Load && air ? 1 : 0;
  const speed = Math.hypot(s.vel.x, s.vel.y);
  const moving = clamp01(speed / 2.5);

  const sup = supportSignal(s);
  const weightShift = clamp01(sup.share[1]) - clamp01(sup.share[0]);

  const b0 = s.blade[0], b1 = s.blade[1];
  const demandRatio = Math.max(
    b0.inContact ? b0.demandRatio : 0,
    b1.inContact ? b1.demandRatio : 0,
  );
  const slip = Math.max(
    b0.inContact ? b0.latSlipAccel : 0,
    b1.inContact ? b1.latSlipAccel : 0,
  );
  const supportBlade = s.blade[s.supportFoot];
  const grounded = supportBlade.inContact && !air && !s.fallen;
  const skidding = grounded && (b0.regime === REGIME.Skid || b1.regime === REGIME.Skid);

  const gripHeadroom = grounded ? clamp01(1 - demandRatio) : 1;
  // Pre-skid chatter begins at 68% of bite capacity so the player hears/feels the warning before falling.
  const preSkid = grounded ? smoothstep(0.68, 0.98, demandRatio) * moving : 0;
  const skidChatter = skidding ? clamp01(0.55 + slip / 5.0) * moving : 0;
  const chatter = Math.max(preSkid, skidChatter);

  const edgeDepth = grounded ? clamp01(Math.abs(supportBlade.tilt) / (45 * DEG)) : 0;
  const kneeLoad = clamp01(s.knee);

  let edgeState: EdgeStateLabel = "flat";
  if (s.fallen) edgeState = "fallen";
  else if (air) edgeState = "air";
  else if (supportBlade.inContact && supportBlade.code !== EDGE_CODE_NONE) {
    const label = codeToString(supportBlade.code);
    edgeState = label.endsWith("O") ? "outside" : label.endsWith("I") ? "inside" : "flat";
  }

  // Heavy low-frequency motor: spring loading under RT knee bend + crisp pop at takeoff release.
  const loadRumble = grounded ? (loading ? 0.16 + 0.54 * kneeLoad : 0.08 * kneeLoad * moving) : 0;
  const rumbleStrong = clamp01(Math.max(loadRumble, takeoffPop * 0.85));

  // Crisp high-frequency motor: clean blade bite texture + unmistakable pre-skid chatter ramp.
  const biteRumble = grounded ? 0.14 * edgeDepth * moving : 0;
  const chatterRumble = grounded ? 0.56 * chatter : 0;
  const rumbleWeak = clamp01(Math.max(biteRumble, chatterRumble, takeoffPop * 0.5));

  return {
    demandRatio,
    gripHeadroom,
    chatter,
    edgeDepth,
    kneeLoad,
    takeoffPop,
    rumbleStrong,
    rumbleWeak,
    weightShift,
    edgeState,
  };
}

// tools/ice-lab/game/figures.ts — Compulsory School Figures ("Patch Ice"):
// classic tangent circles, three-circle serpentines, and loop circles along the long axis.
//
// PRESENTATION & PURE-OBSERVER TRAINING ONLY. Reads SkaterState without modifying solver
// physics, career scores, or replay streams. All coordinates lie cleanly inside game/rink.ts RINK.
//
// Erasable-syntax TypeScript only (Node 24 stripTypeScriptTypes clean, zero dependencies).

import { REGIME } from "../sim/types.ts";
import type { SkaterState } from "../sim/types.ts";
import { JUMP_PHASE } from "../sim/jump.ts";
import { RINK } from "./rink.ts";

export interface FigureCircle {
  readonly x: number;
  readonly y: number;
  /** Circle radius in sim metres. */
  readonly r: number;
  /** Primary tangent lobe vs. tight inner loop (classic 1:3 loop-circle proportion). */
  readonly kind: "lobe" | "loop";
}

export interface FigureSpec {
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
  readonly circles: readonly FigureCircle[];
  /** Radial corridor half-width (m) counted as "on the trace". AUTHORED. */
  readonly toleranceM: number;
  /** Radians of clean sweep required per circle. */
  readonly requiredSweep: number;
}

const MID_Y = (RINK.minY + RINK.maxY) * 0.5; // 18 m

/** Classic school-figure blueprints centred on the sheet's long axis (y = 18 m). AUTHORED. */
export const SCHOOL_FIGURES: readonly FigureSpec[] = [
  {
    id: "figure8",
    title: "Classic Figure Eight",
    subtitle: "Two 6 m tangent circles meeting cleanly at centre ice.",
    circles: [
      { x: -6.0, y: MID_Y, r: 6.0, kind: "lobe" },
      { x: 6.0, y: MID_Y, r: 6.0, kind: "lobe" },
    ],
    toleranceM: 1.8,
    requiredSweep: Math.PI * 1.75,
  },
  {
    id: "serpentine",
    title: "Three-Circle Serpentine",
    subtitle: "Three inline 5 m tangent circles along the long axis with alternating edges.",
    circles: [
      { x: -10.0, y: MID_Y, r: 5.0, kind: "lobe" },
      { x: 0.0, y: MID_Y, r: 5.0, kind: "lobe" },
      { x: 10.0, y: MID_Y, r: 5.0, kind: "lobe" },
    ],
    toleranceM: 1.75,
    requiredSweep: Math.PI * 1.65,
  },
  {
    id: "loop-circle",
    title: "The Loop Circle",
    subtitle: "A 5.5 m primary circle with a classic 1:3 inner loop nested at its apex.",
    circles: [
      { x: 0.0, y: MID_Y, r: 5.5, kind: "lobe" },
      { x: 0.0, y: MID_Y + 3.65, r: 1.85, kind: "loop" },
    ],
    toleranceM: 1.6,
    requiredSweep: Math.PI * 1.65,
  },
];

export function figureById(id: string): FigureSpec | undefined {
  return SCHOOL_FIGURES.find(f => f.id === id);
}

/** Radial distance from a point to a figure circle's etched perimeter, in metres. */
export function circleRadialError(x: number, y: number, c: FigureCircle): number {
  return Math.abs(Math.hypot(x - c.x, y - c.y) - c.r);
}

export interface FigureMetrics {
  readonly id: string;
  readonly circleIndex: number;
  readonly totalCircles: number;
  readonly completed: boolean;
  readonly meanErrorM: number;
  readonly onTraceShare: number;
  readonly cleanEdgeShare: number;
  /** Composite 0..100 patch-ice tracing score (symmetry + accuracy + clean edge). */
  readonly score: number;
}

const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Pure-observer school-figures tracing evaluator.
 * Samples SkaterState each tick without mutating physics or scores.
 */
export class FigureTracker {
  readonly spec: FigureSpec;
  circleIndex = 0;
  swept = 0;
  private bearing: number | null = null;
  private samples = 0;
  private errorSum = 0;
  private onTraceCount = 0;
  private cleanCount = 0;
  private lastSign = 0;
  completed = false;

  constructor(spec: FigureSpec) {
    this.spec = spec;
  }

  get activeCircle(): FigureCircle | null {
    return this.completed ? null : (this.spec.circles[this.circleIndex] ?? null);
  }

  reset(): void {
    this.circleIndex = 0;
    this.swept = 0;
    this.bearing = null;
    this.samples = 0;
    this.errorSum = 0;
    this.onTraceCount = 0;
    this.cleanCount = 0;
    this.lastSign = 0;
    this.completed = false;
  }

  sample(s: SkaterState): FigureMetrics {
    const circle = this.activeCircle;
    if (!circle || s.fallen || s.jump.phase === JUMP_PHASE.Air) return this.metrics();
    const speed = Math.hypot(s.vel.x, s.vel.y);
    if (speed < 0.8) return this.metrics();

    const err = circleRadialError(s.pos.x, s.pos.y, circle);
    const skidding = s.blade.some(b => b.inContact && b.regime === REGIME.Skid);
    const nearBand = err <= this.spec.toleranceM * 1.8;

    if (nearBand) {
      this.samples++;
      this.errorSum += err;
      if (err <= this.spec.toleranceM) this.onTraceCount++;
      if (!skidding) this.cleanCount++;

      const b = Math.atan2(s.pos.y - circle.y, s.pos.x - circle.x);
      if (this.bearing !== null && !skidding) {
        this.swept += wrapAngle(b - this.bearing);
      }
      this.bearing = b;

      const sweepNeed = circle.kind === "loop" ? Math.PI * 1.15 : this.spec.requiredSweep;
      const oppositeEdgeOk =
        circle.kind === "loop" ||
        this.lastSign === 0 ||
        Math.sign(this.swept) === -this.lastSign;

      if (Math.abs(this.swept) >= sweepNeed && oppositeEdgeOk) {
        if (circle.kind === "lobe") this.lastSign = Math.sign(this.swept) || this.lastSign;
        this.circleIndex++;
        this.swept = 0;
        this.bearing = null;
        if (this.circleIndex >= this.spec.circles.length) this.completed = true;
      }
    } else {
      this.bearing = null;
    }
    return this.metrics();
  }

  metrics(): FigureMetrics {
    const meanErrorM = this.samples > 0 ? this.errorSum / this.samples : 0;
    const onTraceShare = this.samples > 0 ? this.onTraceCount / this.samples : 0;
    const cleanEdgeShare = this.samples > 0 ? this.cleanCount / this.samples : 0;
    const progressShare = this.completed
      ? 1
      : Math.min(1, (this.circleIndex + Math.min(1, Math.abs(this.swept) / this.spec.requiredSweep)) / this.spec.circles.length);
    const accuracyScore = Math.max(0, 1 - meanErrorM / (this.spec.toleranceM * 1.5));
    const raw = (progressShare * 0.45 + onTraceShare * 0.25 + accuracyScore * 0.15 + cleanEdgeShare * 0.15) * 100;
    return {
      id: this.spec.id,
      circleIndex: this.circleIndex,
      totalCircles: this.spec.circles.length,
      completed: this.completed,
      meanErrorM,
      onTraceShare,
      cleanEdgeShare,
      score: Math.round(Math.max(0, Math.min(100, raw))),
    };
  }
}

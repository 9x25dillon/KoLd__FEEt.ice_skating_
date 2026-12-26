// game/swing.ts — the arms' swing: weight thrown forward and behind, and what it buys at the blade.
//
// The owner, 2026-12-25: her own momentum should guide her arms, as a ballerina's do for balance and
// force; the arms swing and pump forward and behind her to gain momentum, and her weight settles for
// a stronger grip and a deeper cut.
//
// WHY A SWING GRIPS. An arm is a weight on a pendulum. Passing the bottom of its arc it is being pulled
// up into the curve, and what pulls it up presses her down: the blade carries more than she weighs for
// that moment. The solver's own grip is F = N (c0 + c1 sin tilt) x sharpness (sim/blade.ts), so more N
// is more bite and a deeper groove. The size of it, computed and not measured, from Winter's table for
// a whole arm (5.0% of body mass, centre at 0.53 of its length, 0.645 for its gyration) on a 0.52 m arm:
//   a free half swing takes 0.64 s, which is about a skater's stroke;
//   two arms through 0.85 rad each way in that time press about 5% of her weight into the ice;
//   through 1.05 rad in 0.5 s, about 12%.
//
// So the pushes are the beat and the arms keep time with them. Push as the arms come through and the
// swing builds; push out of time, or stop, and it dies away. It is nothing that has to be learned:
// strokes at a skater's own pace are in time.
//
// Two parts, kept apart. observe() reads the state and nothing else, so a replay swings the same.
// params() and sink() are what a boost buys with it, handed to the solver as its ordinary levers.
// The numbers that are not derived above are AUTHORED (L3).

import type { Params } from "../sim/params.ts";
import type { SkaterState } from "../sim/types.ts";
import { FOOT, MOVE } from "../sim/types.ts";
import { JUMP_PHASE } from "../sim/jump.ts";
import { clamp, lerp, saturate, tan } from "../sim/math.ts";

/** s: half a swing of a free arm, and so the pace of pushes that keeps it going. */
export const HALF_SWING = 0.64;
/** How far off that pace still counts for something. */
const PACE_WIDTH = 0.42;
/** rad each way at a full swing, unboosted and boosted. */
export const REACH = [0.62, 1.05] as const;
/** 1/s the arms close on where they are going; they arrive without going past. */
const FOLLOW = 7.2;
/** s for a swing nobody feeds to die to a third. */
const DIES = 1.7;
/** What a push in time adds of what is left to gain. */
const FEEDS = 0.4;

const ARM_MASS = 0.05, ARM_CENTRE = 0.53 * 0.52, G = 9.81;
/** The load share is felt this many times over at the edge: twelve percent is true and too small to notice. */
const FELT = 2.2;
/** Most a full swing adds to a stroke. */
const DRIVE = 0.14;
/** The load share at which the bite counts as pressed: on or off, so a recording carries two changes a push and not sixty. */
const PRESSED = 0.03;

export interface SwingView {
  /** rad, the left arm forward of hanging (+) or behind it (-); the right arm is its mirror in time. */
  angle: number;
  /** rad/s of the same. */
  rate: number;
  /** 0..1: how much swing she has built. */
  energy: number;
  /** Extra load on the blade just now, as a share of her weight. */
  load: number;
  /** m: how deep the loaded blade is cutting, before any drawing exaggerates it. */
  cut: number;
  /** 0..1: how much of the last push came in time. */
  time: number;
}

export class Swing {
  angle = 0;
  rate = 0;
  energy = 0;
  time = 0;
  private side = 1;
  private since = 9;
  private wasStroking = false;
  private lastFoot = -1;
  private cut = 0;

  reset(): void {
    this.angle = this.rate = this.energy = this.time = this.cut = 0;
    this.side = 1; this.since = 9; this.wasStroking = false; this.lastFoot = -1;
  }

  /** Share of her weight the arms are adding, from how fast they are passing through the bottom of the arc. */
  get load(): number {
    // Only the bottom of the arc presses down; at the ends the arms float, and for a moment she is lighter.
    const upright = Math.max(0, 1 - this.angle * this.angle * 0.9);
    return 2 * ARM_MASS * this.rate * this.rate * ARM_CENTRE * upright / G;
  }

  /** Reads one tick of the state. `boost` 0..1 only opens the arc: it changes nothing the solver sees. */
  observe(s: SkaterState, p: Params, boost: number, dt: number): void {
    const free = !s.fallen && s.jump.phase === JUMP_PHASE.None && s.move === MOVE.None;
    const stroking = s.strokeTime > 0;
    this.since += dt;
    if (stroking && !this.wasStroking && free) {
      // The arm opposite the pushing leg comes forward: her shoulders answer her hips.
      const other = this.lastFoot >= 0 && s.strokeFoot !== this.lastFoot;
      this.time = other ? saturate(1 - Math.abs(this.since - HALF_SWING) / PACE_WIDTH) : 0.25;
      this.energy += (1 - this.energy) * FEEDS * (0.35 + 0.65 * this.time);
      this.side = s.strokeFoot === FOOT.Right ? 1 : -1;
      this.lastFoot = s.strokeFoot;
      this.since = 0;
    }
    this.wasStroking = stroking;
    // Plain arithmetic, not Math.exp: what a boost buys with this must be the same number in every engine.
    this.energy *= Math.max(0, 1 - dt / (free ? DIES : 0.35));
    // A swing is one way per push. Past the end of it, with no push to answer, the arms come down to rest.
    const spent = saturate((this.since - HALF_SWING) / 0.5);
    const aim = free ? this.side * this.energy * lerp(REACH[0], REACH[1], saturate(boost)) * (1 - spent) : 0;
    // Critically damped: she carries her arms, they do not hang and bounce.
    this.rate += (FOLLOW * FOLLOW * (aim - this.angle) - 2 * FOLLOW * this.rate) * dt;
    this.angle += this.rate * dt;
    this.cut = grooveDepth(s, p) * (1 + this.load);
  }

  /** What a boosted swing does to the solver's levers: a fuller stroke, and a harder bite as the arms come through. */
  params(p: Params, boost: number): Params {
    if (boost <= 0 || this.energy < 0.08) return p;
    const steps = Math.round(this.energy * 4) / 4, pressed = this.load >= PRESSED;
    if (steps === 0 && !pressed) return p;
    const out: Params = { ...p, strokePower: p.strokePower * (1 + DRIVE * steps * boost) };
    if (pressed) out.sharpness = p.sharpness * (1 + FELT * 0.1 * boost);
    return out;
  }

  /**
   * The knee a boosted stroke sinks to: her weight goes down into the blade as the arms come through and
   * comes up out of it as they rise. Always short of the bend that loads a jump.
   */
  sink(knee: number, s: SkaterState, p: Params, boost: number): number {
    if (boost <= 0 || s.strokeTime <= 0 || s.move !== MOVE.None || s.jump.phase !== JUMP_PHASE.None) return knee;
    const deepest = Math.min(0.62, p.jumpLoadKnee - 0.08);
    return Math.max(knee, Math.min(deepest, 0.35 + 0.3 * this.energy * boost));
  }

  view(): SwingView {
    return { angle: this.angle, rate: this.rate, energy: this.energy, load: this.load, cut: this.cut, time: this.time };
  }
}

/** m: the groove under the blade that carries her most, as sim/solver.ts works out its contact (contactDepth, rutWidth, rutLoad). */
export function grooveDepth(s: SkaterState, p: Params): number {
  let deepest = 0;
  for (const b of s.blade) {
    if (!b.inContact) continue;
    const area = p.contactDepth * p.rutWidth * (b.normalLoad / p.rutLoad);
    deepest = Math.max(deepest, area / p.rutWidth, Math.sqrt(2 * area * Math.abs(tan(clamp(b.tilt, -1.3, 1.3)))));
  }
  return deepest;
}

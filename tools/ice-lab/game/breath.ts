// game/breath.ts — the breath the boost spends, and the breathing that shows it.
//
// The owner, 2026-12-24: the boost button "uses stamina", "the visual breath
// animation" is its stamina bar, breath comes back fastest "when the skater is
// skating forward taking in the most amount of air while exerting the least
// amount of energy", and second, "stationary spinning moves have a small amount
// of stamina regen for a short amount of time maybe 4.687 seconds before you
// start losing stamina at the slowest rate yet".
//
// So there is one reserve, 0..1, and one table of rates below. It is not the
// solver's stamina: sim/solver.ts §12's Wind and Legs are a program's fitness,
// which drain with speed squared and never fully come back (bible §2.8), the
// opposite of a reserve you refill by skating fast and easy. Both run, and
// neither reads the other.
//
// It reads the state the solver left, once a tick, and writes nothing back, so
// it can neither move the skater nor change a replay. What a spent breath buys
// is game/boost.ts's business; what it looks like is the clients'.
//
// THE RATES ARE AUTHORED (L3), untuned: retune them from play. Their ORDER is
// the owner's spec, and test/breath.test.ts holds it.

import type { Params } from "../sim/params.ts";
import type { SkaterState } from "../sim/types.ts";
import { MOVE } from "../sim/types.ts";
import { JUMP_PHASE } from "../sim/jump.ts";

/** Seconds a spin gives breath before it starts to cost it. The owner's number. */
export const SPIN_GRACE_SECONDS = 4.687;

/** Shares of the whole reserve per second, unless a line says otherwise. */
export const BREATH = {
  /** m/s forward at which she is taking in all the air she can. */
  fullIntakeSpeed: 5.5,
  /** The best there is: a fast, easy forward glide. Empty to full in about 6 s. */
  glideRegen: 0.16,
  /** The second best: a spin, for its first SPIN_GRACE_SECONDS. A sixth of the reserve in all. */
  spinRegen: 0.036,
  /** A spin past its grace. The slowest anything costs. */
  spinDrain: 0.004,
  /** Gliding backward, as fast: the wind is at her back, not in her face. */
  backRegen: 0.03,
  /** Standing, or gliding too slowly to matter. */
  restRegen: 0.02,
  /** Down on the ice, winded. */
  downRegen: 0.01,
  /** Flat-out work: the start of a push, a jump's load, the deepest edge. */
  workDrain: 0.02,
  /** What is left of a push's effort by the end of it, the leg only following through. */
  pushEnds: 0.25,
  /** A held boost: a full reserve lasts five seconds. */
  boostDrain: 0.2,
  /** Run dry, and this much has to come back before the boost answers again. */
  restartAt: 0.15,
  /** Seconds of a spin's grace that come back per second out of one. */
  spinRecover: 1.5,
  /** Breaths per second, at a full reserve and at an empty one. */
  calmRate: 0.24,
  gaspRate: 0.85,
} as const;

/** Where in a breath (0..1) the exhale begins and ends: in, out, a pause. */
export const EXHALE_FROM = 0.4;
export const EXHALE_TO = 0.85;

/** One tick, as the breath sees it. */
export interface BreathWork {
  /** m/s along the way she faces: negative skating backward. */
  forward: number;
  /** m/s over the ice. */
  speed: number;
  /** 0 a free glide .. 1 flat out. */
  effort: number;
  spinning: boolean;
  airborne: boolean;
  fallen: boolean;
  /** The boost's level, 0..1 (game/boost.ts). */
  boost: number;
}

/** What the last tick was, for the coach's line and the HUD. */
export type BreathMood = "glide" | "spin" | "spinLong" | "easy" | "work" | "air" | "down" | "boost";

const clamp01 = (v: number): number => (v > 0 ? (v < 1 ? v : 1) : 0);

/** How hard each move is on the breath. A spiral or an Ina Bauer is "a breathing bar" (bible §2.8). AUTHORED. */
const MOVE_EFFORT: Record<number, number> = {
  [MOVE.Turn]: 0.4, [MOVE.Twizzle]: 0.6, [MOVE.Spiral]: 0.1, [MOVE.InaBauer]: 0.1,
};

/** Read a tick's work off the skater. Never writes to her. */
export function breathWork(s: SkaterState, p: Params): BreathWork {
  // Past the lean the solver itself calls low effort (§12), an edge is held by the leg; the deepest is most of flat out.
  const deep = clamp01((Math.abs(s.tiltCmd) - p.staminaLowEffortTilt) / Math.max(1e-6, p.maxTilt - p.staminaLowEffortTilt));
  // A push is work while the leg drives and rest while it follows through, so somebody who strokes without a
  // break still breathes, at about a third of what the same speed gives them gliding.
  const push = s.strokeTime > 0 ? BREATH.pushEnds + (1 - BREATH.pushEnds) * clamp01(s.strokeTime / Math.max(1e-6, p.strokeDuration)) : 0;
  const effort = s.jump.phase === JUMP_PHASE.Load ? 1 : Math.max(push, MOVE_EFFORT[s.move] ?? 0, 0.8 * deep);
  return {
    forward: s.vel.x * s.heading.x + s.vel.y * s.heading.y,
    speed: Math.hypot(s.vel.x, s.vel.y),
    effort,
    spinning: s.move === MOVE.Spin,
    airborne: s.jump.phase === JUMP_PHASE.Air,
    fallen: s.fallen,
    boost: 0,
  };
}

/** What a client draws and the HUD says. */
export interface BreathView {
  reserve: number;
  /** Share per second the reserve is changing at. */
  net: number;
  mood: BreathMood;
  /** How hard she is breathing out this instant, 0..1. */
  exhale: number;
  /** Breaths taken this run, so a client can tell a new puff from a held one. */
  breaths: number;
  /** Breaths per second. */
  rate: number;
  spent: boolean;
  /** Seconds a spin has left before it costs breath. */
  spinLeft: number;
}

export class Breath {
  reserve: number;
  /** Seconds of the spin's grace used up. */
  spinTime = 0;
  /** Run dry: no boost until BREATH.restartAt is back. */
  spent = false;
  phase = 0;
  breaths = 0;
  exhale = 0;
  rate: number = BREATH.calmRate;
  net = 0;
  mood: BreathMood = "easy";

  constructor(reserve = 1) { this.reserve = clamp01(reserve); }

  get canBoost(): boolean { return this.reserve > 0 && !this.spent; }

  tick(w: BreathWork, dt: number): void {
    const effort = clamp01(w.effort), boost = clamp01(w.boost);
    // The grace is used up spinning and comes back out of the spin, so stepping out and in does not refill it.
    this.spinTime = w.spinning ? this.spinTime + dt : Math.max(0, this.spinTime - BREATH.spinRecover * dt);

    let net: number;
    if (w.fallen) { net = BREATH.downRegen; this.mood = "down"; }
    else if (w.airborne) { net = 0; this.mood = "air"; }
    else if (w.spinning) {
      const fresh = this.spinTime <= SPIN_GRACE_SECONDS;
      net = fresh ? BREATH.spinRegen : -BREATH.spinDrain;
      this.mood = fresh ? "spin" : "spinLong";
    } else {
      const intake = clamp01(Math.abs(w.forward) / BREATH.fullIntakeSpeed);
      const gain = Math.max(BREATH.restRegen, (w.forward > 0 ? BREATH.glideRegen : BREATH.backRegen) * intake);
      net = gain * (1 - effort) - BREATH.workDrain * effort;
      this.mood = net <= 0 ? "work" : w.forward > 0 && gain > BREATH.spinRegen && effort < 0.5 ? "glide" : "easy";
    }
    // Boosting, she is spending breath, not catching it.
    if (boost > 0) {
      net = (net > 0 ? net * (1 - boost) : net) - BREATH.boostDrain * boost;
      this.mood = "boost";
    }
    this.net = net;
    this.reserve = clamp01(this.reserve + net * dt);
    if (this.reserve <= 0) this.spent = true;
    else if (this.spent && this.reserve >= BREATH.restartAt) this.spent = false;

    this.breathe(boost, dt);
  }

  /** A share of the reserve gone at once: what a flourish costs (game/embellish.ts). Never the last of it, so decorating cannot wind them. */
  spend(share: number): void {
    if (share > 0) this.reserve = Math.max(Math.min(this.reserve, 0.02), this.reserve - share);
  }

  /** The breathing: slow and deep on a full reserve, quick and shallow on an empty one, one long breath out under a boost. */
  private breathe(boost: number, dt: number): void {
    this.rate = BREATH.calmRate + (BREATH.gaspRate - BREATH.calmRate) * (1 - this.reserve);
    const was = this.phase;
    this.phase += this.rate * dt;
    if (was < EXHALE_FROM && this.phase >= EXHALE_FROM) this.breaths++;
    if (this.phase >= 1) this.phase -= 1;
    let out = 0;
    if (this.phase >= EXHALE_FROM && this.phase < EXHALE_TO) {
      const u = (this.phase - EXHALE_FROM) / (EXHALE_TO - EXHALE_FROM);
      out = 4 * u * (1 - u) * (0.35 + 0.65 * this.reserve);
    }
    this.exhale = clamp01(Math.max(out, boost));
  }

  view(): BreathView {
    return {
      reserve: this.reserve, net: this.net, mood: this.mood, exhale: this.exhale, breaths: this.breaths,
      rate: this.rate, spent: this.spent, spinLeft: Math.max(0, SPIN_GRACE_SECONDS - this.spinTime),
    };
  }
}

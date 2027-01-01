// game/boost.ts — the boost: one held button that spends breath (game/breath.ts).
//
// The owner, 2026-12-24: "a boost function that uses stamina to enrich tricks",
// for "maximum inertia and vertical and horizontal momentum", that helps with
// "landing harder and harder trick sequences"; and "for the novice and easy play
// modes that boost button can help serve another function to apply incremental
// amounts of the most fluid and least simulation like controls and ... configs".
//
// Three things, each a layer the solver never sees as anything but its ordinary
// input and params, so the recorder keeps what was handed on and a replay skates
// the same (sim/replay.ts records a params change on the tick it happens):
//
//   EFFORT   everyone's. A harder push, a higher jump, a quicker pull-in, a spin
//            that dies slower. Continuous levers only, inside what the game
//            already gives somebody (game/beginner.ts); never a *Mode switch,
//            which would pull state out from under a running skater.
//   GUIDE    a share of the jump flown for you: the arms whipped up, then opened
//            on the most turns the flight can finish. Power alone makes landings
//            WORSE (measured: a clean 2.02-turn double loop became a 2.60-turn
//            fall), so the height comes with the check-out. Nothing in the setups
//            that promise minimal assistance.
//   FLOW     Novice and Easy: the longer it is held, the further the balance, the
//            falls, the ice and the stick slide toward the easiest the game has,
//            and they ebb back after.
//
// THE NUMBERS ARE AUTHORED (L3). test/boost.test.ts holds what they must do.

import type { Params } from "../sim/params.ts";
import { PRESETS, SIM_DT } from "../sim/params.ts";
import type { SkaterState, SkatingInput } from "../sim/types.ts";
import { MOVE } from "../sim/types.ts";
import { JUMP, JUMP_NONE, JUMP_PHASE, jumpSense, rotationToLand } from "../sim/jump.ts";
import { effectiveRocker } from "../sim/blade.ts";
import { clamp, lerp, moveToward, tan } from "../sim/math.ts";
import { Breath, breathWork } from "./breath.ts";
import type { BreathView } from "./breath.ts";
import { EASY_ARMS, EASY_FROM_ASSISTED } from "./easy.ts";
import { safeLean } from "./steady.ts";
import { Swing } from "./swing.ts";
import type { SwingView } from "./swing.ts";

/** Seconds from the press to a full boost, and from the release back to none. */
export const BOOST_ATTACK = 0.2, BOOST_RELEASE = 0.45;
/** A press let go within this long is a tap: the boost stays on until the next press, or the breath runs out. */
export const BOOST_TAP = 0.22;
/** Seconds held for the flow to come all the way in, and to ebb all the way out. */
export const FLOW_IN = 1.6, FLOW_OUT = 4;
/** The params move in this many steps, so a recording carries a handful of changes a boost and not one a tick. */
const STEPS = 8;

/** Multipliers at a full boost, and the most any of them may reach. */
export const EFFORT = {
  strokePower: { by: 1.35, most: 5.4 },
  jumpImpulse: { by: 1.12, most: 3.6 },
  jumpWhip: { by: 1.08, most: 10.5 },
  inertiaPullRate: { by: 1.2, most: 14 },
  spinDecay: { by: 0.6, most: Infinity },
  // Where the arms swing against the edge (armsWhipMode: Explorer, Simulation) an
  // ordinary blade lets go and the FEET pivot instead of the jump turning, then are
  // still pivoting at touchdown. MEASURED, Explorer, 32 scripted loops: bite x1 lands
  // none, x2 lands 4, x3 lands 25, and x4 no more. Elsewhere the edge already holds.
  sharpness: { by: 3, most: 3 },
} as const;

/** The most fluid the game skates: Easy's balance model (PRESETS.assisted and EASY_ARMS) and, AUTHORED, the most forgiving falls and the fastest ice. */
export const FLUID = {
  ...Object.fromEntries(EASY_FROM_ASSISTED.map(k => [k, PRESETS.assisted[k]])) as Pick<Params, typeof EASY_FROM_ASSISTED[number]>,
  ...EASY_ARMS,
  controlLatency: 0.02, landingShock: 0.3, fallError: 0.6, fallErrorTime: 0.9, muGlide: 0.0036, muTurn: 0.02,
} as const;

/** How the boost helps in this run: `guide` the share of a jump it flies, `flow` whether the longer hold eases the whole sim. */
export interface BoostHelp { guide: number; flow: number }
export const NO_HELP: BoostHelp = { guide: 0, flow: 0 };

/** Which help goes with which way of playing. `minimal`: a setup that promises minimal assistance (game/steady.ts). */
export function boostHelp(o: { easy: boolean; beginner: boolean; tier: string; minimal: boolean }): BoostHelp {
  if (o.easy || o.beginner) return { guide: 1, flow: 1 };
  if (o.minimal) return NO_HELP;
  if (o.tier === "senior") return { guide: 0.4, flow: 0 };
  return { guide: o.tier === "club" ? 1 : 0.85, flow: 1 };
}

const step8 = (v: number): number => Math.round(clamp(v, 0, 1) * STEPS) / STEPS;

/** The params to skate this tick with. The input object is never written to, and comes straight back when there is nothing to do. */
export function boostParams(p: Params, level: number, flow: number, guided = false): Params {
  const e = step8(level), f = step8(flow);
  if (e === 0 && f === 0 && !guided) return p;
  const out: Params = { ...p };
  if (f > 0) for (const key of Object.keys(FLUID) as Array<keyof typeof FLUID>) {
    // Only ever toward easier: a setup already past the fluid value keeps its own.
    const to = FLUID[key], from = p[key];
    const easier = key === "controlLatency" || key === "landingShock" || key === "muGlide" || key === "muTurn" || key === "internalWashout" ? Math.min(from, to) : Math.max(from, to);
    out[key] = lerp(from, easier, f);
  }
  if (e > 0) for (const key of Object.keys(EFFORT) as Array<keyof typeof EFFORT>) {
    if (key === "sharpness" && p.armsWhipMode < 1) continue;
    const { by, most } = EFFORT[key];
    out[key] = lerp(out[key], by < 1 ? out[key] * by : Math.max(out[key], Math.min(out[key] * by, most)), e);
  }
  // The flight is being steered from the input: the solver's own wind-up assist
  // aims at the NEAREST turn (sim/jump.ts), which would pull against it.
  if (guided) out.jumpAssist = 0;
  return out;
}

/** What a client draws and the coach says. */
export interface BoostView {
  /** 0..1, eased: how much boost she is giving it now. */
  level: number;
  /** 0..1: how far the easy skating has come in. Always 0 where it does not apply. */
  flow: number;
  /** Turns the guided flight is going for, or 0. */
  aiming: number;
  /** Whether this run's boost can fly a share of a jump and ease the skating. */
  guide: number;
  easing: boolean;
  latched: boolean;
  breath: BreathView;
  /** The arms' swing (game/swing.ts): what the clients pump the arms and deepen the groove with. */
  swing: SwingView;
}

/** AUTHORED: how much of the edge's hold on the feet the guided arms swing against. */
const HOLD_SHARE = 0.8;

/**
 * N m the loaded blades hold the feet with before they pivot: sim/solver.ts's
 * pivotGrip, which it does not export. test/boost.test.ts holds the two equal.
 */
export function edgeHold(s: SkaterState, p: Params): number {
  let cap = 0;
  for (const b of s.blade) {
    if (!b.inContact) continue;
    const area = p.contactDepth * p.rutWidth * (b.normalLoad / p.rutLoad);
    const depth = Math.max(area / p.rutWidth, Math.sqrt(2 * area * Math.abs(tan(b.tilt))));
    cap += b.biteCapacity * 2 * Math.sqrt(2 * effectiveRocker(b.contactS, p) * depth) / 4;
  }
  return cap;
}

/** Seconds before touchdown the guided landing gets ready, and after it the knee stays soft. */
const READY = 0.16, SOFT = 0.35;

export class Boost {
  readonly breath = new Breath();
  readonly swing = new Swing();
  help: BoostHelp = NO_HELP;
  level = 0;
  flow = 0;
  latched = false;
  private down = false;
  private downFor = 0;
  /** The press now down ended a latched boost, so letting it go must not latch it again. */
  private ending = false;
  private blown = false;
  /** The guided flight: the rotation it is going for (rad, the jump's own way) and the share it flies. */
  private flight: { target: number; share: number } | null = null;
  private soft = 0;
  private sincePush = 0;
  private lean = 0;
  private pitch = 0;

  reset(): void {
    this.breath.reserve = 1; this.breath.spent = false; this.breath.spinTime = 0;
    this.swing.reset();
    this.level = this.flow = this.downFor = this.soft = this.sincePush = this.lean = this.pitch = 0;
    this.down = this.latched = this.ending = this.blown = false; this.flight = null;
  }

  /** The button, once a tick, before anything else: hold it, or tap it on and tap it off. */
  press(held: boolean, s: SkaterState): void {
    if (held && !this.down) { this.ending = this.latched; this.latched = false; this.downFor = 0; }
    if (held) this.downFor += SIM_DT;
    if (!held && this.down && !this.ending && !this.blown && this.downFor <= BOOST_TAP) this.latched = true;
    this.down = held;
    // Out of breath with the button still down: it takes a fresh press, or the boost would stutter on and off.
    if (!this.breath.canBoost || s.fallen) { this.latched = false; this.blown = held; }
    else if (!held) this.blown = false;
    const on = (held && !this.blown) || this.latched;
    this.level = moveToward(this.level, on ? 1 : 0, SIM_DT / (on ? BOOST_ATTACK : BOOST_RELEASE));
    this.flow = this.help.flow <= 0 ? 0 : moveToward(this.flow, on ? 1 : 0, SIM_DT / (on ? FLOW_IN : FLOW_OUT));
  }

  /** Whether the boost strokes for her this tick: a push every half second while she is only gliding. */
  pushes(s: SkaterState): boolean {
    this.sincePush += SIM_DT;
    if (this.help.guide <= 0 || this.level < 0.3 || s.fallen || s.move !== MOVE.None || s.jump.phase !== JUMP_PHASE.None
      || s.strokeTime > 0 || this.soft > 0 || this.sincePush < 0.5) return false;
    this.sincePush = 0;
    return true;
  }

  /** Ticks to the next push it will take for her, if she goes on as she is; Infinity with none coming. Changes nothing. */
  pushDue(s: SkaterState): number {
    if (this.help.guide <= 0 || this.level < 0.3 || s.fallen || s.move !== MOVE.None || s.jump.phase !== JUMP_PHASE.None || this.soft > 0) return Infinity;
    return Math.max(0, Math.ceil((0.5 - this.sincePush) / SIM_DT - 1e-6) - 1, Math.ceil(s.strokeTime / SIM_DT - 1e-6));
  }

  params(p: Params): Params { return this.swing.params(boostParams(p, this.level, this.flow * this.help.flow, this.flight !== null), step8(this.level)); }

  /** The input handed to the solver: the player's own, helped as far as this run allows. Never writes to `s`. */
  shape(input: SkatingInput, s: SkaterState, p: Params): SkatingInput {
    const air = s.jump.phase === JUMP_PHASE.Air, share = this.help.guide * this.level;
    if (air) return this.fly(input, s, p, share);
    if (this.flight) { this.flight = null; this.soft = SOFT; }
    if (s.fallen) { this.soft = 0; this.lean = input.lean; this.pitch = input.pitch; return input; }
    // Her weight goes down into the blade as the arms swing through.
    const sunk = this.swing.sink(input.knee, s, p, step8(this.level));
    let out = sunk === input.knee ? input : { ...input, knee: sunk };
    // Loading: the arms whip, as far as the guide is trusted. Where they swing
    // against the edge (armsWhipMode), only as hard as it can hold: past that
    // the feet slip off it, the takeoff has no turn in it and no balance either.
    if (s.jump.phase === JUMP_PHASE.Load && share > 0) {
      if (p.armsWhipMode >= 1 && p.torqueMode >= 1) {
        // The share is of the TORQUE: any of the player's own arms left in the
        // carriage asks for the whole of armsWhipTorque and slips the feet.
        const torque = lerp(p.armsWhipTorque, Math.min(p.armsWhipTorque, HOLD_SHARE * edgeHold(s, p)), Math.min(1, 1.5 * share));
        out = { ...out, carriage: clamp(((s.jump.loadSense ?? 1) * (s.armsL ?? 0) + torque * SIM_DT) / (p.inertiaOpen * p.jumpWhip), 0, 1) };
      } else out = { ...out, carriage: lerp(clamp(out.carriage, 0, 1), 1, share) };
    }
    // Just down: the knee gives and the edge runs, whatever the thumbs are doing.
    if (this.soft > 0) {
      this.soft = Math.max(0, this.soft - SIM_DT);
      const limit = safeLean(s, p);
      out = { ...out, push: false, knee: Math.max(out.knee, 0.6), lean: clamp(out.lean, -limit, limit) };
      // The trunk comes down as twisted as it left: let go at once it spins the feet out from under her.
      if (s.twist !== undefined && p.torqueMode >= 1)
        out.windup = lerp(out.windup, clamp(-s.twist / p.twistMax, -1, 1), Math.min(1, 2 * this.soft / SOFT) * this.help.guide);
    }
    return this.ease(out, s, p);
  }

  /** The flow's hand on the stick: nothing jerks, and nothing is asked that the edge cannot hold. */
  private ease(input: SkatingInput, s: SkaterState, p: Params): SkatingInput {
    const f = step8(this.flow * this.help.flow);
    const quick = f > 0 ? Math.min(1, SIM_DT / (0.14 * f)) : 1;
    this.lean += (input.lean - this.lean) * quick;
    this.pitch += (input.pitch - this.pitch) * quick;
    if (f <= 0 || s.move !== MOVE.None || input.turn || input.bracket || input.spin || input.twizzle || input.inaBauer) return input;
    const limit = lerp(1, Math.min(1, safeLean(s, p)), f);
    return { ...input, lean: clamp(this.lean, -limit, limit), pitch: this.pitch * (1 - 0.5 * f) };
  }

  /** In the air: the arms that finish the turns, then a leg to land on. */
  private fly(input: SkatingInput, s: SkaterState, p: Params, share: number): SkatingInput {
    const J = { ...s.jump, t: s.jump.t + SIM_DT };
    // The solver flies on tired legs (pFatigue): the tuck they can still reach is the one to plan with.
    const q: Params = p.staminaMode >= 1 ? { ...p, jumpInertiaTucked: lerp(p.staminaInertiaFloorMax, p.jumpInertiaTucked, clamp(s.legs, 0, 1)) } : p;
    if (!this.flight) {
      if (share < 0.05 || J.angMomentum === 0) return input;
      const unit = J.kind === JUMP_NONE ? Math.PI : 2 * Math.PI, extra = J.kind === JUMP.Axel ? Math.PI : 0;
      const most = rotationToLand(J, q, SIM_DT, 0), least = rotationToLand(J, q, SIM_DT, 1);
      // The most turns the flight can finish; a sliver short of the next still counts as it (callQuarter).
      let target = Math.floor((most - extra) / unit + p.callQuarter * 0.6) * unit + extra;
      if (target < least) target = Math.max(extra, Math.round(((least + most) / 2 - extra) / unit) * unit + extra);
      this.flight = { target, share };
    }
    const { target } = this.flight;
    share = this.flight.share = Math.max(this.flight.share, share);
    const need = target - jumpSense(s.jump) * s.jump.rotation;
    let arms = 1;
    if (need > 0) {
      if (rotationToLand(J, q, SIM_DT, 0) <= need) arms = 0;
      else if (rotationToLand(J, q, SIM_DT, 1) < need) {
        let lo = 0, hi = 1;
        for (let i = 0; i < 12; i++) { const mid = (lo + hi) / 2; if (rotationToLand(J, q, SIM_DT, mid) > need) lo = mid; else hi = mid; }
        arms = (lo + hi) / 2;
      }
    }
    const out = { ...input, carriage: lerp(clamp(input.carriage, 0, 1), arms, share) };
    const v = s.jump.vz, left = (v + Math.sqrt(Math.max(0, v * v + 2 * p.gravity * Math.max(0, s.jump.z)))) / p.gravity;
    if (left <= READY) {
      out.knee = Math.max(input.knee, lerp(input.knee, 0.92, share));
      if (share >= 0.5) out.weight = jumpSense(s.jump) < 0 ? 0 : 1;
    }
    return out;
  }

  /** After the step: the breath, from what she just did. */
  after(s: SkaterState, p: Params): void {
    this.breath.tick({ ...breathWork(s, p), boost: this.level }, SIM_DT);
    this.swing.observe(s, p, this.level, SIM_DT);
  }

  /** A replay's tick, in place of press, shape and after: the boost it was skated with, read back off its params. */
  follow(s: SkaterState, p: Params, base: Params): void {
    this.level = moveToward(this.level, boostLevelOf(p, base), SIM_DT / BOOST_ATTACK);
    this.after(s, p);
  }

  view(): BoostView {
    return {
      level: this.level, flow: this.flow * this.help.flow, aiming: this.flight ? this.flight.target / (2 * Math.PI) : 0,
      guide: this.help.guide, easing: this.help.flow > 0, latched: this.latched, breath: this.breath.view(), swing: this.swing.view(),
    };
  }
}

/** The boost level a recorded tick was skated at, from its params: a replay carries no button, only what the button did. */
export function boostLevelOf(p: Params, base: Params): number {
  const { by, most } = EFFORT.inertiaPullRate, full = Math.max(base.inertiaPullRate, Math.min(base.inertiaPullRate * by, most));
  return full > base.inertiaPullRate ? step8((p.inertiaPullRate - base.inertiaPullRate) / (full - base.inertiaPullRate)) : 0;
}

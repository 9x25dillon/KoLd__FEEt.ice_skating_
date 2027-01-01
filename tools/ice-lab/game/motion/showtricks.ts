// game/motion/showtricks.ts — the trick button: the player sets off the library's whole-body tricks.
//
// The owner, 2026-12-28, on the new tricks: "keep working on it". Until this they were seen only where a
// dance style picked one, or as pictures in the figure book.
//
//   const tricks = new ShowTricks();
//   tricks.tick(state, held, SIM_DT);      // after every solver tick, `held` the button
//   frame.motion = tricks.frame() ?? ...;  // the whole body, over whatever the sim's pose is
//
// One button, and what she is doing says which set it draws from: SKATING at speed, SLOW or standing, or in
// the AIR. Each press takes the next in the set, so nothing is random. Held, a pose is held. Pressed again
// during a trick, the next one follows it. Pressed or held while a jump loads, it waits for the takeoff.
//
// Presentation only, as every clip is: it reads the state and never writes it. The jump, the edge, the score
// and the replay are what they would have been. A fall, a jump's load, a spin or a formal move ends a trick,
// because there the sim's own pose is the truth.
//
// EVERY NUMBER HERE IS AUTHORED (L3) and untuned: retune them from play.

import { FOOT, MOVE } from "../../sim/types.ts";
import type { SkaterState } from "../../sim/types.ts";
import { JUMP_PHASE } from "../../sim/jump.ts";
import { len } from "../../sim/math.ts";
import { CLIP_BY_ID } from "./library.ts";
import { STAND, mirrorPose, sample } from "./types.ts";
import type { Clip } from "./types.ts";
import type { MotionFrame } from "./player.ts";

export interface ShowTrick {
  clip: string;
  name: string;
  /** Her blades are off the ice for it: the client leaves no line. */
  off?: boolean;
}
export type TrickSet = "skating" | "slow" | "air";
export const TRICK_SETS: readonly TrickSet[] = ["skating", "slow", "air"];
export type TrickChoices = Partial<Record<TrickSet, number | null>>;
export interface UpcomingTrick {
  set: TrickSet;
  index: number;
  clip: string;
  name: string;
  chosen: boolean;
}
export const SHOW_TRICKS: Record<TrickSet, readonly ShowTrick[]> = {
  skating: [
    { clip: "move.cartwheel", name: "Cartwheel", off: true },
    { clip: "move.choreo-slide", name: "Knee slide", off: true },
    { clip: "move.shoot-the-duck", name: "Shoot the duck" },
    { clip: "move.superman-slide", name: "Superman slide", off: true },
    { clip: "move.charlotte", name: "Charlotte" },
    { clip: "move.hydroblade", name: "Hydroblade" },
    { clip: "move.besti-squat", name: "Besti squat" },
    { clip: "move.russian-lunge", name: "Russian lunge" },
    { clip: "move.slide.split", name: "Split slide", off: true },
    { clip: "move.slide.hip", name: "Hip slide", off: true },
    { clip: "move.slide.spiral", name: "Spiral slide", off: true },
    { clip: "move.knee-spin", name: "Knee spin", off: true },
    { clip: "move.eagle.arch", name: "Arched spread eagle" },
    { clip: "move.bauer.low", name: "Low Bauer drag" },
    { clip: "move.spiral.arabesque-cross", name: "Heart spiral" },
    { clip: "move.slide.figure-four", name: "Figure-four drag" },
  ],
  slow: [
    { clip: "step.cossack-drop", name: "Cossack drop" },
    { clip: "step.heel-toe-strut", name: "Heel-toe strut" },
    { clip: "step.kick", name: "Kick" },
    { clip: "step.grapevine", name: "Grapevine" },
    { clip: "move.toe-pivot", name: "Toe pivot" },
    { clip: "step.glide-wave", name: "Glide wave" },
    { clip: "step.moonwalk", name: "Ice moonwalk" },
    { clip: "step.drop-and-pop", name: "Drop-and-pop" },
    { clip: "step.disco-point", name: "Disco point" },
    { clip: "step.kick-ball-change", name: "Kick-ball-change" },
    { clip: "step.heel-spin-tap", name: "Heel-tap sequence" },
  ],
  air: [
    { clip: "jump.split", name: "Split jump" },
    { clip: "jump.stag", name: "Stag jump" },
    { clip: "jump.backflip", name: "Backflip" },
    { clip: "jump.split.side", name: "Russian split" },
    { clip: "jump.butterfly-twist", name: "Butterfly twist" },
    { clip: "jump.tour-jete", name: "Tour jeté" },
    { clip: "jump.mazurka", name: "Mazurka" },
    { clip: "jump.grand-jete", name: "Grand jeté" },
    { clip: "jump.star-jump", name: "Star jump" },
    { clip: "jump.arabian", name: "Arabian" },
    { clip: "jump.delayed-stag", name: "Delayed stag leap" },
    { clip: "jump.heel-click", name: "Heel click hop" },
  ],
};

/** m/s that divide the two sets on the ice. */
const FAST = 2.5;
/** s a held pose or a looping step is given, however short the press. */
const LEAST = 0.9;
/** Weight per second the client eases in by: a cartwheel's hands are down at 0.14 s, and the usual 2.8 is too slow for it. */
const RATE = 8;
/** Share of the flight the trick has: the rest is for getting the legs back under her. */
const FLIGHT = 0.85;
/** s: under this much flight there is no time to show anything. */
const SHORTEST = 0.12;
const G = 9.81;

export interface ShowFrame extends MotionFrame { name: string; off: boolean; rate: number }

/** Jump clips leave out the leg the solver has. In the air nothing else is drawing it, so it hangs straight. */
const airborne = new Map<string, Clip>();
function flightClip(id: string): Clip {
  let clip = airborne.get(id);
  if (!clip) {
    const c = CLIP_BY_ID.get(id)!;
    clip = { ...c, keys: c.keys.map(k => ({ ...k, pose: { ...k.pose, seg: { ...STAND.seg, ...k.pose.seg } } })) };
    airborne.set(id, clip);
  }
  return clip;
}

/** s until she is back on the ice, from where she is and how fast she is rising. */
function flightLeft(s: SkaterState): number {
  const v = s.jump.vz, z = Math.max(0, s.jump.z);
  return Math.max(0, (v + Math.sqrt(v * v + 2 * G * z)) / G);
}

/** Which set matches what she is doing right now. Pure read of state. */
export function trickSetFor(s: SkaterState): TrickSet {
  if (s.jump.phase === JUMP_PHASE.Air || s.jump.phase === JUMP_PHASE.Load) return "air";
  return len(s.vel) >= FAST ? "skating" : "slow";
}

export class ShowTricks {
  private now: { trick: ShowTrick; set: TrickSet; clip: Clip; t: number; mirror: boolean; speed: number } | null = null;
  private readonly next: Record<TrickSet, number> = { skating: 0, slow: 0, air: 0 };
  private readonly chosen: Record<TrickSet, number | null> = { skating: null, slow: null, air: null };
  private seq = 0;
  private lastSet: TrickSet | null = null;
  private held = false;
  private queued = false;
  private flying = false;

  /**
   * Lock a set to one trick index, or pass null to return it to auto-cycle.
   * With none chosen, behavior matches the original cycle exactly.
   */
  choose(set: TrickSet, index: number | null): void {
    if (index === null) {
      this.chosen[set] = null;
      return;
    }
    if (!Number.isInteger(index)) return;
    const n = SHOW_TRICKS[set].length;
    this.chosen[set] = ((index % n) + n) % n;
  }

  /** Current explicit choice per set (null means auto-cycle). */
  choices(): Record<TrickSet, number | null> {
    return { skating: this.chosen.skating, slow: this.chosen.slow, air: this.chosen.air };
  }

  /** What the next press in `set` will perform. Changes nothing. */
  upcoming(set: TrickSet): UpcomingTrick {
    const list = SHOW_TRICKS[set], pick = this.chosen[set];
    const index = pick !== null ? pick : this.next[set] % list.length;
    const trick = list[index];
    return { set, index, clip: trick.clip, name: trick.name, chosen: pick !== null };
  }

  /** Upcoming trick for every set. Changes nothing. */
  upcomingAll(): Record<TrickSet, UpcomingTrick> {
    return { skating: this.upcoming("skating"), slow: this.upcoming("slow"), air: this.upcoming("air") };
  }

  /** Monotonic counter incremented each time a trick begins. */
  get trickSeq(): number { return this.seq; }

  /** Set of the most recently started trick, or null before the first. */
  get activeSet(): TrickSet | null { return this.lastSet; }

  /** After every solver tick. `allowed` false: nobody's button counts here (a pair, a program that has ended). */
  tick(s: SkaterState, held: boolean, dt: number, allowed = true): void {
    const pressed = held && !this.held, air = s.jump.phase === JUMP_PHASE.Air, left = air && !this.flying;
    this.held = held;
    this.flying = air;
    if (!allowed || s.fallen || s.move !== MOVE.None) { this.now = null; this.queued = false; return; }
    if (s.jump.phase === JUMP_PHASE.Load) {
      this.now = null;
      this.queued = held || pressed || this.queued;
      return;
    }
    // A trick belongs to the ice or to the air, and ends with it.
    if (this.now && (this.now.set === "air") !== air) this.now = null;
    if (pressed) this.queued = true;
    if (this.now) {
      this.now.t += dt * this.now.speed;
      if (this.over(this.now)) this.now = null;
    }
    if (air) {
      // One to a flight: there is no time for two.
      if (this.queued && !this.now && (left || pressed)) this.begin("air", s);
      this.queued = false;
      return;
    }
    if (this.queued && !this.now) this.begin(len(s.vel) >= FAST ? "skating" : "slow", s);
  }

  /** The body this moment, or null when no trick is on. Asking changes nothing. */
  frame(): ShowFrame | null {
    const n = this.now;
    if (!n) return null;
    const drawn = sample(n.clip, n.t), pose = n.mirror ? mirrorPose(drawn) : drawn;
    return {
      layer: "full", clip: n.mirror ? `${n.clip.id}.mirror` : n.clip.id, t: n.t,
      pose: n.set === "air" ? { ...pose, pelvis: STAND.pelvis } : pose,
      name: n.trick.name, off: n.trick.off === true, rate: RATE,
    };
  }

  private begin(set: TrickSet, s: SkaterState): void {
    this.queued = false;
    const flight = flightLeft(s) * FLIGHT;
    if (set === "air" && flight < SHORTEST) return;
    const list = SHOW_TRICKS[set], pick = this.chosen[set];
    const index = pick !== null ? pick % list.length : this.next[set] % list.length;
    const trick = list[index];
    if (pick === null) this.next[set] = (this.next[set] + 1) % list.length;
    this.seq++;
    this.lastSet = set;
    const clip = set === "air" ? flightClip(trick.clip) : CLIP_BY_ID.get(trick.clip)!;
    // Every clip is written on her left foot.
    const mirror = set !== "air" && s.supportMode === 1 && s.supportFoot === FOOT.Right;
    this.now = { trick, set, clip, t: 0, mirror, speed: set === "air" ? clip.duration / flight : 1 };
  }

  private over(n: { clip: Clip; t: number }): boolean {
    if (!n.clip.loop) return n.t >= n.clip.duration;
    return n.t >= Math.max(LEAST, n.clip.duration) && (!this.held || this.queued);
  }
}

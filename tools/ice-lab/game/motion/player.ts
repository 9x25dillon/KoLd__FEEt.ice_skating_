// game/motion/player.ts — which clip plays now, from the sim's own state: what a client draws.
//
// Two things, never at once:
//  - a FALL: the moment sim/solver.ts says she has fallen, chooseFall() picks a clip from the sim's
//    own reason, side, speed and whether it came from a landing or a spin; it plays from that
//    moment while she is down. Settled, she gathers herself as far as a knee or a crouch and waits
//    there; once the sim has her up, the rest of that getting-up clip carries her onto her feet.
//    The sim alone decides the fall and when she is up.
//  - a DANCE STYLE's arms (game/motion/dance.ts choreograph): its arm and carriage cues on the
//    program's clock, only while the arms are hers to use: on the ice, out of any jump, spin or
//    formal move. In the air, a load or a spin, the sim's arm carriage (armsL) is physics and the
//    client draws that, as it always has.
//  - a SPIN POSITION or a MOVE IN THE FIELD (2026-11-14, the owner: "a great suggestion"): while
//    the sim spins, the reference pose data/spin-positions.json names for the position and the
//    free leg's variation the sim has (game/motion/spins.ts); in a spiral or an Ina Bauer, that
//    move's clip (game/motion/transitions.ts). The "body" layer: pelvis, trunk, head and legs.
//    The arms stay the sim's, because in a spin or a formal move they are physics (their reach is
//    the spin's inertia). The skating leg is always the sim's support foot: the clip is mirrored
//    to match it. Where the free leg's raise is physics (freeLegMode, Experimental), a spiral's
//    leg is the sim's and no clip plays; a spin's variation is read off that same leg.
// The client eases between "no clip" and a clip with `weight`, so nothing pops. Presentation only.

import type { SkaterState } from "../../sim/types.ts";
import { MOVE, FOOT, SPIN_POSITION, SPIN_VARIATION } from "../../sim/types.ts";
import { JUMP_PHASE } from "../../sim/jump.ts";
import { chooseFall } from "./falls.ts";
import { fallSide } from "../wear.ts";
import { GLIDING } from "../choreo.ts";
import { choreograph, styleById } from "./dance.ts";
import type { ChoreoCue } from "./dance.ts";
import { CLIP_BY_ID } from "./library.ts";
import { between, sample, mirrorPose } from "./types.ts";
import type { Clip, Pose } from "./types.ts";

export interface MotionFrame {
  /** full: the whole body (a fall); body: all but the arms (a spin, a spiral, an Ina Bauer); arms: arms and head (a dance style). */
  layer: "full" | "body" | "arms";
  clip: string;
  /** Seconds into the clip. */
  t: number;
  pose: Pose;
  /** Weight per second to ease into it by, where the client's own is too slow (a fall, a trick). */
  rate?: number;
}
export interface Music { bpm: number; beatsPerBar: number; offset: number }

/** The spin's reference pose: data/spin-positions.json's, by the sim's position and, upright, its variation. */
export function spinPoseId(position: number, variation = 0): string {
  if (position === SPIN_POSITION.Sit) return "SP_Sit_Basic";
  if (position === SPIN_POSITION.Camel) return "SP_Camel_Basic";
  return variation === SPIN_VARIATION.Attitude ? "SP_Upright_Attitude" : variation === SPIN_VARIATION.Split ? "SP_Upright_IPosition" : "SP_Upright_Basic";
}

/**
 * The move in the field this moment, as a library clip and whether to mirror it so its skating
 * leg is the sim's: every clip is written on her left foot (an Ina Bauer: her left foot leading).
 * Null when the sim's own pose should stand.
 */
export function movePose(s: SkaterState): { id: string; mirror: boolean } | null {
  if (s.fallen || s.jump.phase !== JUMP_PHASE.None) return null;
  if (s.move === MOVE.Spin) {
    // The clockwise twins (spins.ts) are the mirror: the right foot skating.
    const id = spinPoseId(s.spin.position, s.spin.variation ?? 0);
    return s.spin.foot === FOOT.Right ? { id: `${id}.cw`, mirror: false } : { id, mirror: false };
  }
  if (s.move === MOVE.Spiral) {
    // The free leg's raise in play: the leg is physics, and the client draws the sim's.
    if (s.spiral.peakRaise !== undefined) return null;
    const back = s.blade[s.spiral.foot].longSpeed < 0;
    const id = back ? "move.spiral.back" : "move.spiral.forward";
    return s.spiral.foot === FOOT.Right ? { id: `${id}.mirror`, mirror: false } : { id, mirror: false };
  }
  if (s.move === MOVE.InaBauer) return { id: "move.ina-bauer", mirror: s.inaBauer.lead === FOOT.Right };
  return null;
}

/** All but the arms: in a spin or a formal move they are physics, and the client draws the sim's. */
function withoutArms(p: Pose): Pose {
  const { upperArmL, forearmL, upperArmR, forearmR, ...seg } = p.seg ?? {};
  void upperArmL; void forearmL; void upperArmR; void forearmR;
  return { ...p, seg };
}

/** Seconds a landing or a spin still counts as the cause of a fall that follows it. AUTHORED. */
const CAUSE_WINDOW = 0.6;

// A fall from first slip to back on her blades. AUTHORED, every one.
/** s she lies where she settled before she starts to gather herself. */
const REST = 0.35;
/** s one clip takes to run into the next. */
const JOIN = 0.35;
/** s, at most, that getting up is drawn once the sim has her up: she can push at once, and the body must not lag it long. */
const RISE = 0.7;
/** Weight per second the client eases a fall in by: its usual 2.8 would still be easing when she hits the ice. */
const FALL_RATE = 6;
/**
 * Whether she can wait in a pose: hips on the ice, or low with a shin flat on it. A crouch on her blades is passed
 * through, never held: from behind, her skirt hides the legs and she hangs in the air.
 */
function gathered(pose: Clip["keys"][number]["pose"]): boolean {
  const hips = pose.pelvis ?? 1, shins = [pose.seg?.shinL, pose.seg?.shinR];
  return hips < 0.25 || (hips < 0.49 && shins.some(d => d !== undefined && Math.abs(d[1]) < 0.3));
}
/** Seconds into a getting-up clip where she waits for the push: the last key before she rises. */
function gatheredAt(c: Clip): number {
  let at = 0;
  for (const k of c.keys) { if (!gathered(k.pose)) break; at = k.t; }
  return at;
}

export class MotionPlayer {
  private fall: { clip: Clip; recover: Clip; at: number } | null = null;
  /** Getting up, after the sim has: where in the clip it began, and the pose it began from. */
  private rise: { clip: Clip; from: number; at: number; pose: Pose; speed: number } | null = null;
  private wasFallen = false;
  private lastLanding = -1;
  private lastLandingAt = -Infinity;
  private lastSpinAt = -Infinity;
  /** The move clip playing, and when it began. */
  private moveClip: string | null = null;
  private moveAt = 0;
  /**
   * Everyday skating, not a program (game/choreo.ts glideOnly): the style has her arms on a glide, and her strokes have
   * them while she pushes. Modern held a self-embrace on her through every sprint of the owner's playtest, 2026-12-31.
   */
  glideOnly = false;
  private strokedAt = -Infinity;
  readonly cues: ChoreoCue[];
  private armCues: ChoreoCue[];

  /** `style`: a game/motion/dance.ts id, or null for none; `seconds`: how long the program runs. */
  constructor(style: string | null, music: Music | null, seconds: number, seed = 1) {
    const s = style ? styleById(style) : undefined;
    const bars = music ? Math.max(1, Math.floor((seconds - music.offset) / (60 / music.bpm * music.beatsPerBar))) : 0;
    this.cues = s && music ? choreograph(s, { bpm: music.bpm, beatsPerBar: music.beatsPerBar, offset: music.offset, bars }, seed) : [];
    this.armCues = this.cues.filter(c => c.layer === "arms");
  }

  /** On the ice `t` seconds after she fell: the fall, a rest, then gathering herself to get up, and waiting there. */
  private down({ clip: fall, recover }: { clip: Clip; recover: Clip }, t: number): MotionFrame {
    const gathering = t - fall.duration - REST;
    if (gathering <= 0) return { layer: "full", clip: fall.id, t, pose: sample(fall, t), rate: FALL_RATE };
    const to = gatheredAt(recover), g = Math.min(gathering, to);
    const pose = between(sample(fall, fall.duration), sample(recover, g), gathering / JOIN);
    // Waiting, she breathes: the shoulders are never quite still.
    const breath = Math.max(0, gathering - to);
    return { layer: "full", clip: recover.id, t: g, pose: { ...pose, twist: (pose.twist ?? 0) + 3 * Math.sin(breath * 1.7) }, rate: FALL_RATE };
  }

  /** The clip for this moment of the run, or null for the client's own sim-driven pose. */
  frame(s: SkaterState, elapsed: number): MotionFrame | null {
    if (s.landed.tick >= 0 && s.landed.tick !== this.lastLanding) { this.lastLanding = s.landed.tick; this.lastLandingAt = elapsed; }
    if (s.move === MOVE.Spin) this.lastSpinAt = elapsed;
    if (s.strokeTime > 0) this.strokedAt = elapsed;
    if (s.fallen && !this.wasFallen) {
      const { fall, recover } = chooseFall({
        // game/wear.ts fallSide owns which hip takes it (+1 her left); chooseFall counts +1 as her right.
        reason: s.fallReason, side: -fallSide(s), speed: Math.hypot(s.vel.x, s.vel.y),
        jump: elapsed - this.lastLandingAt < CAUSE_WINDOW || s.jump.phase !== JUMP_PHASE.None,
        spin: elapsed - this.lastSpinAt < CAUSE_WINDOW, seed: s.tick,
      });
      this.fall = { clip: fall, recover, at: elapsed };
      this.rise = null;
    }
    this.wasFallen = s.fallen;
    if (s.fallen && this.fall) return this.down(this.fall, elapsed - this.fall.at);
    if (this.fall) {
      // The sim has her up this tick. What is drawn gets up from wherever it had got to.
      const { clip: fall, recover, at } = this.fall, t = elapsed - at, gathered = t - fall.duration - REST;
      const from = gathered > 0 ? Math.min(gathered, gatheredAt(recover)) : 0;
      this.rise = { clip: recover, from, at: elapsed, pose: this.down(this.fall, t).pose, speed: Math.max(1, (recover.duration - from) / RISE) };
      this.fall = null;
    }
    if (this.rise) {
      const r = this.rise, on = elapsed - r.at, t = r.from + on * r.speed;
      // A jump or a move is the sim's own shape: getting up gives way to it.
      if (on >= 0 && t < r.clip.duration && s.jump.phase === JUMP_PHASE.None && s.move === MOVE.None)
        return { layer: "full", clip: r.clip.id, t, pose: between(r.pose, sample(r.clip, t), on / JOIN), rate: FALL_RATE };
      this.rise = null;
    }
    const move = movePose(s);
    if (move) {
      const clip = CLIP_BY_ID.get(move.id);
      if (clip) {
        if (this.moveClip !== clip.id) { this.moveClip = clip.id; this.moveAt = elapsed; }
        const t = elapsed - this.moveAt, pose = sample(clip, t);
        return { layer: "body", clip: move.mirror ? `${clip.id}.mirror` : clip.id, t, pose: withoutArms(move.mirror ? mirrorPose(pose) : pose) };
      }
    }
    this.moveClip = null;
    const free = s.jump.phase === JUMP_PHASE.None && s.move === MOVE.None;
    if (!free || this.armCues.length === 0 || (this.glideOnly && elapsed - this.strokedAt < GLIDING)) return null;
    let cue: ChoreoCue | undefined;
    for (const c of this.armCues) { if (c.at <= elapsed) cue = c; else break; }
    if (!cue) return null;
    const clip = CLIP_BY_ID.get(cue.clip);
    if (!clip) return null;
    const t = elapsed - cue.at;
    // Arms, head and carriage only: the legs and blades are the sim's.
    const p = sample(clip, t);
    const { upperArmL, forearmL, upperArmR, forearmR, head } = p.seg ?? {};
    return { layer: "arms", clip: clip.id, t, pose: { seg: { ...(upperArmL ? { upperArmL } : {}), ...(forearmL ? { forearmL } : {}), ...(upperArmR ? { upperArmR } : {}), ...(forearmR ? { forearmR } : {}), ...(head ? { head } : {}) } } };
  }
}

// game/carriage.ts — how they carry themselves: momentum begins a movement, and a pose finishes it.
//
// The owner, 2026-12-25: go easy on the ragdoll. Use it only to start an expressive, artistic pose out
// of skating's own history. Nobody flops about under their weight: the weight's momentum gives the arms
// their direction, as a ballerina swings and sways hers for balance and force; and the arms pump forward
// and behind to gather speed, while the body settles its weight for a stronger grip and a deeper cut.
//
// So there is no loose limb anywhere in this file. Two things only, and never both at once:
//
//   THE PUMP   while they stroke for speed, on the boost or backward. The arms swing against the legs, on
//              game/swing.ts's own pendulum: the same swing that loads the blade, so what is seen is what the
//              edge feels. Plain forward stroking carries its own arms (the Godot client's scripts/stride.gd).
//   A LINE     when something ends or opens out: a landing, a deep edge, a push let run, a long glide,
//              a stop. What the ice is doing to the body right then says which way the arms are already
//              travelling, and the line chosen from game/motion/heritage.ts is the one that carries that on.
//
// A line has three parts, and the middle one is the only one with physics in it:
//   the gather   the arms go a little the other way first, as every dancer's do;
//   the travel   out along the momentum, the upper arm first, then the forearm, the head last;
//   the arrival  a little past the pose, and back into it once. Never a second time: that is a wobble.
//
// Everything here is drawn, not simulated. It reads the state after the solver's tick and writes nothing
// back, so a replay carries itself the same way. Weights, windows and strengths are AUTHORED (L3).

import type { SkaterState } from "../sim/types.ts";
import { FOOT, MOVE } from "../sim/types.ts";
import { JUMP_PHASE } from "../sim/jump.ts";
import { clamp, cos, lerp, saturate, sin } from "../sim/math.ts";
import type { BeatGrid, StyleId } from "./choreo.ts";
import { HERITAGE, heritageFor } from "./motion/heritage.ts";
import type { Heritage, Moment } from "./motion/heritage.ts";
import { norm, sample } from "./motion/types.ts";
import type { Clip, Segment, Vec3 } from "./motion/types.ts";
import type { SwingView } from "./swing.ts";

/** Part of a pose laid over the skating, as fx/pose_layer.gd plays it. */
export interface LayerPose {
  /** 0..1: how much of it shows. */
  weight: number;
  /** 1/s: how quickly each part closes on its direction. */
  rate: number;
  /** Degrees, positive their right shoulder back. */
  twist: number;
  seg: Partial<Record<Segment, Vec3>>;
}

export interface CarriageContext {
  style: StyleId;
  /** 0..1, game/boost.ts. */
  boost: number;
  /** 0 function .. 1 expression (game/armfocus.ts). */
  expression: number;
  /** The run's clock, s. */
  time: number;
  beat: BeatGrid | null;
  swing: SwingView;
  /** The program has ended. */
  finished: boolean;
  /** 0..1: how far something else has the arms already: a dance, a partner, a hand on a blade. */
  taken: number;
}

export interface CarriageView {
  pose: LayerPose | null;
  /** The line being carried, for a caption: "Swan arms", "1930s". */
  line: { id: string; name: string; era: string; moment: Moment; arrived: boolean; own: boolean } | null;
  /** 0..1: how much the arms are pumping. */
  pump: number;
  /** What the ice is doing to the body, m/s^2 in their own frame: x their right, y up, z behind. */
  felt: Vec3;
}

/** How each style of skater moves: how far the swing opens to the side, how the elbow bends, how quickly it all goes. */
interface Way { open: number; bend: number; fold: number; rate: number; carry: number; weight: number }
const WAYS: Readonly<Record<StyleId, Way>> = {
  // Grounded port-de-bras: low graceful front-to-back swing instead of wide perpendicular wings.
  classical: { open: 0.24, bend: 0.28, fold: 0.42, rate: 6.5, carry: 1, weight: 1 },
  // Fluid and slightly asymmetric, still kept inside the shoulders' line.
  contemporary: { open: 0.26, bend: 0.34, fold: 0.48, rate: 6.8, carry: 1.2, weight: 1 },
  // Compact, elbows driving along the line of travel.
  athletic: { open: 0.14, bend: 0.58, fold: 0.78, rate: 10, carry: 0.65, weight: 0.85 },
  // Expressive sweep without baby-bird side splay.
  showman: { open: 0.28, bend: 0.24, fold: 0.38, rate: 8.5, carry: 1.1, weight: 1 },
};

/** How much each moment matters: a stronger one may cut in on a weaker. */
const STRENGTH: Readonly<Record<Moment, number>> = {
  finish: 10, landing: 8, exit: 7, spiral: 6, bauer: 6, eagle: 6, stop: 5, turn: 4, push: 3, edge: 3, glide: 1,
};
/** How fully a line shows in each, before style and boost. */
const SHOWS: Readonly<Record<Moment, number>> = {
  finish: 1, landing: 1, exit: 0.9, spiral: 0.9, bauer: 0.95, eagle: 0.95, stop: 0.9, turn: 0.75, push: 0.85, edge: 0.75, glide: 0.6,
};
const MOVE_LINES: readonly Moment[] = ["spiral", "bauer", "eagle"];

/** s the body's acceleration is felt over: shorter and every stride jerks the arms, longer and they miss it. */
const FEEL = 0.16;
/** m/s^2 that counts as a full shove. */
const FULL = 7;
/** rad of lean that opens an edge line, and that closes it again. */
const DEEP = 0.28, SHALLOW = 0.15;
/**
 * s of coasting before a glide is something to dance on; after a push before it is let run. Both longer than the
 * longest glide between two strokes (1.2 s, cruising at full speed), or every stroke would throw the arms out wide.
 */
const GLIDE_AFTER = 1.7, RUN_AFTER = 1.25;
/** s for a line that has been let go to be forgotten. */
const LEAVES = 0.5;
/** s the forearm and the head come after the upper arm. */
const LATE: Partial<Record<Segment, number>> = { forearmL: 0.09, forearmR: 0.09, head: 0.15, trunk: 0.02 };
/** How far each part is carried by the momentum: the arms most, the back hardly at all. */
const CARRIED: Partial<Record<Segment, number>> = { upperArmL: 0.7, upperArmR: 0.7, forearmL: 1, forearmR: 1, head: 0.22, trunk: 0.06 };

interface Line {
  h: Heritage;
  clip: Clip;
  moment: Moment;
  strength: number;
  /** Which way the arms are travelling, and 0..1 how hard. */
  go: Vec3;
  force: number;
  t: number;
  /** Clip seconds per second until it arrives, so that it arrives on a beat. */
  pace: number;
  arrive: number;
  hold: number;
  /** s since it was let go, or -1. */
  leaving: number;
}

const unit = (v: Vec3): Vec3 => norm(v);
const dot3 = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export class Carriage {
  private started = false;
  private vx = 0;
  private vy = 0;
  private up = 0;
  private felt: [number, number, number] = [0, 0, 0];
  private turn = 0;
  private fast = 0;
  private landedTick = -1;
  private movedTick = -1;
  private wasMove = 0;
  private wasEagle = false;
  private ended = false;
  private sinceStroke = 9;
  private wasStroking = false;
  private ran = true;
  private edgeFor = 0;
  private edgeReady = true;
  private rest = 0;
  private line: Line | null = null;
  private recent: string[] = [];
  private count = 0;
  private pumped = 0;
  private pose: LayerPose | null = null;
  private own: readonly Heritage[] = [];

  /** A character's own gestures (game/characters.ts), reached for before the history books and most of all under a boost. */
  learn(lines: readonly Heritage[]): void { this.own = lines; }

  reset(): void {
    this.started = this.ended = this.wasStroking = this.wasEagle = false;
    this.edgeReady = this.ran = true;
    this.felt = [0, 0, 0];
    this.turn = this.fast = this.edgeFor = this.rest = this.count = this.pumped = this.wasMove = 0;
    this.sinceStroke = 9;
    this.line = null; this.recent = []; this.pose = null;
  }

  /** After every solver tick, and every tick of a replay. */
  tick(s: SkaterState, c: CarriageContext, dt: number): void {
    this.feel(s, dt);
    const moment = this.notice(s, c, dt);
    this.release(s, dt);
    if (moment && c.taken < 0.6) this.begin(moment, s, c);
    const free = !s.fallen && s.jump.phase === JUMP_PHASE.None && s.move === MOVE.None;
    const stroking = free && this.sinceStroke < 0.7 && c.swing.energy > 0.05;
    this.pumped += ((stroking ? 1 : 0) - this.pumped) * Math.min(1, dt * 6);
    this.pose = this.line && this.line.leaving < 0 ? this.lined(this.line, c) : this.pumped > 0.03 && free ? this.pumping(s, c) : null;
  }

  // ── what the ice is doing to them ─────────────────────────────────────────

  private feel(s: SkaterState, dt: number): void {
    const up = s.jump.phase === JUMP_PHASE.Air ? s.jump.vz : 0, speed = Math.hypot(s.vel.x, s.vel.y);
    if (!this.started) {
      this.started = true;
      this.vx = s.vel.x; this.vy = s.vel.y; this.up = up; this.fast = speed;
      // Whatever had already happened before this began is not news.
      this.landedTick = s.landed.tick; this.movedTick = s.moveDone.tick; this.wasMove = s.move;
    }
    const ax = (s.vel.x - this.vx) / dt, ay = (s.vel.y - this.vy) / dt, az = (up - this.up) / dt;
    this.vx = s.vel.x; this.vy = s.vel.y; this.up = up;
    // Toward their right, up, and behind them. A touchdown is one tick and enormous, so nothing counts past twice a full shove.
    const most = 2 * FULL, forward = ax * s.heading.x + ay * s.heading.y, left = -ax * s.heading.y + ay * s.heading.x;
    const now: Vec3 = [clamp(-left, -most, most), clamp(az, -most, most), clamp(-forward, -most, most)];
    const k = Math.min(1, dt / FEEL);
    for (let i = 0; i < 3; i++) this.felt[i] += (now[i] - this.felt[i]) * k;
    this.turn += (s.yawRate - this.turn) * k;
    this.fast += (speed - this.fast) * Math.min(1, dt / 0.45);
  }

  /** What has just happened that a line can answer, if anything. */
  private notice(s: SkaterState, c: CarriageContext, dt: number): Moment | null {
    const speed = Math.hypot(s.vel.x, s.vel.y), stroking = s.strokeTime > 0;
    if (stroking && !this.wasStroking) this.ran = false;
    this.sinceStroke = stroking ? 0 : this.sinceStroke + dt;
    this.wasStroking = stroking;
    this.rest = Math.max(0, this.rest - dt);
    const landed = s.landed.tick !== this.landedTick, moved = s.moveDone.tick !== this.movedTick, was = this.wasMove;
    this.landedTick = s.landed.tick; this.movedTick = s.moveDone.tick; this.wasMove = s.move;
    if (c.finished && !this.ended && !s.fallen) { this.ended = true; return "finish"; }
    if (s.fallen || s.jump.phase !== JUMP_PHASE.None) { this.edgeFor = 0; return null; }
    if (landed && !s.landed.fall && !s.landed.stepOut && !s.landed.twoFoot) return "landing";
    if (moved && s.move === MOVE.None) {
      if (s.moveDone.kind === MOVE.Spin) return "exit";
      if (s.moveDone.kind === MOVE.Turn || s.moveDone.kind === MOVE.Twizzle) return "turn";
    }
    if (s.move === MOVE.Spiral && was !== MOVE.Spiral) return "spiral";
    if (s.move === MOVE.InaBauer && was !== MOVE.InaBauer) return "bauer";
    const eagle = spreadEagle(s), opened = eagle && !this.wasEagle;
    this.wasEagle = eagle;
    if (opened) return "eagle";
    if (s.move !== MOVE.None) return null;
    if (this.fast > 2.2 && speed < 0.7) { this.fast = speed; return "stop"; }
    // A push let run: the last one was a good one, and there is no other behind it.
    if (!this.ran && this.sinceStroke > RUN_AFTER) { this.ran = true; if (c.swing.energy > 0.42 && speed > 2) return "push"; }
    const lean = Math.abs(s.lean);
    if (lean < SHALLOW) { this.edgeReady = true; this.edgeFor = 0; }
    this.edgeFor = lean > DEEP && speed > 2.4 && !stroking ? this.edgeFor + dt : 0;
    if (this.edgeReady && this.edgeFor > 0.14) { this.edgeReady = false; return "edge"; }
    if (!this.line && this.rest === 0 && this.sinceStroke > GLIDE_AFTER && speed > 1.8 && lean < 0.22) return "glide";
    return null;
  }

  // ── choosing a line ───────────────────────────────────────────────────────

  private begin(moment: Moment, s: SkaterState, c: CarriageContext): void {
    const strength = STRENGTH[moment], on = this.line;
    if (on && on.leaving < 0) {
      const settled = on.t > on.arrive + 0.35;
      if (!(strength > on.strength || settled && strength >= 3 && moment !== on.moment)) return;
    }
    const go = this.carriedBy(moment, s);
    // A touchdown and a checked turn are over in a tick or two: what they were is remembered, not felt.
    const kept = moment === "landing" ? 0.35 + clamp(s.landed.height, 0, 0.6) : moment === "exit" ? 0.5 : moment === "turn" ? 0.4 : 0;
    const force = saturate(Math.max(kept, Math.hypot(this.felt[0], this.felt[1], this.felt[2]) / FULL));
    const h = this.choose(moment, go, c, s.supportFoot === FOOT.Left);
    if (!h) return;
    const pace = this.paced(h.arrive, c);
    this.line = {
      h, clip: heritageFor(h, s.supportFoot), moment, strength, go, force, t: 0, pace, arrive: h.arrive / pace,
      hold: moment === "finish" ? 60 : h.hold * lerp(0.7, 1.15, saturate(c.expression)), leaving: -1,
    };
    this.recent = [h.id, ...this.recent].slice(0, 6);
    this.count++;
  }

  /**
   * Which way the arms are already travelling. They run on when the body is checked (a stop, a landing, the
   * end of a turn) and go with it when the body drives (a push, an edge). The first is what a dancer uses;
   * the second is what a dancer makes.
   */
  private carriedBy(moment: Moment, s: SkaterState): Vec3 {
    const speed = Math.hypot(s.vel.x, s.vel.y) || 1;
    // Where they are going, in their own frame: -1 the way they face, 1 backward.
    const along = -(s.vel.x * s.heading.x + s.vel.y * s.heading.y) / speed;
    const inside = this.turn > 0 ? -1 : 1, bend = saturate(Math.abs(this.turn) / 1.2) * inside;
    const free = s.supportFoot === FOOT.Right ? 1 : -1;
    let base: Vec3, own = 0;
    switch (moment) {
      case "push": base = [bend * 0.4, 0.3, along]; own = 0.6; break;
      case "glide": base = [bend * 0.5, 0.6, along * 0.45]; own = 0.3; break;
      // Round the curve: the outside arm sweeps across toward the middle of it.
      case "edge": base = [inside * 0.9, 0.3, along * 0.25]; own = 0.5; break;
      case "turn": base = [inside * 0.75, 0.25, -0.35]; own = -0.4; break;
      // The higher the jump, the more of it comes back up through the arms.
      case "landing": base = [free * 0.4, 0.3 + clamp(s.landed.height, 0, 0.8), -0.55]; own = -0.3; break;
      case "exit": base = [inside * 0.5, 0.55, 0.3]; own = -0.3; break;
      // Quick, they stream behind; slow, one reaches ahead.
      case "spiral": base = [0, 0.35, speed > 4.5 ? 0.9 : -0.8]; break;
      case "bauer": base = [0, 0.45, 0.85]; break;
      case "eagle": base = [inside * -0.7, 0.35, 0.2]; own = 0.3; break;
      case "stop": base = [0, 0.25, along]; own = -0.7; break;
      case "finish": base = [free * 0.3, 0.85, -0.3]; own = -0.3; break;
    }
    const k = own / FULL;
    return unit([base[0] + this.felt[0] * k, base[1] + this.felt[1] * k, base[2] + this.felt[2] * k]);
  }

  private choose(moment: Moment, go: Vec3, c: CarriageContext, mirrored: boolean): Heritage | null {
    let best: Heritage | null = null, most = -Infinity;
    const turning = Math.abs(this.turn) < 0.35 ? 0 : this.turn > 0 ? 1 : -1;
    const mine = this.own.length;
    for (let i = 0; i < mine + HERITAGE.length; i++) {
      const h = i < mine ? this.own[i] : HERITAGE[i - mine];
      if (!h.on.includes(moment)) continue;
      // Written for the right foot; on the left everything is its mirror.
      const lead: Vec3 = mirrored ? [-h.lead[0], h.lead[1], h.lead[2]] : h.lead, turn = mirrored ? -h.turn : h.turn;
      let score = 1.2 * dot3(go, lead) + 1.5 * h.style[c.style] + (i < mine ? 0.3 + 1.3 * c.boost : 0);
      if (turn !== 0 && turning !== 0) score += turn === turning ? 0.4 : -0.5;
      const ago = this.recent.indexOf(h.id);
      if (ago >= 0) score -= 1.7 / (ago + 1);
      // Two lines that suit equally well take turns, in an order that is the same every time it is skated.
      score += ((i * 37 + this.count * 17) % 53) / 53 * 0.3;
      if (score > most) { most = score; best = h; }
    }
    return best;
  }

  /** A little quicker or slower, so that it arrives with the music. */
  private paced(arrive: number, c: CarriageContext): number {
    if (!c.beat || c.beat.bpm <= 0) return 1;
    const beat = 60 / c.beat.bpm, soonest = c.time + arrive * 0.8;
    const at = c.beat.offset + Math.ceil((soonest - c.beat.offset) / beat) * beat - c.time;
    return at > 0 && at <= arrive * 1.3 ? arrive / at : 1;
  }

  /** Let a line go when it is done, or when the arms are needed for something else. */
  private release(s: SkaterState, dt: number): void {
    const line = this.line;
    if (!line) return;
    line.t += dt;
    if (line.leaving >= 0) {
      line.leaving += dt;
      if (line.leaving > LEAVES) { this.line = null; this.rest = 0.45; }
      return;
    }
    const inMove = MOVE_LINES.includes(line.moment);
    const over = inMove
      ? !(line.moment === "spiral" && s.move === MOVE.Spiral || line.moment === "bauer" && s.move === MOVE.InaBauer || line.moment === "eagle" && spreadEagle(s))
      : line.t > line.arrive + line.hold;
    const busy = s.fallen || s.jump.phase !== JUMP_PHASE.None || s.move === MOVE.Spin || s.move === MOVE.Turn || s.move === MOVE.Twizzle
      || s.strokeTime > 0 && line.t > 0.2 && line.moment !== "finish";
    if (over || busy) line.leaving = 0;
  }

  // ── drawing it ────────────────────────────────────────────────────────────

  private lined(line: Line, c: CarriageContext): LayerPose {
    const way = WAYS[c.style], at = line.t < line.arrive ? line.t * line.pace : line.h.arrive + (line.t - line.arrive);
    const p = sample(line.clip, at), seg: Partial<Record<Segment, Vec3>> = {};
    const far = (0.24 + 0.3 * line.force) * way.carry * (0.7 + 0.3 * c.boost);
    for (const [part, d] of Object.entries(p.seg ?? {}) as [Segment, Vec3][]) {
      const share = CARRIED[part] ?? 0;
      if (share === 0) { seg[part] = d; continue; }
      const k = far * share * through(line.t - (LATE[part] ?? 0), line.arrive);
      // The head goes with the arms from side to side; up and down it keeps the horizon.
      seg[part] = unit([d[0] + line.go[0] * k, d[1] + line.go[1] * k * (part === "head" ? 0.3 : 1), d[2] + line.go[2] * k]);
    }
    return {
      weight: SHOWS[line.moment] * way.weight * lerp(0.62, 1, saturate(c.boost)) * lerp(0.65, 1, saturate(c.expression)) * (1 - saturate(c.taken)),
      // A hard shove sets off quickly, a slow one like breathing.
      rate: way.rate * lerp(0.8, 1.45, line.force),
      // Arms that sweep to their left take the right shoulder forward with them.
      twist: (p.twist ?? 0) + line.go[0] * 9 * far * through(line.t, line.arrive),
      seg,
    };
  }

  /**
   * The boost's arms, driving for speed: as a leg goes out and back, the arm on its own side comes forward and the
   * other goes behind. Going forward without the boost the arms belong to the stride itself (the Godot client's
   * scripts/stride.gd: soft, low, a small sway), and this gives way to it. Backward, low and checked for the C-cuts.
   */
  private pumping(s: SkaterState, c: CarriageContext): LayerPose {
    const way = WAYS[c.style], w = c.swing, lag = clamp(w.rate * 0.05, -0.3, 0.3);
    const speed = Math.hypot(s.vel.x, s.vel.y);
    const along = speed > 0.2 ? (s.vel.x * s.heading.x + s.vel.y * s.heading.y) / speed : 1;
    const rev = saturate((-along - 0.15) / 0.55);
    const carry = lerp(0.14 + 0.18 * w.energy, 0.26, rev);
    const open = lerp(way.open * lerp(1, 0.82, saturate(c.boost)), Math.min(way.open + 0.08, 0.34), rev);
    const late = c.style === "contemporary" ? 0.07 : 0;
    const swingAmp = lerp(1, 0.28, rev);
    const arm = (side: -1 | 1, forward: number, behind: number): [Vec3, Vec3] => {
      const f = forward * swingAmp;
      const fold = way.bend + way.fold * Math.max(0, f + carry);
      return [hang(side, f + carry, open), hang(side, f + carry + fold - behind * swingAmp, open * (1 - 0.52 * Math.max(0, f + carry)))];
    };
    // The swing's angle is positive on her right foot's push (game/swing.ts): that is her right arm forward.
    const [upperArmL, forearmL] = arm(-1, -w.angle, -lag), [upperArmR, forearmR] = arm(1, w.angle + late * w.rate, lag);
    // Forward: a little toward the foot she is going onto. Reverse: deeper "chair sit" pitch with checked shoulders.
    const over = (s.strokeFoot === FOOT.Right ? 1 : -1) * lerp(-0.05, 0.06, rev) * saturate(w.load / 0.09);
    const ahead = lerp(0.08 + 0.12 * w.energy, 0.18 + 0.06 * w.energy, rev);
    return {
      weight: this.pumped * saturate(w.energy * 1.7) * way.weight * lerp(0.65 * rev, 1, saturate(c.boost)) * (1 - saturate(c.taken)),
      rate: way.rate * 1.7,
      // Checked shoulders while skating backward; going forward the shoulder goes with its arm, against the hips.
      twist: -w.angle * lerp(16, 6, rev),
      seg: { trunk: unit([over, 1, -ahead]), upperArmL, forearmL, upperArmR, forearmR },
    };
  }

  view(): CarriageView {
    const line = this.line, r = (v: number): number => Math.round(v * 1000) / 1000;
    const pose = this.pose && this.pose.weight > 0.01 ? tidy(this.pose) : null;
    return {
      pose,
      line: line && line.leaving < 0 ? { id: line.h.id, name: line.h.name, era: line.h.era, moment: line.moment, arrived: line.t >= line.arrive, own: this.own.includes(line.h) } : null,
      pump: r(this.pumped * saturate(this.pose && !line ? this.pose.weight : 0)),
      felt: [r(this.felt[0]), r(this.felt[1]), r(this.felt[2])],
    };
  }
}

/** A pose for the wire: three places are a tenth of a degree. */
export function tidy(p: LayerPose): LayerPose {
  const r = (v: number): number => Math.round(v * 1000) / 1000, seg: LayerPose["seg"] = {};
  for (const [part, d] of Object.entries(p.seg) as [Segment, Vec3][]) seg[part] = [r(d[0]), r(d[1]), r(d[2])];
  return { weight: r(p.weight), rate: r(p.rate), twist: r(p.twist), seg };
}

/** Both feet down and turned out past a right angle between them: a spread eagle, where the feet can turn (footMode). */
function spreadEagle(s: SkaterState): boolean {
  const f = s.footAngle;
  return f !== undefined && f[0] + f[1] > 2 && s.blade[0].inContact && s.blade[1].inContact;
}

/** An arm hanging, swung `forward` radians and opened `out` radians to its own side. */
function hang(side: -1 | 1, forward: number, out: number): Vec3 {
  const c = cos(out);
  return [side * sin(out), -cos(forward) * c, -sin(forward) * c];
}

/**
 * Where a part is along its own momentum, `t` seconds in: -1 drawn back against it, 0 in the pose. It passes the
 * pose once, by a third at the most, and comes back to it without passing again.
 */
function through(t: number, arrive: number): number {
  if (t <= 0) return -1;
  if (t < arrive) { const u = t / arrive; return -1 + 1.32 * u * u * (3 - 2 * u); }
  return 0.32 * Math.max(0, 1 - (t - arrive) / 0.55) ** 2;
}

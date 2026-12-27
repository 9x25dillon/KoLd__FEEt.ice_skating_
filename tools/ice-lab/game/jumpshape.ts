// game/jumpshape.ts — which jump this is about to be, and the body that goes with it.
//
// A judge names a jump from its last second on the ice. The solver names it later, at the takeoff
// (sim/jump.ts identify), so the clients could only draw one gather for all six. This reads the same edge
// the panel will, while it is still being skated, and hands out game/motion/jumps.ts's clips in order:
//
//   entry    the setup carriage, while a jump is being set up on the edge it needs
//   launch   the arms drawn and thrown, on the load's own clock
//   air      the position in flight, on the flight's
//
// It draws; it does not help. The jump is flown by the player, the boost and the solver, and in the air
// how far the arms are from the axis IS the physics, so the arms here close only as far as the solver
// has them closed. Weights are AUTHORED (L3).

import type { Params } from "../sim/params.ts";
import type { SkaterState } from "../sim/types.ts";
import { codeDir, codeSide, DIR, EDGE_CODE_NONE, FOOT, MOVE } from "../sim/types.ts";
import type { Foot } from "../sim/types.ts";
import { identify, JUMP, JUMP_NONE, JUMP_PHASE, jumpSense } from "../sim/jump.ts";
import { lerp, saturate } from "../sim/math.ts";
import type { LayerPose } from "./carriage.ts";
import { JUMP_CLIP_BY_ID, JUMP_SLUG } from "./motion/jumps.ts";
import type { AirPosition } from "./motion/jumps.ts";
import { sample } from "./motion/types.ts";
import type { Pose, Segment, Vec3 } from "./motion/types.ts";

export interface JumpShapeContext {
  /** 0..1. */
  boost: number;
  /** 0..1 (game/armfocus.ts). */
  expression: number;
  /** The jump the route is laid for, and 0..1 how close to its takeoff they are; null when none is. */
  planned: { kind: number; near: number } | null;
  /** How this skater likes to be in the air, when the flight has the room for it. */
  air: AirPosition;
}

/** s of load the launch clips are written over, and s of it before the arms are thrown. */
const LOAD = 0.32;
/** s that a spread eagle, a Bauer or a spiral still counts as where the jump came from. */
const CAME_FROM = 0.9;
/** Legs in the air belong to the layer; the arms only as far as the solver's own are in. */
const ARMS: readonly Segment[] = ["upperArmL", "forearmL", "upperArmR", "forearmR"];

export class JumpShape {
  pose: LayerPose | null = null;
  /** sim/jump.ts JUMP, or JUMP_NONE while it could still be anything. */
  kind: number = JUMP_NONE;
  phase: "none" | "entry" | "launch" | "air" = "none";
  private from = "";
  private fromFor = 0;
  private entryFor = 0;

  reset(): void { this.pose = null; this.kind = JUMP_NONE; this.phase = "none"; this.from = ""; this.fromFor = this.entryFor = 0; }

  tick(s: SkaterState, p: Params, c: JumpShapeContext, dt: number): void {
    this.fromFor = Math.max(0, this.fromFor - dt);
    if (s.move === MOVE.Spiral) { this.from = "jump.from.spiral"; this.fromFor = CAME_FROM; }
    else if (s.move === MOVE.InaBauer) { this.from = "jump.from.ina-bauer"; this.fromFor = CAME_FROM; }
    else if (s.footAngle && s.footAngle[0] + s.footAngle[1] > 2) { this.from = "jump.from.spread-eagle"; this.fromFor = CAME_FROM; }
    this.pose = null;
    const clockwise = jumpSense(s.jump) < 0;
    if (s.fallen) { this.phase = "none"; this.kind = JUMP_NONE; return; }
    if (s.jump.phase === JUMP_PHASE.Air) return this.fly(s, p, c, clockwise);
    if (s.jump.phase === JUMP_PHASE.Load) return this.launch(s, c, clockwise);
    this.approach(s, c, clockwise, dt);
  }

  /** The jump this edge would make: the panel's own table, read early. With no pick struck, a toe jump looks like its edge twin. */
  private reads(s: SkaterState, clockwise: boolean, planned: number): number {
    const code = s.blade[s.supportFoot].code;
    if (code === EDGE_CODE_NONE) return JUMP_NONE;
    const foot = (clockwise ? 1 - s.supportFoot : s.supportFoot) as Foot, dir = codeDir(code), side = codeSide(code);
    const bare = identify(foot, dir, side, false), picked = identify(foot, dir, side, true);
    if (s.jump.phase === JUMP_PHASE.Load && s.jump.toeInLoad) return picked !== JUMP_NONE ? picked : bare;
    // Told what is coming, believe it if the edge agrees.
    if (planned === bare || planned === picked) return planned;
    return bare !== JUMP_NONE ? bare : picked;
  }

  private approach(s: SkaterState, c: JumpShapeContext, clockwise: boolean, dt: number): void {
    const near = c.planned?.near ?? 0, planned = c.planned?.kind ?? JUMP_NONE;
    // Only on the way to a jump: ordinary skating is the carriage's.
    const ready = near > 0.35 && s.move === MOVE.None && s.strokeTime <= 0 && Math.hypot(s.vel.x, s.vel.y) > 1.8;
    const kind = ready ? this.reads(s, clockwise, planned) : JUMP_NONE;
    this.entryFor = kind !== JUMP_NONE && kind === planned ? this.entryFor + dt : 0;
    if (this.entryFor <= 0) { this.phase = "none"; this.kind = JUMP_NONE; return; }
    this.phase = "entry"; this.kind = kind;
    const id = this.fromFor > 0 ? this.from : `jump.${JUMP_SLUG[kind]}.entry`;
    const pose = this.clip(id, clockwise, 0);
    if (pose) this.show(pose, saturate(this.entryFor / 0.35) * saturate((near - 0.35) / 0.3) * lerp(0.55, 0.95, c.boost) * lerp(0.7, 1, c.expression), 5.5);
  }

  private launch(s: SkaterState, c: JumpShapeContext, clockwise: boolean): void {
    this.phase = "launch";
    const kind = this.reads(s, clockwise, c.planned?.kind ?? JUMP_NONE);
    if (kind !== JUMP_NONE) this.kind = kind;
    // A waltz jump, a hop, or an edge no jump leaves from: the Axel's gather going forward, the loop's going back.
    const k = this.kind !== JUMP_NONE ? this.kind : codeDir(s.blade[s.supportFoot].code) === DIR.Forward ? JUMP.Axel : JUMP.Loop;
    // The clip's middle key is the arms at the bottom of the throw: they get there as the knee is released, and no sooner.
    const pose = this.clip(`jump.${JUMP_SLUG[k]}.launch`, clockwise, 0.18 * saturate(s.jump.t / LOAD));
    if (pose) this.show(pose, lerp(0.6, 1, c.boost) * lerp(0.75, 1, c.expression), 14);
  }

  private fly(s: SkaterState, p: Params, c: JumpShapeContext, clockwise: boolean): void {
    this.phase = "air";
    if (s.jump.kind !== JUMP_NONE) this.kind = s.jump.kind;
    const u = saturate(s.jump.t / Math.max(0.15, s.jump.airTime)), turns = s.jump.airTime * s.jump.angMomentum / Math.max(0.2, s.jump.inertia) / (2 * Math.PI);
    const single = Math.abs(turns) < 1.35;
    const small = s.jump.kind === JUMP_NONE;
    const id = small ? "jump.waltz" : single ? (c.air === "delayed" && s.jump.kind === JUMP.Axel ? "jump.air.delayed" : "jump.air.open") : `jump.air.${c.air === "delayed" || c.air === "open" ? "tuck" : c.air}`;
    const pose = this.clip(id, clockwise, small ? 0.6 * u : u);
    if (!pose) return;
    // How far in the solver has the arms. A position overhead sits on the axis, so it may show as soon as they are.
    const closed = saturate((p.inertiaOpen - s.jump.inertia) / Math.max(0.01, p.inertiaOpen - p.jumpInertiaTucked));
    const seg: Partial<Record<Segment, Vec3>> = { ...pose.seg };
    if (!single && !small && closed < 0.25) for (const a of ARMS) delete seg[a];
    this.show({ ...pose, seg }, lerp(0.55, 1, c.boost) * (single || small ? 0.85 : lerp(0.45, 1, closed)), 16);
  }

  private clip(id: string, clockwise: boolean, t: number): Pose | null {
    const found = JUMP_CLIP_BY_ID.get(clockwise ? `${id}.cw` : id);
    return found ? sample(found, t) : null;
  }

  private show(pose: Pose, weight: number, rate: number): void {
    this.pose = { weight, rate, twist: pose.twist ?? 0, seg: { ...pose.seg } };
  }
}

/** Where they land: the other foot from the one a clockwise jumper would use. For a client that marks it. */
export const landingFoot = (s: SkaterState): Foot => jumpSense(s.jump) < 0 ? FOOT.Left : FOOT.Right;

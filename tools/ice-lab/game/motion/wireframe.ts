// tools/ice-lab/game/motion/wireframe.ts — Video-to-Wireframe coordinate schema
// and bidirectional translator into EDGEWORK's Pose / Clip / Track format.
//
// Presentation only: nothing here touches sim/solver.ts, Params, or scores.
// A 3D human pose / mesh extractor (e.g. GVHMR, WHAM, 4D-Humans, ViTPose-3D,
// or MediaPipe World Landmarks) emits timestamped 3D joint coordinates in
// `edgework-wireframe/1` JSON. Because EDGEWORK poses store unit bone
// directions in the skater's local frame (types.ts), subtracting adjacent
// joints transfers motion cleanly across different body heights and limb ratios.
//
// Masking ("arms-only" | "upper-body" | "full-body") lets noisy broadcast video
// drive upper-body dance expression over the physics-driven legs and blades
// without ever disturbing contact or scoring.

import {
  DEFAULT_RIG,
  TWIST_LIMIT,
  UP,
  RIGHT,
  clip,
  joints,
  norm,
  onIce,
} from "./types.ts";
import type { Category, Clip, Key, Pose, Rig, Segment, Vec3 } from "./types.ts";
import { TRACK_FPS, bakeTrack } from "./track.ts";
import type { Track } from "./track.ts";

export const WIREFRAME_SCHEMA = "edgework-wireframe/1";

export const WIREFRAME_JOINTS = [
  "pelvis", "hipL", "hipR", "kneeL", "kneeR", "ankleL", "ankleR", "toeL", "toeR",
  "chest", "neck", "crown", "shoulderL", "shoulderR", "elbowL", "elbowR", "wristL", "wristR",
] as const;
export type WireframeJoint = (typeof WIREFRAME_JOINTS)[number];

/** Anatomical bone graph (17 edges) for drawing a wireframe directly from coordinates. */
export const WIREFRAME_BONES: readonly (readonly [WireframeJoint, WireframeJoint])[] = [
  ["pelvis", "hipL"], ["hipL", "kneeL"], ["kneeL", "ankleL"], ["ankleL", "toeL"],
  ["pelvis", "hipR"], ["hipR", "kneeR"], ["kneeR", "ankleR"], ["ankleR", "toeR"],
  ["pelvis", "chest"], ["chest", "neck"], ["neck", "crown"],
  ["chest", "shoulderL"], ["shoulderL", "elbowL"], ["elbowL", "wristL"],
  ["chest", "shoulderR"], ["shoulderR", "elbowR"], ["elbowR", "wristR"],
];

export type CoordSpace = "skater-local" | "world-yup" | "world-zup";
export type MaskMode = "full-body" | "upper-body" | "arms-only";
export type WireframeProvenance = "pose-3d" | "mocap" | "synthetic-roundtrip";

export interface WireframeSourceMeta {
  readonly fps: number;
  readonly coordSpace: CoordSpace;
  readonly extractor: string;
  readonly cameraCompensated: boolean;
  readonly provenance: WireframeProvenance;
  readonly styleTag?: string;
  readonly discipline?: string;
  readonly note: string;
}

export interface WireframeFrame {
  readonly t: number;
  readonly joints: Partial<Record<WireframeJoint, Vec3>>;
  /** Optional per-joint detector confidence in 0..1 (omitted joints treated as 1.0). */
  readonly confidence?: Partial<Record<WireframeJoint, number>>;
  /** Optional world-space pelvis position (metres) for trajectory/air-time kinematics. */
  readonly rootWorld?: Vec3;
  /** Optional world-space facing yaw (radians) for spin-rate kinematics. */
  readonly rootYawRad?: number;
}

export interface WireframeSequence {
  readonly schema: string;
  readonly id: string;
  readonly name: string;
  readonly category: Category;
  readonly loop?: boolean;
  readonly tags?: readonly string[];
  readonly meta: WireframeSourceMeta;
  readonly frames: readonly WireframeFrame[];
}

export interface WireframeTranslateOptions {
  readonly mask?: MaskMode;
  readonly minConfidence?: number;
  readonly settleOnIce?: boolean;
  readonly rig?: Rig;
  /** Max angular change (degrees) skipped during keyframe reduction; 0 keeps every frame. */
  readonly simplifyDeg?: number;
}

export interface WireframeKinematics {
  readonly frames: number;
  readonly duration: number;
  readonly meanConfidence: number;
  readonly peakTrunkLeanDeg: number;
  readonly peakTwistDeg: number;
  readonly minArmSpreadM: number;
  readonly maxArmSpreadM: number;
  readonly pullInRatio: number;
  readonly peakYawRateRadS: number;
  readonly airborneFrames: number;
}

const RAD = Math.PI / 180;

const MASK_SEGMENTS: Readonly<Record<MaskMode, readonly Segment[]>> = {
  "full-body": [
    "trunk", "head",
    "upperArmL", "forearmL", "upperArmR", "forearmR",
    "thighL", "shinL", "footL", "thighR", "shinR", "footR",
  ],
  "upper-body": ["trunk", "head", "upperArmL", "forearmL", "upperArmR", "forearmR"],
  "arms-only": ["upperArmL", "forearmL", "upperArmR", "forearmR"],
};

const SEGMENT_ENDPOINTS: Readonly<Record<Segment, readonly [WireframeJoint, WireframeJoint]>> = {
  trunk: ["pelvis", "chest"],
  head: ["neck", "crown"],
  upperArmL: ["shoulderL", "elbowL"],
  forearmL: ["elbowL", "wristL"],
  upperArmR: ["shoulderR", "elbowR"],
  forearmR: ["elbowR", "wristR"],
  thighL: ["hipL", "kneeL"],
  shinL: ["kneeL", "ankleL"],
  footL: ["ankleL", "toeL"],
  thighR: ["hipR", "kneeR"],
  shinR: ["kneeR", "ankleR"],
  footR: ["ankleR", "toeR"],
};

function sub(a: Vec3, b: Vec3): Vec3 { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function dot(a: Vec3, b: Vec3): number { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function len(a: Vec3): number { return Math.hypot(a[0], a[1], a[2]); }
function mid(a: Vec3, b: Vec3): Vec3 { return [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5]; }

/** Converts incoming coordinates into right-handed Y-up (EDGEWORK / Godot frame). */
export function toYUp(v: Vec3, space: CoordSpace): Vec3 {
  if (space === "world-zup") return [v[0], v[2], -v[1]];
  return [v[0], v[1], v[2]];
}

function jointAt(
  frame: WireframeFrame,
  name: WireframeJoint,
  space: CoordSpace,
  minConfidence: number,
): Vec3 | null {
  const raw = frame.joints[name];
  if (!raw) return null;
  const conf = frame.confidence?.[name] ?? 1;
  if (!Number.isFinite(conf) || conf < minConfidence) return null;
  if (!Number.isFinite(raw[0]) || !Number.isFinite(raw[1]) || !Number.isFinite(raw[2])) return null;
  return toYUp(raw, space);
}

/**
 * Builds the skater's local orthonormal basis `{ right, up, back }` in Y-up space:
 * +x to her right, +y up, +z behind her (she faces -z), matching `motion/types.ts`.
 * When `coordSpace === "skater-local"`, returns the canonical basis directly.
 */
export function extractSkaterBasis(
  frame: WireframeFrame,
  space: CoordSpace,
  minConfidence = 0.25,
): { right: Vec3; up: Vec3; back: Vec3 } {
  if (space === "skater-local") {
    return { right: RIGHT, up: UP, back: [0, 0, 1] };
  }
  const hipL = jointAt(frame, "hipL", space, minConfidence);
  const hipR = jointAt(frame, "hipR", space, minConfidence);
  const shL = jointAt(frame, "shoulderL", space, minConfidence);
  const shR = jointAt(frame, "shoulderR", space, minConfidence);
  const pelvis = jointAt(frame, "pelvis", space, minConfidence) ?? (hipL && hipR ? mid(hipL, hipR) : null);
  const chest = jointAt(frame, "chest", space, minConfidence) ?? (shL && shR ? mid(shL, shR) : null);

  const rawRight = hipL && hipR ? sub(hipR, hipL) : shL && shR ? sub(shR, shL) : RIGHT;
  // Horizontal heading stays level with the ice plane so trunk lean stays visible in local space.
  const flatRight: Vec3 = Math.hypot(rawRight[0], rawRight[2]) > 1e-4
    ? norm([rawRight[0], 0, rawRight[2]])
    : RIGHT;
  const up: Vec3 = UP;
  // Right-handed: right x up = back (+z when right=[1,0,0], up=[0,1,0]).
  const back = norm(cross(flatRight, up));
  // Ensure pelvis->chest aligns roughly with +up if inverted.
  if (pelvis && chest && len(sub(chest, pelvis)) < 1e-4) {
    return { right: flatRight, up, back };
  }
  return { right: flatRight, up, back };
}

function projectToLocal(v: Vec3, basis: { right: Vec3; up: Vec3; back: Vec3 }): Vec3 {
  return [dot(v, basis.right), dot(v, basis.up), dot(v, basis.back)];
}

/**
 * Converts a single 3D wireframe coordinate frame into an EDGEWORK `Pose`.
 * Proportions are discarded by normalizing each bone vector, so motion from any
 * athlete retargets cleanly onto any skater rig without limb stretching.
 */
export function wireframeFrameToPose(
  frame: WireframeFrame,
  space: CoordSpace = "world-yup",
  opts: WireframeTranslateOptions = {},
): Pose {
  const mask: MaskMode = opts.mask ?? "full-body";
  const minConf = opts.minConfidence ?? 0.35;
  const rig = opts.rig ?? DEFAULT_RIG;
  const basis = extractSkaterBasis(frame, space, minConf);

  const get = (j: WireframeJoint) => jointAt(frame, j, space, minConf);
  const hipL = get("hipL"), hipR = get("hipR");
  const shL = get("shoulderL"), shR = get("shoulderR");
  const pelvis = get("pelvis") ?? (hipL && hipR ? mid(hipL, hipR) : null);
  const chest = get("chest") ?? (shL && shR ? mid(shL, shR) : null);
  const neck = get("neck") ?? chest;

  const resolved: Partial<Record<WireframeJoint, Vec3>> = {};
  for (const j of WIREFRAME_JOINTS) {
    const v = get(j);
    if (v) resolved[j] = v;
  }
  if (pelvis && !resolved.pelvis) resolved.pelvis = pelvis;
  if (chest && !resolved.chest) resolved.chest = chest;
  if (neck && !resolved.neck) resolved.neck = neck;

  const allowed = MASK_SEGMENTS[mask];
  const seg: Partial<Record<Segment, Vec3>> = {};
  for (const name of allowed) {
    const [aName, bName] = SEGMENT_ENDPOINTS[name];
    const a = resolved[aName], b = resolved[bName];
    if (!a || !b) continue;
    const diff = sub(b, a);
    if (len(diff) < 1e-4) continue;
    seg[name] = norm(projectToLocal(diff, basis));
  }

  let twist: number | undefined;
  if (mask !== "arms-only" && shL && shR && hipL && hipR) {
    const hipLine = projectToLocal(sub(hipR, hipL), basis);
    const shLine = projectToLocal(sub(shR, shL), basis);
    const trunkDir = seg.trunk ?? UP;
    const orth = (v: Vec3): Vec3 => {
      const d = dot(v, trunkDir);
      return [v[0] - trunkDir[0] * d, v[1] - trunkDir[1] * d, v[2] - trunkDir[2] * d];
    };
    const h0 = orth(hipLine), s0 = orth(shLine);
    if (len(h0) > 1e-4 && len(s0) > 1e-4) {
      const hn = norm(h0), sn = norm(s0);
      const c = Math.max(-1, Math.min(1, dot(hn, sn)));
      // Positive twist = right shoulder back (+z), matching types.ts joints().
      const sgn = -dot(cross(hn, sn), trunkDir);
      const deg = Math.atan2(sgn, c) / RAD;
      if (Math.abs(deg) > 0.25) {
        twist = Math.max(-TWIST_LIMIT, Math.min(TWIST_LIMIT, deg));
      }
    }
  }

  const out: Pose = { seg };
  if (twist !== undefined) out.twist = twist;

  if (mask === "full-body" && pelvis) {
    // Pelvis height above the lowest detected ankle/toe (or y=0 if already grounded).
    const floorCandidates: number[] = [];
    for (const j of ["ankleL", "ankleR"] as const) {
      if (resolved[j]) floorCandidates.push(resolved[j][1] - rig.ankleHeight);
    }
    for (const j of ["toeL", "toeR"] as const) {
      if (resolved[j]) floorCandidates.push(resolved[j][1]);
    }
    const ground = floorCandidates.length > 0 ? Math.min(0, ...floorCandidates) : 0;
    const height = pelvis[1] - ground;
    if (Number.isFinite(height) && height > 0.05) {
      out.pelvis = height;
    }
    if (hipL && hipR && len(sub(hipR, hipL)) > 1e-4) {
      out.pelvisRight = norm(projectToLocal(sub(hipR, hipL), basis));
    }
    if (chest && len(sub(chest, pelvis)) > 1e-4) {
      out.pelvisUp = norm(projectToLocal(sub(chest, pelvis), basis));
    }
  }

  return opts.settleOnIce !== false ? onIce(out, rig) : out;
}

function maxPoseAngleDeg(a: Pose, b: Pose): number {
  let worst = 0;
  for (const k of Object.keys({ ...a.seg, ...b.seg }) as Segment[]) {
    const va = a.seg?.[k], vb = b.seg?.[k];
    if (!va || !vb) continue;
    const d = Math.max(-1, Math.min(1, dot(norm(va), norm(vb))));
    const deg = Math.acos(d) / RAD;
    if (deg > worst) worst = deg;
  }
  if (a.twist !== undefined && b.twist !== undefined) {
    worst = Math.max(worst, Math.abs(a.twist - b.twist));
  }
  return worst;
}

/** Validates a wireframe sequence before conversion or export. */
export function validateWireframeSequence(seq: WireframeSequence): string[] {
  const issues: string[] = [];
  if (!seq || seq.schema !== WIREFRAME_SCHEMA) issues.push(`expected schema ${WIREFRAME_SCHEMA}`);
  if (!seq?.id) issues.push("missing sequence id");
  if (!seq?.meta || !(seq.meta.fps > 0)) issues.push("meta.fps must be positive");
  if (!Array.isArray(seq?.frames) || seq.frames.length === 0) issues.push("frames must be non-empty");
  for (let i = 1; i < (seq?.frames?.length ?? 0); i++) {
    if (seq.frames[i].t < seq.frames[i - 1].t) {
      issues.push(`frame ${i} timestamp ${seq.frames[i].t} precedes frame ${i - 1}`);
      break;
    }
  }
  return issues;
}

/** Converts a `WireframeSequence` into an EDGEWORK `Clip` ready for `game/motion/player.ts`. */
export function wireframeToClip(seq: WireframeSequence, opts: WireframeTranslateOptions = {}): Clip {
  const issues = validateWireframeSequence(seq);
  if (issues.length > 0) throw new Error(`Invalid wireframe sequence: ${issues.join("; ")}`);

  const t0 = seq.frames[0].t;
  const poses = seq.frames.map(f => ({
    t: Math.max(0, f.t - t0),
    pose: wireframeFrameToPose(f, seq.meta.coordSpace, opts),
  }));

  const simplifyDeg = opts.simplifyDeg ?? 0;
  const kept: Key[] = [];
  for (let i = 0; i < poses.length; i++) {
    const isEdge = i === 0 || i === poses.length - 1;
    if (isEdge || simplifyDeg <= 0 || maxPoseAngleDeg(kept[kept.length - 1].pose, poses[i].pose) >= simplifyDeg) {
      kept.push({ t: poses[i].t, pose: poses[i].pose, ease: "linear" });
    }
  }

  const tags = [
    ...(seq.tags ?? []),
    `wireframe:${seq.meta.provenance}`,
    ...(seq.meta.styleTag ? [`style:${seq.meta.styleTag}`] : []),
  ];
  return clip(seq.id, seq.name, seq.category, kept, {
    loop: seq.loop ?? false,
    tags,
    note: `${seq.meta.note} [${seq.meta.extractor}, mask=${opts.mask ?? "full-body"}]`,
  });
}

/** Converts a `WireframeSequence` directly into a fixed-rate `Track` for Godot / Unreal playback. */
export function wireframeToTrack(
  seq: WireframeSequence,
  opts: WireframeTranslateOptions = {},
  fps = TRACK_FPS,
): Track {
  return bakeTrack(wireframeToClip(seq, opts), fps);
}

/**
 * Extracts mathematical kinematics directly from 3D wireframe coordinates:
 * lean depth, shoulder twist, arm pull-in ratio, estimated spin yaw rate, and air frames.
 */
export function measureWireframeKinematics(seq: WireframeSequence): WireframeKinematics {
  const issues = validateWireframeSequence(seq);
  if (issues.length > 0) throw new Error(`Invalid wireframe sequence: ${issues.join("; ")}`);

  const space = seq.meta.coordSpace;
  let confSum = 0, confCount = 0;
  let peakTrunkLeanDeg = 0, peakTwistDeg = 0;
  let minArmSpreadM = Infinity, maxArmSpreadM = 0;
  let peakYawRateRadS = 0;
  let airborneFrames = 0;
  let prevYaw: number | null = null;
  let prevT: number | null = null;

  // Estimate baseline ice floor from lowest ankle across the clip.
  let minAnkleY = Infinity;
  for (const f of seq.frames) {
    for (const j of ["ankleL", "ankleR"] as const) {
      const p = jointAt(f, j, space, 0.35);
      if (p && p[1] < minAnkleY) minAnkleY = p[1];
    }
  }

  for (const f of seq.frames) {
    for (const j of WIREFRAME_JOINTS) {
      if (f.joints[j]) {
        confSum += f.confidence?.[j] ?? 1;
        confCount++;
      }
    }
    const pose = wireframeFrameToPose(f, space, { mask: "full-body", settleOnIce: false });
    if (pose.seg?.trunk) {
      const leanDeg = Math.acos(Math.max(-1, Math.min(1, dot(norm(pose.seg.trunk), UP)))) / RAD;
      if (leanDeg > peakTrunkLeanDeg) peakTrunkLeanDeg = leanDeg;
    }
    if (pose.twist !== undefined && Math.abs(pose.twist) > peakTwistDeg) {
      peakTwistDeg = Math.abs(pose.twist);
    }
    const wL = jointAt(f, "wristL", space, 0.35);
    const wR = jointAt(f, "wristR", space, 0.35);
    if (wL && wR) {
      const spread = len(sub(wR, wL));
      if (spread < minArmSpreadM) minArmSpreadM = spread;
      if (spread > maxArmSpreadM) maxArmSpreadM = spread;
    }

    // Yaw rate from explicit rootYawRad or hip line orientation in world XZ.
    let yaw: number | null = f.rootYawRad ?? null;
    if (yaw === null) {
      const hL = jointAt(f, "hipL", space, 0.35), hR = jointAt(f, "hipR", space, 0.35);
      if (hL && hR) {
        const d = sub(hR, hL);
        if (Math.hypot(d[0], d[2]) > 1e-4) yaw = Math.atan2(d[2], d[0]);
      }
    }
    if (yaw !== null && prevYaw !== null && prevT !== null && f.t > prevT) {
      let dy = yaw - prevYaw;
      while (dy > Math.PI) dy -= 2 * Math.PI;
      while (dy < -Math.PI) dy += 2 * Math.PI;
      const rate = Math.abs(dy / (f.t - prevT));
      if (rate > peakYawRateRadS) peakYawRateRadS = rate;
    }
    if (yaw !== null) { prevYaw = yaw; prevT = f.t; }

    // Airborne candidate: both ankles clearly > 12 cm above observed ice floor.
    const aL = jointAt(f, "ankleL", space, 0.35), aR = jointAt(f, "ankleR", space, 0.35);
    if (Number.isFinite(minAnkleY) && aL && aR && aL[1] - minAnkleY > 0.12 && aR[1] - minAnkleY > 0.12) {
      airborneFrames++;
    }
  }

  const duration = seq.frames[seq.frames.length - 1].t - seq.frames[0].t;
  const safeMin = Number.isFinite(minArmSpreadM) ? minArmSpreadM : 0;
  return {
    frames: seq.frames.length,
    duration,
    meanConfidence: confCount > 0 ? confSum / confCount : 0,
    peakTrunkLeanDeg,
    peakTwistDeg,
    minArmSpreadM: safeMin,
    maxArmSpreadM,
    pullInRatio: maxArmSpreadM > 1e-4 ? safeMin / maxArmSpreadM : 1,
    peakYawRateRadS,
    airborneFrames,
  };
}

// ── Export: Pose / Clip -> Wireframe (round-trip & math-driven visualization) ─

/** Converts an EDGEWORK `Pose` into a 18-joint `WireframeFrame` using forward kinematics. */
export function poseToWireframeFrame(pose: Pose, t: number, rig: Rig = DEFAULT_RIG): WireframeFrame {
  const j = joints(pose, rig);
  const out: Partial<Record<WireframeJoint, Vec3>> = {};
  for (const name of WIREFRAME_JOINTS) out[name] = j[name];
  return { t, joints: out };
}

/** Exports any EDGEWORK `Clip` into a `WireframeSequence` for inspection or synthetic ground truth. */
export function clipToWireframe(c: Clip, fps = TRACK_FPS, rig: Rig = DEFAULT_RIG): WireframeSequence {
  const tr = bakeTrack(c, fps);
  return {
    schema: WIREFRAME_SCHEMA,
    id: c.id,
    name: c.name,
    category: c.category,
    loop: c.loop,
    tags: c.tags,
    meta: {
      fps: tr.fps,
      coordSpace: "skater-local",
      extractor: "edgework-fk",
      cameraCompensated: true,
      provenance: "synthetic-roundtrip",
      note: c.note,
    },
    frames: tr.poses.map((p, i) => poseToWireframeFrame(p, i / tr.fps, rig)),
  };
}

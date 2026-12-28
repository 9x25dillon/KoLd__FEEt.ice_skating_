import type { SkaterState } from "../sim/types.ts";

export interface AuroraGate {
  x: number;
  y: number;
  angle: number;
}

export interface AuroraCompanion {
  x: number;
  y: number;
  z: number;
  heading: number;
  lean: number;
  arms: number;
  phase: number;
}

/** Pose coordinates are relative to the player's travel: x is side-to-side,
 * y is forward/back, z is lift, and heading is a relative angle in radians. */
export interface AuroraReferenceKeyframe {
  t: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  lean: number;
  arms: number;
}

export interface AuroraReference {
  name: string;
  keyframes: readonly AuroraReferenceKeyframe[];
  /** The original clip name, kept as provenance without copying the media. */
  sourceFile?: string;
  /** Honest description of how this browser-ready pose pass was made. */
  sourceNote?: string;
}

/**
 * Browser-ready pose passes for the two supplied clips in edgework-takes/raw.
 * These are deliberately small, hand-authored landmarks from the inspected
 * footage; they are not a claim of automatic pose estimation.
 */
export const AURORA_REFERENCE_LIBRARY: readonly AuroraReference[] = [
  {
    name: "Amber Glenn · triple loop",
    sourceFile: "ref_amber-glenn-triple-loop_CC-BY-4.0.webm",
    sourceNote: "Hand-authored pose pass from the supplied 3.55s clip: glide, crouch, flight, landing, and extended exit.",
    keyframes: [
      { t: 0, x: 3.1, y: 0, z: 0, heading: 0, lean: .25, arms: .95 },
      { t: .8, x: 3.05, y: .12, z: 0, heading: .35, lean: .05, arms: .55 },
      { t: 1.45, x: 3.05, y: .22, z: 1.05, heading: 2.8, lean: 0, arms: .18 },
      { t: 2.35, x: 3.1, y: .18, z: .28, heading: 5.6, lean: .2, arms: .38 },
      { t: 3.5, x: 3.15, y: .05, z: .04, heading: 6.25, lean: .55, arms: 1.05 },
    ],
  },
  {
    name: "Nina Pinzarrone · spins",
    sourceFile: "ref_nina-pinzarrone-spins_CC-BY-4.0.webm",
    sourceNote: "Hand-authored pose pass from the supplied 13.79s clip: spiral, layback, and catch-foot spin shapes.",
    keyframes: [
      { t: 0, x: 3.1, y: 0, z: .03, heading: 0, lean: .55, arms: 1.05 },
      { t: 2, x: 3.1, y: .1, z: .04, heading: .7, lean: .2, arms: .85 },
      { t: 4, x: 3.1, y: .16, z: .04, heading: 1.5, lean: .08, arms: .45 },
      { t: 6, x: 3.1, y: .08, z: .08, heading: 2.3, lean: -.55, arms: 1.1 },
      { t: 8, x: 3.1, y: .02, z: .06, heading: 3.05, lean: -.75, arms: .9 },
      { t: 10, x: 3.1, y: 0, z: .05, heading: 3.85, lean: -.55, arms: .75 },
      { t: 11.5, x: 3.1, y: .1, z: .08, heading: 4.55, lean: .15, arms: 1.05 },
      { t: 13.7, x: 3.1, y: .18, z: .06, heading: 5.55, lean: .2, arms: 1.1 },
    ],
  },
];

/** Return the matching pose pass for a picked clip, if it is one of ours. */
export function referenceForVideoName(filename: string): AuroraReference | null {
  const normalized = filename.toLowerCase();
  if (normalized.includes("amber") && normalized.includes("triple-loop")) return AURORA_REFERENCE_LIBRARY[0];
  if (normalized.includes("nina") && normalized.includes("spins")) return AURORA_REFERENCE_LIBRARY[1];
  return null;
}

export function parseAuroraReference(raw: string, name = "Performance reference"): AuroraReference {
  const parsed: unknown = JSON.parse(raw);
  const source = Array.isArray(parsed) ? parsed : parsed && typeof parsed === "object" && "keyframes" in parsed
    ? (parsed as { keyframes: unknown }).keyframes
    : parsed && typeof parsed === "object" && "frames" in parsed ? (parsed as { frames: unknown }).frames : null;
  if (!Array.isArray(source) || source.length === 0) throw new Error("Reference JSON needs a non-empty keyframes array.");
  const keyframes = source.map((frame, index) => {
    if (!frame || typeof frame !== "object") throw new Error(`Reference frame ${index + 1} is not an object.`);
    const value = frame as Record<string, unknown>;
    const number = (key: string, fallback: number): number => {
      const candidate = Number(value[key]);
      return Number.isFinite(candidate) ? candidate : fallback;
    };
    const t = number("t", index / 30);
    if (t < 0) throw new Error(`Reference frame ${index + 1} has a negative time.`);
    return { t, x: number("x", 3.1), y: number("y", 0), z: Math.max(0, number("z", 0)), heading: number("heading", 0), lean: number("lean", 0), arms: number("arms", .5) };
  }).sort((a, b) => a.t - b.t);
  return { name, keyframes };
}

function sampleReference(reference: AuroraReference, time: number): AuroraReferenceKeyframe {
  const frames = reference.keyframes;
  if (frames.length === 1) return frames[0];
  const duration = Math.max(frames[frames.length - 1].t, 1 / 30);
  const t = time % duration;
  let next = frames.findIndex(frame => frame.t >= t);
  if (next <= 0) return frames[0];
  if (next < 0) next = frames.length - 1;
  const before = frames[next - 1], after = frames[next];
  const span = Math.max(after.t - before.t, 1 / 1000);
  const mix = Math.max(0, Math.min(1, (t - before.t) / span));
  const lerp = (a: number, b: number) => a + (b - a) * mix;
  return { t, x: lerp(before.x, after.x), y: lerp(before.y, after.y), z: lerp(before.z, after.z), heading: lerp(before.heading, after.heading), lean: lerp(before.lean, after.lean), arms: lerp(before.arms, after.arms) };
}

/** A quiet night route that loops under the aurora without leaving the rink. */
export const AURORA_GATES: readonly AuroraGate[] = [
  { x: -11, y: 6, angle: 0.35 },
  { x: -4, y: 12, angle: 0.15 },
  { x: 4, y: 16, angle: -0.3 },
  { x: 13, y: 13, angle: -0.8 },
  { x: 15, y: 22, angle: 0.25 },
  { x: 8, y: 29, angle: 2.3 },
  { x: -2, y: 35, angle: 2.85 },
  { x: -14, y: 38, angle: -0.1 },
];

export class AuroraCourse {
  index = 0;
  cleared = 0;
  score = 0;
  results: boolean[] = [];
  message = "Skate beneath the aurora. Your constellation partner is beside you.";
  toast = 0;
  readonly companion: AuroraCompanion = { x: -3, y: 4.5, z: 0, heading: 0, lean: 0, arms: .5, phase: 0 };
  reference: AuroraReference | null;
  private referenceTime = 0;

  constructor(reference: AuroraReference | null = null) { this.reference = reference; }

  setReference(reference: AuroraReference | null): void {
    this.reference = reference;
    this.referenceTime = 0;
    this.message = reference ? `Mimicking ${reference.name} · the hologram will loop its keyframes.` : "Back to the live constellation partner.";
    this.toast = 3;
  }

  get done(): boolean { return this.index === AURORA_GATES.length; }
  get target(): AuroraGate { return AURORA_GATES[Math.min(this.index, AURORA_GATES.length - 1)]; }
  get title(): string {
    return this.done ? `Aurora Drift complete · ${this.cleared}/${AURORA_GATES.length}`
      : this.index < 2 ? "Find the first star" : this.index < 5 ? "Follow the aurora" : "Dance with your echo";
  }
  get hint(): string {
    return this.done ? "The lights remember your line. R to skate Aurora Drift again."
      : this.index < 2 ? "Your hologram partner mirrors your pace. Carve gently toward the first star gate."
      : this.reference ? `Reference mimic: ${this.reference.name}. Stay beside the hologram and compare the line.`
      : "Stay beside the hologram and let your edge draw a clean reflection on the ice.";
  }

  sample(s: SkaterState, dt: number): void {
    this.toast = Math.max(0, this.toast - dt);
    this.companion.phase += dt;
    this.referenceTime += dt;
    const speed = Math.hypot(s.vel.x, s.vel.y);
    const direction = speed > 0.2 ? { x: s.vel.x / speed, y: s.vel.y / speed } : s.heading;
    const side = { x: -direction.y, y: direction.x };
    const pose = this.reference ? sampleReference(this.reference, this.referenceTime) : null;
    const desired = {
      x: s.pos.x + side.x * (pose?.x ?? 3.1) + direction.x * (pose?.y ?? -0.15),
      y: s.pos.y + side.y * (pose?.x ?? 3.1) + direction.y * (pose?.y ?? -0.15),
    };
    const follow = Math.min(1, dt * 4.5);
    this.companion.x += (desired.x - this.companion.x) * follow;
    this.companion.y += (desired.y - this.companion.y) * follow;
    this.companion.heading = Math.atan2(direction.y, direction.x) + (pose?.heading ?? 0);
    this.companion.z = pose ? pose.z : Math.max(0, s.jump.z * 0.9 + Math.sin(this.companion.phase * 3.2) * 0.025);
    this.companion.lean = pose?.lean ?? 0;
    this.companion.arms = pose?.arms ?? .5;
    if (s.fallen || this.done) return;

    const gate = this.target;
    if (Math.hypot(s.pos.x - gate.x, s.pos.y - gate.y) < 2.6) {
      this.results.push(true);
      this.index++;
      this.cleared++;
      this.score += 300;
      this.message = "STAR GATE HELD · +300 · your echo is still with you";
      this.toast = 2.5;
    }
  }
}

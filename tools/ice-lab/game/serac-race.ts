// Serac Descent Act I race rules. The locked track and the solver surface stay in their
// owning modules; this class only interprets a skater's position on the track.
import { raceTrack } from "./serac-tracks.ts";

export const SERAC_TRACK_ID = "serac-act1-v2";
export const SERAC_FINISH_DISTANCE_M = 250;
export const SERAC_PUSH_SPEED_LIMIT_MPS = 5;
export const SERAC_EDGE_RESET_BEHIND_M = 4;
export const SERAC_EDGE_RESET_SPEED_MPS = 4;
export const SERAC_EDGE_RESET_PENALTY_S = 2.5;

export interface SeracVec2 {
  x: number;
  y: number;
}

export interface SeracTrackSample {
  s: number;
  x: number;
  y: number;
  hx: number;
  hy: number;
  widthLeft: number;
  widthRight: number;
  [key: string]: unknown;
}

export interface SeracTrack {
  lut: readonly SeracTrackSample[];
  [key: string]: unknown;
}

export interface SeracProjection {
  s: number;
  lateral: number;
  within: boolean;
  segmentIndex: number;
  t: number;
}

export interface SeracResetPlacement {
  s: number;
  position: SeracVec2;
  heading: SeracVec2;
  velocity: SeracVec2;
}

export interface SeracRaceStep {
  projection: SeracProjection;
  reset: SeracResetPlacement | null;
  finished: boolean;
}

export interface SeracRaceSnapshot {
  time: number;
  distance: number;
  speed: number;
  bestTime: number | null;
  finished: boolean;
  finishTime: number | null;
  resetCount: number;
  ghostable: boolean;
  pushingWorks: boolean;
}

export interface SeracState {
  pos: SeracVec2;
  vel: SeracVec2;
}

const clamp = (value: number, lo: number, hi: number): number =>
  Math.max(lo, Math.min(hi, value));

function unit(x: number, y: number): SeracVec2 {
  const length = Math.hypot(x, y);
  return length > 1e-12 ? { x: x / length, y: y / length } : { x: 1, y: 0 };
}

function trackSamples(track: SeracTrack): readonly SeracTrackSample[] {
  if (!track || !Array.isArray(track.lut) || track.lut.length < 2)
    throw new Error("Serac track needs at least two LUT samples");
  return track.lut;
}

export function seracTrack(): SeracTrack {
  return raceTrack(SERAC_TRACK_ID) as SeracTrack;
}

export function projectTrack(
  track: SeracTrack,
  position: SeracVec2,
): SeracProjection {
  const samples = trackSamples(track);
  let bestDistance = Infinity;
  let best: SeracProjection | null = null;

  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i],
      b = samples[i + 1];
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    if (lengthSquared <= 1e-20) continue;
    const rawT =
      ((position.x - a.x) * dx + (position.y - a.y) * dy) / lengthSquared;
    const t = i === samples.length - 2 && rawT > 1 ? rawT : clamp(rawT, 0, 1);
    const px = a.x + dx * t,
      py = a.y + dy * t;
    const distance = (position.x - px) ** 2 + (position.y - py) ** 2;
    if (distance >= bestDistance) continue;

    const u = clamp(t, 0, 1);
    const left = a.widthLeft + (b.widthLeft - a.widthLeft) * u;
    const right = a.widthRight + (b.widthRight - a.widthRight) * u;
    const lateral =
      (dx * (position.y - a.y) - dy * (position.x - a.x)) /
      Math.sqrt(lengthSquared);
    bestDistance = distance;
    best = {
      s: a.s + (b.s - a.s) * t,
      lateral,
      within: lateral <= left && lateral >= -right,
      segmentIndex: i,
      t,
    };
  }

  if (!best) throw new Error("Serac track has no usable LUT segment");
  return best;
}

export function pointAtS(
  track: SeracTrack,
  distance: number,
): SeracResetPlacement {
  const samples = trackSamples(track);
  const target = clamp(distance, samples[0].s, samples.at(-1)!.s);
  let i = samples.length - 2;
  for (let j = 0; j < samples.length - 1; j++) {
    if (target <= samples[j + 1].s) {
      i = j;
      break;
    }
  }

  const a = samples[i],
    b = samples[i + 1];
  const span = b.s - a.s;
  const t = span > 0 ? clamp((target - a.s) / span, 0, 1) : 0;
  const ha = unit(a.hx, a.hy),
    hb = unit(b.hx, b.hy);
  const direction = unit(ha.x + (hb.x - ha.x) * t, ha.y + (hb.y - ha.y) * t);
  return {
    s: target,
    position: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t },
    heading: direction,
    velocity: {
      x: direction.x * SERAC_EDGE_RESET_SPEED_MPS,
      y: direction.y * SERAC_EDGE_RESET_SPEED_MPS,
    },
  };
}

export class SeracRace {
  readonly track: SeracTrack;
  readonly finishDistance = SERAC_FINISH_DISTANCE_M;
  readonly bestTime: number | null;
  time = 0;
  distance = 0;
  finished = false;
  finishTime: number | null = null;
  resetCount = 0;
  ghostable = true;
  lastReset: SeracResetPlacement | null = null;
  pushingWorks = true;
  constructor(
    track: SeracTrack = seracTrack(),
    bestTime: number | null = null,
  ) {
    trackSamples(track);
    if (track.lut.at(-1)!.s < SERAC_FINISH_DISTANCE_M)
      throw new Error("Serac track is shorter than the race finish");
    this.track = track;
    this.bestTime =
      typeof bestTime === "number" && Number.isFinite(bestTime) && bestTime > 0
        ? bestTime
        : null;
  }

  start(state: SeracState): void {
    const projection = projectTrack(this.track, state.pos);
    this.time = 0;
    this.distance = clamp(projection.s, 0, this.finishDistance);
    this.finished = false;
    this.finishTime = null;
    this.resetCount = 0;
    this.ghostable = true;
    this.lastReset = null;
    this.pushingWorks =
      Math.hypot(state.vel.x, state.vel.y) < SERAC_PUSH_SPEED_LIMIT_MPS;
  }

  step(state: SeracState, dt: number): SeracRaceStep {
    if (!Number.isFinite(dt) || dt < 0)
      throw new Error("Serac race dt must be finite and non-negative");
    if (this.finished) {
      return {
        projection: projectTrack(this.track, state.pos),
        reset: null,
        finished: true,
      };
    }

    const projection = projectTrack(this.track, state.pos);
    const before = this.distance;
    const rawDistance = projection.s;
    const current = clamp(rawDistance, 0, this.finishDistance);
    const speed = Math.hypot(state.vel.x, state.vel.y);
    this.time += dt;
    this.pushingWorks = speed < SERAC_PUSH_SPEED_LIMIT_MPS;
    this.lastReset = null;

    if (!projection.within) {
      this.ghostable = false;
      this.resetCount++;
      this.time += SERAC_EDGE_RESET_PENALTY_S;
      const resetDistance = clamp(
        rawDistance - SERAC_EDGE_RESET_BEHIND_M,
        0,
        this.finishDistance,
      );
      const reset = pointAtS(this.track, resetDistance);
      this.distance = resetDistance;
      this.lastReset = reset;
      return { projection, reset, finished: false };
    }

    this.distance = current;
    if (before < this.finishDistance && rawDistance >= this.finishDistance) {
      const span = rawDistance - before;
      const fraction =
        span > 0 ? clamp((this.finishDistance - before) / span, 0, 1) : 1;
      this.finishTime = this.time - dt + dt * fraction;
      this.time = this.finishTime;
      this.distance = this.finishDistance;
      this.finished = true;
    }
    return { projection, reset: null, finished: this.finished };
  }

  resetPlacement(): SeracResetPlacement {
    const resetDistance = clamp(
      this.distance - SERAC_EDGE_RESET_BEHIND_M,
      0,
      this.finishDistance,
    );
    return pointAtS(this.track, resetDistance);
  }

  snapshot(speed: number): SeracRaceSnapshot {
    const safeSpeed = Number.isFinite(speed) ? Math.max(0, speed) : 0;
    return {
      time: this.time,
      distance: clamp(this.distance, 0, this.finishDistance),
      speed: safeSpeed,
      bestTime: this.bestTime,
      finished: this.finished,
      finishTime: this.finishTime,
      resetCount: this.resetCount,
      ghostable: this.ghostable,
      pushingWorks: safeSpeed < SERAC_PUSH_SPEED_LIMIT_MPS,
    };
  }
}

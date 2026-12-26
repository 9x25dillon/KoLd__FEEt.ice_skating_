// tools/ice-lab/game/soundscape.ts — Design Bible §5.3–§5.5:
// live blade-first soundscape, crowd anticipation hush, -9 dB jump interiority,
// fatigue breath, venue acoustics, and earned beat-grid clap-along.
//
// PRESENTATION ONLY. Computes deterministic audio mix parameters each tick from
// SkaterState and venue/program context so Godot, Unreal, and Browser share the exact
// same acoustic language. Never mutates solver state, scores, career, or replay streams.
//
// Erasable-syntax TypeScript only (Node 24 stripTypeScriptTypes clean, zero dependencies).

import { MOVE } from "../sim/types.ts";
import type { SkaterState } from "../sim/types.ts";
import { JUMP_PHASE } from "../sim/jump.ts";
import type { ElementId } from "./career.ts";
import { venueById } from "./venues.ts";
import { NATIONAL_ACOUSTICS } from "./venues-national.ts";

export type ArenaMood = "hush" | "building" | "roar" | "ovation" | "silence";

export interface VenueAcoustics {
  readonly id: string;
  /** Reverb decay tail in seconds (Rideau/club slap vs Coliseum cathedral tail). AUTHORED. */
  readonly reverbTailSec: number;
  /** Reverb wet mix share (0..1). AUTHORED. */
  readonly reverbWet: number;
  /** Crowd seating density from venues.ts (0..1). */
  readonly crowdCapacity: number;
  /** Home-crowd warmth multiplier (0..1). AUTHORED. */
  readonly homeWarmth: number;
}

/** Per-venue room acoustics matching game/venues.ts ids (Design Bible §5.4). */
export const VENUE_ACOUSTICS: Readonly<Record<string, VenueAcoustics>> = {
  "dawn-practice": { id: "dawn-practice", reverbTailSec: 1.45, reverbWet: 0.28, crowdCapacity: 0.0, homeWarmth: 0.0 },
  club: { id: "club", reverbTailSec: 1.15, reverbWet: 0.22, crowdCapacity: 0.12, homeWarmth: 0.25 },
  "grand-prix": { id: "grand-prix", reverbTailSec: 2.6, reverbWet: 0.36, crowdCapacity: 0.86, homeWarmth: 0.35 },
  championship: { id: "championship", reverbTailSec: 3.8, reverbWet: 0.44, crowdCapacity: 0.97, homeWarmth: 0.55 },
  "outdoor-night": { id: "outdoor-night", reverbTailSec: 0.25, reverbWet: 0.06, crowdCapacity: 0.0, homeWarmth: 0.0 },
  // Open air between two wooded banks: a short, faint echo off the trees.
  "frozen-river": { id: "frozen-river", reverbTailSec: 0.4, reverbWet: 0.08, crowdCapacity: 0.0, homeWarmth: 0.0 },
  // High mountain tarn cupped by granite ridges: crisp blade ring with a long, faint stone echo.
  "alpine-tarn": { id: "alpine-tarn", reverbTailSec: 0.72, reverbWet: 0.14, crowdCapacity: 0.0, homeWarmth: 0.0 },
  // Open air between concrete walls: hard parallel surfaces give a short flutter echo, and the plant hums faintly.
  "water-treatment": { id: "water-treatment", reverbTailSec: 0.7, reverbWet: 0.14, crowdCapacity: 0.0, homeWarmth: 0.0 },
  gala: { id: "gala", reverbTailSec: 2.9, reverbWet: 0.4, crowdCapacity: 0.9, homeWarmth: 0.65 },
  // Cleanroom silicon chamber: crisp metallic shimmer off copper planes and heatsinks.
  "silicon-bus": { id: "silicon-bus", reverbTailSec: 0.95, reverbWet: 0.18, crowdCapacity: 0.0, homeWarmth: 0.0 },
  // Arctic tidewater fjord: long stone-and-ice canyon reflection off sheer granite cliffs and calving glacier face.
  "glacier-fjord": { id: "glacier-fjord", reverbTailSec: 1.15, reverbWet: 0.19, crowdCapacity: 0.0, homeWarmth: 0.0 },
  // Alaskan boreal night lake: hushed sub-arctic silence with pure deep-ice sub-harmonic resonance.
  "aurora-lake": { id: "aurora-lake", reverbTailSec: 0.55, reverbWet: 0.11, crowdCapacity: 0.0, homeWarmth: 0.0 },
  // Frozen volcanic caldera: wide basalt-wall amphitheatre echo over deep obsidian crater ice.
  "obsidian-caldera": { id: "obsidian-caldera", reverbTailSec: 1.55, reverbWet: 0.24, crowdCapacity: 0.0, homeWarmth: 0.0 },
  // Vintage Big Top circus tent: lively warm canvas-canopy resonance and carnival ring acoustics.
  "big-top-circus": { id: "big-top-circus", reverbTailSec: 1.85, reverbWet: 0.30, crowdCapacity: 0.0, homeWarmth: 0.80 },
  // Prime-time "AI on Ice" TV soundstage: crisp crystalline broadcast hall with neural harmonic bloom.
  "ai-on-ice": { id: "ai-on-ice", reverbTailSec: 2.35, reverbWet: 0.34, crowdCapacity: 0.0, homeWarmth: 0.55 },
};

export function acousticsForVenue(venueId: string): VenueAcoustics {
  const direct = VENUE_ACOUSTICS[venueId] ?? NATIONAL_ACOUSTICS[venueId];
  if (direct) return direct;
  const v = venueById(venueId);
  return {
    id: venueId || "grand-prix",
    reverbTailSec: v?.outdoor ? 0.25 : 2.4,
    reverbWet: v?.outdoor ? 0.06 : 0.34,
    crowdCapacity: v?.crowd ?? 0.86,
    homeWarmth: 0.3,
  };
}

/** Lean angle (rad, ~22 deg) above which a clean carved edge begins to sing (§5.3). */
export const EDGE_SING_RAD = 0.38;

/** Design Bible §5.5: music & crowd duck depth in dB during airborne jump interiority. */
export const INTERIORITY_DUCK_DB = -9.0;

/** Design Bible §5.4: anticipation hush window before/during jump takeoff (seconds). */
export const ANTICIPATION_HUSH_SEC = 1.2;

/** Sympathetic crowd silence duration after a fall (seconds). */
export const FALL_SILENCE_SEC = 2.6;

export interface SoundscapeContext {
  mode: string;
  venue?: string;
  musicBpm?: number;
  musicOffset?: number;
}

export interface SoundscapeObservation {
  state: Pick<
    SkaterState,
    "tick" | "vel" | "lean" | "flow" | "wind" | "musicCredit" | "yawRate" | "move" | "fallen" | "jump" | "landed" | "blade"
  >;
  dt: number;
  elapsed: number;
  routineCurrent?: ElementId | null;
  routineComplete?: boolean;
  routineDone?: boolean;
  comboLabel?: string;
  completedSpinLevel?: number | null;
  inIntro?: boolean;
  inWarmup?: boolean;
  finished?: boolean;
}

export interface SoundscapeFrame {
  /** Current arena emotional state (Design Bible §5.4). */
  mood: ArenaMood;
  /** 0..1 smooth jump-anticipation hush level (1 = hushed breath before takeoff). */
  anticipationHush: number;
  /** 0..1 smooth airborne interiority level (Design Bible §5.5). */
  interiority: number;
  /** Total music volume duck in dB (0 normal, down to -9 dB in jump flight / -10.5 dB peak). */
  musicDuckDb: number;
  /** Room high-pass cutoff in Hz (20 Hz normal -> 420 Hz during airborne interiority). */
  roomHighPassHz: number;
  /** Crowd bed & cheer gain multiplier (0..1.5, already scaled by venue crowd capacity). */
  crowdGain: number;
  /** 0..1 cheer swell intensity for applause band-pass synthesis. */
  roarLevel: number;
  /** 0..1 sympathetic silence suppression after a fall (1 = full post-fall hush). */
  fallSilence: number;
  /** 0..1 earned beat-grid clap-along intensity (Design Bible §5.4). */
  clapAlong: number;
  /** 0..1 transient clap pulse synchronized to the active music beat grid. */
  clapPulse: number;
  /** 0..1 singing clean-edge harmonic gain (Design Bible §5.3). */
  edgeToneGain: number;
  /** Singing edge partial frequency in Hz (rises with speed and edge depth). */
  edgeToneHz: number;
  /** 0..1 lateral skid grit gain (ugly on purpose when the edge slips). */
  skidGain: number;
  /** 0..1 cloth rush & air whoosh during takeoff and fast mid-air rotation. */
  clothRush: number;
  /** 0..1 skater breath prominence (rises as Wind drops; brought forward in jump interiority). */
  breathGain: number;
  /** Breath cycle rate in Hz (slow when fresh, faster when winded). */
  breathRateHz: number;
  /** 0..1 transient impulse on toe-pick strike (decays rapidly over ~60 ms). */
  toePickImpulse: number;
  /** 0..1 quality of most recent landing (1 = pure/quiet clean edge, 0 = scraped/fall). */
  landingCleanliness: number;
  /** Per-venue acoustic profile. */
  acoustics: VenueAcoustics;
}

function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

function approach(current: number, target: number, rate: number, dt: number): number {
  const k = 1 - Math.exp(-Math.max(0, rate) * Math.max(0, dt));
  return current + (target - current) * k;
}

/**
 * Deterministic acoustic mix director for one skating run.
 * Drives blade timbre, jump anticipation hush, -9 dB airborne interiority,
 * post-fall silence, fatigue breath, and earned beat-grid clap-along.
 */
export class SoundscapeDirector {
  private readonly mode: string;
  private readonly acoustics: VenueAcoustics;
  private readonly bpm: number;
  private readonly beatOffset: number;

  private mood: ArenaMood = "hush";
  private anticipationHush = 0;
  private hushHold = 0;
  private interiority = 0;
  private roarLevel = 0;
  private fallSilenceTimer = 0;
  private clapAlong = 0;
  private clothRush = 0;
  private toePickImpulse = 0;
  private landingCleanliness = 1;
  private lastLandingTick: number;
  private lastToeTick = -1;
  private wasFallen = false;
  private lastAirPhase = JUMP_PHASE.None;
  private lastCombo = "";
  private highFlowTime = 0;

  private lastFrame: SoundscapeFrame;

  constructor(ctx: SoundscapeContext, startLandingTick = -1) {
    this.mode = ctx.mode || "free";
    this.acoustics = acousticsForVenue(ctx.venue ?? "grand-prix");
    this.bpm = Number.isFinite(ctx.musicBpm) && (ctx.musicBpm as number) > 20 ? (ctx.musicBpm as number) : 112;
    this.beatOffset = Number.isFinite(ctx.musicOffset) ? (ctx.musicOffset as number) : 0;
    this.lastLandingTick = startLandingTick;
    this.lastFrame = this.buildFrame(0, 0, 420, 0, 0, 0.3, 0);
  }

  get current(): SoundscapeFrame {
    return this.lastFrame;
  }

  observe(obs: SoundscapeObservation): SoundscapeFrame {
    const dt = Number.isFinite(obs.dt) && obs.dt > 0 ? obs.dt : 0;
    const s = obs.state;
    const speed = Math.hypot(s.vel.x, s.vel.y);
    const leanAbs = Math.abs(s.lean);
    const airborne = s.jump.phase === JUMP_PHASE.Air;
    const loading = s.jump.phase === JUMP_PHASE.Load;
    const onIce = !airborne && !s.fallen && !obs.inIntro;
    const isFree = this.mode === "free";
    const hasCrowd = !isFree && this.acoustics.crowdCapacity >= 0.08;

    // 1. Toe-pick strike one-shot transient (§5.3).
    if (s.jump.toeTick >= 0 && s.jump.toeTick !== this.lastToeTick) {
      this.lastToeTick = s.jump.toeTick;
      this.toePickImpulse = 1.0;
    } else {
      this.toePickImpulse = Math.max(0, this.toePickImpulse - dt / 0.065);
    }

    // 2. Fall silence trigger (§5.4: "the specific, awful silence after a fall").
    if (s.fallen && !this.wasFallen) {
      this.fallSilenceTimer = FALL_SILENCE_SEC;
      this.roarLevel = Math.min(this.roarLevel, 0.05);
      this.clapAlong = 0;
      this.highFlowTime = 0;
    }
    this.wasFallen = s.fallen;
    if (this.fallSilenceTimer > 0) {
      this.fallSilenceTimer = Math.max(0, this.fallSilenceTimer - dt);
    }
    const fallSilence = clamp(this.fallSilenceTimer / FALL_SILENCE_SEC, 0, 1);

    // 3. Landing assessment -> roar swell + landing timbre cleanliness (§5.3 & §5.4).
    if (s.landed.tick > this.lastLandingTick) {
      this.lastLandingTick = s.landed.tick;
      if (s.landed.fall) {
        this.landingCleanliness = 0.0;
        this.fallSilenceTimer = FALL_SILENCE_SEC;
        this.roarLevel = 0;
        this.clapAlong = 0;
      } else if (s.landed.stepOut || s.landed.twoFoot) {
        this.landingCleanliness = 0.35;
        if (hasCrowd) this.roarLevel = Math.max(this.roarLevel, 0.28);
      } else {
        this.landingCleanliness = clamp(0.65 + s.landed.landingQuality * 0.35, 0.65, 1.0);
        if (hasCrowd) {
          const boost = clamp(0.45 + s.landed.revolutions * 0.22 + this.acoustics.homeWarmth * 0.15, 0.45, 1.0);
          this.roarLevel = Math.max(this.roarLevel, boost);
        }
      }
      this.hushHold = 0;
    }

    // Combo or high-level spin completion also swells the arena.
    const combo = (obs.comboLabel ?? "").trim();
    if (combo && combo !== this.lastCombo) {
      this.lastCombo = combo;
      if (hasCrowd) this.roarLevel = Math.max(this.roarLevel, 0.92);
    } else if (!combo) {
      this.lastCombo = "";
    }

    if (typeof obs.completedSpinLevel === "number" && obs.completedSpinLevel >= 2 && hasCrowd) {
      this.roarLevel = Math.max(this.roarLevel, clamp(0.4 + obs.completedSpinLevel * 0.14, 0.4, 0.95));
    }

    // Natural arena roar decay.
    const decaySec = obs.finished && obs.routineComplete ? 8.0 : 4.2;
    this.roarLevel = Math.max(0, this.roarLevel - dt / decaySec);

    // 4. Jump anticipation hush (Design Bible §5.4: 1.2 s quiet before a big jump).
    const approachingJump =
      loading ||
      ((obs.routineCurrent === "jump" || obs.routineCurrent === "combo") &&
        speed >= 4.0 &&
        !s.fallen &&
        !airborne);
    if (approachingJump && hasCrowd && fallSilence <= 0.01) {
      this.hushHold = ANTICIPATION_HUSH_SEC;
    } else if (!airborne) {
      this.hushHold = Math.max(0, this.hushHold - dt);
    }
    const hushTarget = obs.inIntro ? 1.0 : hasCrowd && (loading || this.hushHold > 0) && !airborne ? 1.0 : 0.0;
    this.anticipationHush = approach(this.anticipationHush, hushTarget, hushTarget > this.anticipationHush ? 6.5 : 3.2, dt);

    // 5. Jump interiority (Design Bible §5.5: -9 dB duck, high-pass room, cloth/breath forward).
    if (airborne && this.lastAirPhase !== JUMP_PHASE.Air) {
      this.clothRush = 1.0;
    }
    this.lastAirPhase = s.jump.phase;
    const interTarget = airborne ? 1.0 : 0.0;
    this.interiority = approach(this.interiority, interTarget, airborne ? 14.0 : 8.0, dt);

    const airSpinRush = airborne ? clamp(Math.abs(s.yawRate) / 22.0, 0.2, 0.9) : 0;
    this.clothRush = approach(this.clothRush, airSpinRush, airborne ? 5.0 : 7.5, dt);

    // 6. Blade-as-lead-instrument: singing edge partial & skid grit (§5.3).
    const slipTotal = Math.max(0, (s.blade[0]?.latSlipAccel ?? 0) + (s.blade[1]?.latSlipAccel ?? 0));
    const skidGain = onIce ? clamp(slipTotal / 4.2, 0, 1) : 0;
    const edgeDepth = clamp((leanAbs - EDGE_SING_RAD) / 0.52, 0, 1);
    const speedFactor = clamp((speed - 2.2) / 5.5, 0, 1);
    const gripClean = clamp(1 - skidGain * 1.8, 0, 1);
    const edgeToneGain = onIce ? clamp(edgeDepth * speedFactor * gripClean, 0, 1) : 0;
    const edgeToneHz = 430 + speed * 40 + leanAbs * 190;

    // 7. Skater breath from Wind (§5.3: conspicuous late in program & in airborne interiority).
    const windDeficit = clamp(1 - clamp(s.wind, 0, 1), 0, 1);
    const baseBreath = windDeficit > 0.22 ? clamp((windDeficit - 0.22) / 0.78, 0, 1) * 0.34 : 0;
    const breathGain = clamp(baseBreath + this.interiority * (0.14 + windDeficit * 0.22), 0, 0.55);
    const breathRateHz = 0.28 + windDeficit * 0.56;

    // 8. Earned beat-grid clap-along (§5.4).
    const inStepOrFlow =
      onIce &&
      !loading &&
      s.flow >= 0.56 &&
      (s.musicCredit >= 0.8 || obs.routineCurrent === "step" || s.move === MOVE.Turn || s.move === MOVE.Twizzle);
    if (inStepOrFlow && hasCrowd && fallSilence <= 0.01 && !obs.inIntro && !obs.finished) {
      this.highFlowTime += dt;
    } else {
      this.highFlowTime = Math.max(0, this.highFlowTime - dt * 1.5);
    }
    const clapTarget =
      hasCrowd && !airborne && !loading && fallSilence <= 0.01 && this.highFlowTime >= 1.2
        ? clamp((s.flow - 0.5) * 2.0, 0.25, 1.0) * this.acoustics.crowdCapacity
        : 0;
    this.clapAlong = approach(this.clapAlong, clapTarget, clapTarget > this.clapAlong ? 1.8 : 6.0, dt);

    let clapPulse = 0;
    if (this.clapAlong > 0.04) {
      const beatPos = ((obs.elapsed - this.beatOffset) * this.bpm) / 60;
      const frac = beatPos - Math.floor(beatPos);
      // Crisp 75 ms attack/decay handclap envelope right on the downbeat/beat.
      if (frac >= 0 && frac < 0.16) {
        clapPulse = (1 - frac / 0.16) * this.clapAlong;
      }
    }

    // 9. Arena mood state resolution.
    if (obs.finished && obs.routineComplete && hasCrowd) {
      this.mood = "ovation";
      this.roarLevel = Math.max(this.roarLevel, 0.88);
    } else if (fallSilence > 0.05) {
      this.mood = "silence";
    } else if (this.roarLevel >= 0.35) {
      this.mood = "roar";
    } else if (obs.inIntro || this.anticipationHush >= 0.45) {
      this.mood = "hush";
    } else {
      this.mood = "building";
    }

    // 10. Final crowd bed gain & music ducking (§5.5).
    const hushDamp = 1 - this.anticipationHush * 0.72;
    const fallDamp = 1 - fallSilence * 0.88;
    const airDamp = 1 - this.interiority * 0.65;
    const crowdBase = hasCrowd ? this.acoustics.crowdCapacity * (0.2 + this.roarLevel * 1.15) : 0;
    const crowdGain = clamp(crowdBase * hushDamp * fallDamp * airDamp, 0, 1.4);

    this.lastFrame = this.buildFrame(
      crowdGain,
      edgeToneGain,
      edgeToneHz,
      skidGain,
      breathGain,
      breathRateHz,
      clapPulse,
    );
    return this.lastFrame;
  }

  private buildFrame(
    crowdGain: number,
    edgeToneGain: number,
    edgeToneHz: number,
    skidGain: number,
    breathGain: number,
    breathRateHz: number,
    clapPulse: number,
  ): SoundscapeFrame {
    const musicDuckDb = clamp(INTERIORITY_DUCK_DB * this.interiority - this.roarLevel * 3.5, -10.5, 0);
    const roomHighPassHz = 20 + 400 * this.interiority;
    return {
      mood: this.mood,
      anticipationHush: this.anticipationHush,
      interiority: this.interiority,
      musicDuckDb,
      roomHighPassHz,
      crowdGain,
      roarLevel: this.roarLevel,
      fallSilence: clamp(this.fallSilenceTimer / FALL_SILENCE_SEC, 0, 1),
      clapAlong: this.clapAlong,
      clapPulse,
      edgeToneGain,
      edgeToneHz,
      skidGain,
      clothRush: this.clothRush,
      breathGain,
      breathRateHz,
      toePickImpulse: this.toePickImpulse,
      landingCleanliness: this.landingCleanliness,
      acoustics: this.acoustics,
    };
  }
}

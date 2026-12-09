// tools/ice-lab/game/commentary.ts — Design Bible §09 C: two-person broadcast commentary booth.
//
// PRESENTATION ONLY. Reads solver state, element events, spin/combo/routine state, and
// career/venue context; never writes physics, scores, career progression, or replay streams.
//
// Deterministic authored line bank with seeded variation selection and anti-repetition memory
// (zero Math.random()). Free Skate, tutorials, and drill modes stay silent per the owner's
// practice-ice rule ("no scoring pressure, panels or clutter").
//
// Erasable-syntax TypeScript only (no enum, namespace, or constructor parameter properties)
// so Node 24's stripTypeScriptTypes and games/ice-run-godot/tools/prepare.mjs strip it cleanly.

import { MOVE, FALL } from "../sim/types.ts";
import type { SkaterState, JumpResult } from "../sim/types.ts";
import { JUMP_PHASE, JUMP_CODE, ROTATION_CALL, EDGE_CALL } from "../sim/jump.ts";
import { CAREER_EVENTS } from "./career.ts";
import type { ElementId } from "./career.ts";
import { venueById } from "./venues.ts";

export type BoothSpeaker = "play" | "color";
export type BoothPhase = "opening" | "anticipation" | "call" | "assessment" | "color" | "closing";

export interface BoothVoice {
  readonly id: BoothSpeaker;
  readonly name: string;
  readonly role: string;
}

/** The two-person broadcast team (Design Bible §09 C). */
export const BOOTH: Readonly<Record<BoothSpeaker, BoothVoice>> = {
  play: { id: "play", name: "Claire Vance", role: "Play-by-Play" },
  color: { id: "color", name: "Devon Sato", role: "Analyst" },
};

/** Modes where the broadcast booth speaks. Free skate, lessons, rookie, timed, and drills stay quiet. */
export const BROADCAST_MODES: ReadonlySet<string> = new Set([
  "career",
  "arcade",
  "exhibition",
  "showcase",
  "pairs",
  "composer",
]);

export interface CommentaryCue {
  /** Stable identifier of the authored line template (useful for tests and replay logs). */
  id: string;
  /** Sim tick when this line went on air. */
  tick: number;
  speaker: BoothSpeaker;
  speakerName: string;
  role: string;
  phase: BoothPhase;
  text: string;
  /** Seconds since the cue started displaying. */
  age: number;
  /** Total on-air hold duration in seconds. */
  duration: number;
  /** Smooth fade-in / fade-out envelope (0..1) for HUD overlays. */
  alpha: number;
  /** 1 = ambient/color, 2 = anticipation/live move, 3 = element result, 4 = critical (fall/big landing/finish). */
  priority: number;
}

export interface CommentaryRunContext {
  mode: string;
  venue?: string;
  skaterName?: string;
  eventIndex?: number;
  eventTitle?: string;
  rivalName?: string;
  exhibition?: boolean;
  seed?: number;
  /** Optional total planned duration in seconds (for second-half stamina color). */
  programSeconds?: number;
}

export interface CommentaryObservation {
  state: Pick<
    SkaterState,
    "tick" | "pos" | "vel" | "lean" | "flow" | "legs" | "wind" | "move" | "fallen" | "fallReason" | "jump" | "landed" | "spin"
  >;
  dt: number;
  elapsed: number;
  /** Upcoming or active planned element in career/arcade/exhibition/composer. */
  routineCurrent?: ElementId | null;
  routineIndex?: number;
  routineTotal?: number;
  routineComplete?: boolean;
  routineDone?: boolean;
  routineFalls?: number;
  medal?: number;
  /** Latest completed jump combination label (e.g. "2Lo+2T"), empty when none this tick. */
  comboLabel?: string;
  /** True on the tick a spin completes; spinLevel is 0 (B) through 4. */
  completedSpinLevel?: number | null;
  /** True when a spin foot-change just completed. */
  footChange?: boolean;
  /** Pairs lift phase if in pairs mode ("none" | "approach" | "lift" | "setdown"). */
  pairsLiftPhase?: string | null;
  /** True during program intro stillness or warm-up (booth stays polite until music rolls). */
  inIntro?: boolean;
  inWarmup?: boolean;
  /** True when the run has ended. */
  finished?: boolean;
}

interface PendingLine {
  delay: number;
  id: string;
  speaker: BoothSpeaker;
  phase: BoothPhase;
  text: string;
  priority: number;
}

const JUMP_FULL_NAME: Readonly<Record<string, string>> = {
  T: "toe loop",
  S: "Salchow",
  Lo: "loop",
  F: "flip",
  Lz: "Lutz",
  A: "Axel",
};

const REV_WORD = ["", "single", "double", "triple", "quadruple"] as const;

const ELEMENT_CALL_NAME: Readonly<Record<ElementId, string>> = {
  glide: "opening glide",
  edge: "deep edge phrase",
  crossover: "crossover build",
  jump: "jump pass",
  spin: "spin element",
  step: "step sequence",
  spiral: "spiral extension",
  combo: "jump combination",
  pose: "closing pose",
};

/** Deterministic FNV-1a 32-bit hash for reproducible variation selection. */
function hash32(seed: number, salt: string): number {
  let h = (2166136261 ^ (seed >>> 0)) >>> 0;
  for (let i = 0; i < salt.length; i++) {
    h ^= salt.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

function durationFor(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return clamp(2.3 + words * 0.21, 2.8, 5.4);
}

function envelopeAlpha(age: number, duration: number): number {
  const fadeIn = 0.28;
  const fadeOut = 0.45;
  if (age < 0 || age >= duration) return 0;
  if (age < fadeIn) return clamp(0.08 + (age / fadeIn) * 0.92, 0.08, 1);
  if (age > duration - fadeOut) return clamp((duration - age) / fadeOut, 0, 1);
  return 1;
}

/** Format a landed jump into natural broadcast phrasing ("triple Lutz", "double Axel", etc.). */
export function describeJump(j: JumpResult): string {
  const code = JUMP_CODE[j.kind];
  if (!code || j.revolutions <= 0) return "jump";
  const name = JUMP_FULL_NAME[code] ?? code;
  const rev = REV_WORD[j.revolutions] ?? `${j.revolutions}-revolution`;
  return `${rev} ${name}`;
}

/**
 * Deterministic two-person broadcast commentary booth.
 *
 * One instance tracks a single run. Call `observe(obs)` on each sim tick (or batch)
 * and read `current` for the active HUD caption.
 */
export class CommentaryBooth {
  readonly active: boolean;
  private readonly ctx: Required<CommentaryRunContext>;
  private readonly recentIds: string[] = [];
  private readonly recentMax = 24;
  readonly history: CommentaryCue[] = [];
  private readonly historyMax = 40;

  private activeCue: CommentaryCue | null = null;
  private pending: PendingLine | null = null;
  private cooldown = 0;
  private elapsed = 0;

  // Edge/event latches so each physical moment triggers exactly once.
  private opened = false;
  private closed = false;
  private lastLandingTick = -1;
  private lastAirPhase = JUMP_PHASE.None;
  private wasSpinning = false;
  private wasSpiral = false;
  private wasInaBauer = false;
  private wasFallen = false;
  private lastRoutineIndex = -1;
  private lastCombo = "";
  private lastLiftPhase = "none";
  private cleanElements = 0;
  private totalFalls = 0;
  private deepEdgeSeconds = 0;
  private fatigueNoted = false;
  private cleanStreakNoted = false;
  private recoveredAfterFall = false;
  private standingSinceFall = 0;

  constructor(context: CommentaryRunContext, startLandingTick = -1) {
    const mode = context.mode || "free";
    this.active = BROADCAST_MODES.has(mode);
    const ev =
      typeof context.eventIndex === "number" && CAREER_EVENTS[context.eventIndex]
        ? CAREER_EVENTS[context.eventIndex]
        : null;
    this.ctx = {
      mode,
      venue: context.venue ?? "grand-prix",
      skaterName: (context.skaterName ?? "").trim() || "Our skater",
      eventIndex: context.eventIndex ?? 0,
      eventTitle: (context.eventTitle ?? "").trim() || ev?.title || "the program",
      rivalName: (context.rivalName ?? "").trim(),
      exhibition: Boolean(context.exhibition ?? ev?.exhibition ?? mode === "exhibition"),
      seed: Number.isInteger(context.seed) ? (context.seed as number) : 1337,
      programSeconds: context.programSeconds ?? ev?.seconds ?? 150,
    };
    this.lastLandingTick = startLandingTick;
  }

  /** Current on-air caption, or null when the booth is quiet. */
  get current(): CommentaryCue | null {
    if (!this.active || !this.activeCue) return null;
    const alpha = envelopeAlpha(this.activeCue.age, this.activeCue.duration);
    if (alpha <= 0) return null;
    return { ...this.activeCue, alpha };
  }

  /** Advance timers and observe the latest physics/program snapshot. */
  observe(obs: CommentaryObservation): CommentaryCue | null {
    if (!this.active) return null;
    const dt = Number.isFinite(obs.dt) && obs.dt > 0 ? obs.dt : 0;
    this.elapsed = obs.elapsed;
    if (this.cooldown > 0) this.cooldown = Math.max(0, this.cooldown - dt);

    if (this.activeCue) {
      this.activeCue.age += dt;
      if (this.activeCue.age >= this.activeCue.duration) {
        this.activeCue = null;
      }
    }

    // Deliver any queued two-person follow-up once the lead line clears and delay expires.
    if (this.pending) {
      this.pending.delay -= dt;
      if (this.pending.delay <= 0 && !this.activeCue) {
        const next = this.pending;
        this.pending = null;
        this.emit(next.id, obs.state.tick, next.speaker, next.phase, next.text, next.priority, 1.4);
      }
    }

    // Stay quiet during warm-up or opening pose stillness (Design Bible §5.4 hush).
    if (obs.inWarmup || obs.inIntro) return this.current;

    const s = obs.state;
    const speed = Math.hypot(s.vel.x, s.vel.y);

    // 1. Closing call when the program finishes.
    if ((obs.finished || obs.routineDone) && !this.closed) {
      this.closed = true;
      this.handleClosing(obs);
      return this.current;
    }
    if (this.closed) return this.current;

    // 2. Opening booth take once the skater starts moving.
    if (!this.opened && (this.elapsed >= 0.6 || speed > 1.2)) {
      this.opened = true;
      this.handleOpening(s.tick);
    }

    // 3. Jump landing assessment (highest priority — immediate broadcast call).
    if (s.landed.tick > this.lastLandingTick) {
      this.lastLandingTick = s.landed.tick;
      this.handleJumpLanding(s.landed, obs.comboLabel ?? "");
    }

    // 4. Non-jump fall and recovery (compassionate, zero-shaming tone).
    if (s.fallen && !this.wasFallen) {
      this.totalFalls++;
      this.cleanElements = 0;
      this.recoveredAfterFall = false;
      this.standingSinceFall = 0;
      if (s.fallReason !== FALL.Landing) {
        this.handleFall(s.tick, s.fallReason);
      }
    } else if (!s.fallen && this.wasFallen) {
      this.recoveredAfterFall = true;
      this.standingSinceFall = 0;
    } else if (this.recoveredAfterFall && !s.fallen) {
      this.standingSinceFall += dt;
      if (this.standingSinceFall >= 1.6 && speed >= 2.2) {
        if (this.handleRecovery(s.tick)) this.recoveredAfterFall = false;
      }
    }
    this.wasFallen = s.fallen;

    // 5. Jump combination callout (if linked after landing).
    const combo = (obs.comboLabel ?? "").trim();
    if (combo && combo !== this.lastCombo) {
      this.lastCombo = combo;
      this.trySpeak(
        s.tick,
        "play",
        "assessment",
        3,
        [
          { id: "combo.clean.1", text: `${combo} in combination — straight off that back outside edge.` },
          { id: "combo.clean.2", text: `She hooks the ${combo} right onto the landing. Bold rhythm.` },
          { id: "combo.clean.3", text: `${combo}! No hesitation between takeoff and takeoff.` },
        ],
        2.4,
      );
    } else if (!combo) {
      this.lastCombo = "";
    }

    // 6. Spin completion with ISU level call.
    if (typeof obs.completedSpinLevel === "number" && obs.completedSpinLevel >= 0) {
      this.handleSpinComplete(s.tick, obs.completedSpinLevel);
    }

    // 7. Live takeoff call (respects hush during Load; calls only once airborne).
    if (s.jump.phase === JUMP_PHASE.Air && this.lastAirPhase !== JUMP_PHASE.Air) {
      const code = JUMP_CODE[s.jump.kind];
      if (code) {
        const name = JUMP_FULL_NAME[code] ?? code;
        this.trySpeak(
          s.tick,
          "play",
          "call",
          2,
          [
            { id: `air.${code}.1`, text: `Up into the ${name}!` },
            { id: `air.${code}.2`, text: `Clean takeoff — ${name} in the air!` },
          ],
          1.2,
        );
      }
    }
    this.lastAirPhase = s.jump.phase;

    // 8. Live spin entry & foot-change call.
    const spinning = s.move === MOVE.Spin;
    if (spinning && !this.wasSpinning) {
      this.trySpeak(
        s.tick,
        "play",
        "call",
        2,
        [
          { id: "spin.enter.1", text: "Centres the spin right over the blade." },
          { id: "spin.enter.2", text: "Draws into the spin — watch the axis tighten." },
          { id: "spin.enter.3", text: "Into the spin now, holding the centre." },
        ],
        2.8,
      );
    } else if (spinning && obs.footChange) {
      this.trySpeak(
        s.tick,
        "play",
        "call",
        2,
        [
          { id: "spin.fc.1", text: "Quick change of foot — keeps the speed right through the switch." },
          { id: "spin.fc.2", text: "Clean foot change on the spin for an extra level feature." },
        ],
        2.5,
      );
    }
    this.wasSpinning = spinning;

    // 9. Expressive moves: Spiral, Ina Bauer, Pairs lift.
    const inSpiral = s.move === MOVE.Spiral;
    if (inSpiral && !this.wasSpiral && speed > 2.5) {
      this.trySpeak(
        s.tick,
        "color",
        "call",
        2,
        [
          { id: "move.spiral.1", text: "Lovely extension on that spiral — holding the edge across the ice." },
          { id: "move.spiral.2", text: "Free leg up, quiet blade underneath. That's pure line." },
        ],
        3.2,
      );
    }
    this.wasSpiral = inSpiral;

    const inBauer = s.move === MOVE.InaBauer;
    if (inBauer && !this.wasInaBauer && speed > 2.2) {
      this.trySpeak(
        s.tick,
        "color",
        "call",
        2,
        [
          { id: "move.bauer.1", text: "Opens up into the Ina Bauer — soaking up the arena." },
          { id: "move.bauer.2", text: "Classic Ina Bauer across the centre line." },
        ],
        3.2,
      );
    }
    this.wasInaBauer = inBauer;

    if (obs.pairsLiftPhase && obs.pairsLiftPhase !== this.lastLiftPhase) {
      if (obs.pairsLiftPhase === "lift") {
        this.trySpeak(
          s.tick,
          "play",
          "call",
          3,
          [
            { id: "pairs.lift.1", text: "Up into the lift! Great ice coverage from the pair." },
            { id: "pairs.lift.2", text: "Clean press into the overhead lift — look at the speed underneath." },
          ],
          3.0,
        );
      }
      this.lastLiftPhase = obs.pairsLiftPhase;
    }

    // 10. Anticipation for upcoming planned element (only when not currently loading a jump).
    if (
      typeof obs.routineIndex === "number" &&
      obs.routineIndex !== this.lastRoutineIndex &&
      obs.routineCurrent &&
      s.jump.phase !== JUMP_PHASE.Load
    ) {
      const prev = this.lastRoutineIndex;
      this.lastRoutineIndex = obs.routineIndex;
      if (prev >= 0) {
        this.cleanElements++;
        this.handleElementAnticipation(s.tick, obs.routineCurrent, obs.routineIndex, obs.routineTotal ?? 0);
      }
    }

    // 11. Ambient color: deep sustained carving edge, late-program fatigue, clean streak.
    if (Math.abs(s.lean) >= 0.42 && speed >= 4.4 && s.flow >= 0.65 && !s.fallen && s.jump.phase === JUMP_PHASE.None) {
      this.deepEdgeSeconds += dt;
      if (this.deepEdgeSeconds >= 1.5) {
        this.deepEdgeSeconds = 0;
        this.trySpeak(
          s.tick,
          "color",
          "color",
          1,
          [
            { id: "color.edge.1", text: "Listen to that edge bite — deep lean, zero skid, pure Skating Skills." },
            { id: "color.edge.2", text: "Covering half the rink on a single clean curve. Judges love that flow." },
            { id: "color.edge.3", text: "That's the quiet blade work that wins the component marks." },
          ],
          4.5,
        );
      }
    } else {
      this.deepEdgeSeconds = Math.max(0, this.deepEdgeSeconds - dt * 0.5);
    }

    if (!this.fatigueNoted && this.elapsed >= this.ctx.programSeconds * 0.52 && s.legs < 0.78) {
      this.fatigueNoted = true;
      this.trySpeak(
        s.tick,
        "color",
        "color",
        1,
        [
          { id: "color.fatigue.1", text: "Second half of the program — the legs feel every push now, and every clean jump earns that late-program respect." },
          { id: "color.fatigue.2", text: "Deep into the music now. Holding edge depth on tired legs separates the medallists." },
        ],
        4.0,
      );
    }

    if (!this.cleanStreakNoted && this.cleanElements >= 3 && this.totalFalls === 0) {
      this.cleanStreakNoted = true;
      this.trySpeak(
        s.tick,
        "color",
        "color",
        1,
        [
          { id: "color.streak.1", text: `${this.ctx.skaterName} is in complete command of the ice — three elements down without a blemish.` },
          { id: "color.streak.2", text: "Quiet knees, steady tempo, element after element. The crowd can feel a clean skate building." },
        ],
        4.0,
      );
    }

    return this.current;
  }

  private handleOpening(tick: number): void {
    const venue = venueById(this.ctx.venue);
    const venueName = venue?.name ?? "Northlight Arena";
    const name = this.ctx.skaterName;

    if (this.ctx.mode === "pairs") {
      this.trySpeak(
        tick,
        "play",
        "opening",
        3,
        [
          { id: "open.pairs.1", text: `Pairs on the ice at ${venueName}. Watch the unison through the opening strokes.` },
          { id: "open.pairs.2", text: `Two blades, one line — ${name} and partner take the ice at ${venueName}.` },
        ],
        3.2,
      );
      return;
    }

    if (this.ctx.exhibition || this.ctx.mode === "gala") {
      this.trySpeak(
        tick,
        "play",
        "opening",
        3,
        [
          { id: "open.gala.1", text: `Spotlights down at ${venueName}. ${name} skates for the crowd tonight — no judges, just the line.` },
          { id: "open.gala.2", text: `Exhibition time at ${venueName}, and ${name} has the whole sheet to herself.` },
        ],
        3.2,
      );
      return;
    }

    if (this.ctx.mode === "showcase") {
      this.trySpeak(
        tick,
        "play",
        "opening",
        3,
        [
          { id: "open.show.1", text: `Demonstration program underway at ${venueName} — watch how every turn comes straight through the blades.` },
          { id: "open.show.2", text: `${name} takes the ice for tonight's showcase at ${venueName}.` },
        ],
        3.2,
      );
      return;
    }

    if (this.ctx.mode === "arcade" && this.ctx.rivalName) {
      this.trySpeak(
        tick,
        "play",
        "opening",
        3,
        [
          { id: "open.arcade.1", text: `${name} on the ice at ${venueName}, chasing ${this.ctx.rivalName}'s benchmark.` },
          { id: "open.arcade.2", text: `${this.ctx.rivalName} set the mark — now it's ${name}'s turn on ${venueName}'s ice.` },
        ],
        3.2,
      );
      return;
    }

    // Career / competition opening + color analyst follow-up.
    this.trySpeak(
      tick,
      "play",
      "opening",
      3,
      [
        { id: "open.comp.1", text: `${name} takes the ice for ${this.ctx.eventTitle} at ${venueName}.` },
        { id: "open.comp.2", text: `Music starts at ${venueName} — here is ${name} in ${this.ctx.eventTitle}.` },
        { id: "open.comp.3", text: `Quiet across ${venueName} as ${name} glides into ${this.ctx.eventTitle}.` },
      ],
      3.0,
    );

    const colorText = this.ctx.rivalName
      ? `Eyes on the edges early — ${this.ctx.rivalName} leaves very little room in this field.`
      : venue?.judges
        ? "Clean running edges and unhurried knee bend — that's what this panel rewards from the first bar."
        : "Fresh ice, steady pace. Let the blade do the talking.";

    this.queueFollowUp("open.color", "color", "color", colorText, 1, 0.35);
  }

  private handleElementAnticipation(tick: number, next: ElementId, index: number, total: number): void {
    // Only anticipate signature moments so the booth stays restrained.
    if (next === "glide" || next === "edge" || next === "crossover") return;
    const label = ELEMENT_CALL_NAME[next];
    if (next === "pose" && total > 0 && index >= total - 1) {
      this.trySpeak(
        tick,
        "play",
        "anticipation",
        2,
        [
          { id: "ant.pose.1", text: "Final bars of the music — setting up for the closing pose." },
          { id: "ant.pose.2", text: "One last glide into the finish." },
        ],
        2.5,
      );
      return;
    }

    this.trySpeak(
      tick,
      "play",
      "anticipation",
      2,
      [
        { id: `ant.${next}.1`, text: `Building speed now — ${label} coming up next.` },
        { id: `ant.${next}.2`, text: `Watch the entry edge here for the ${label}.` },
        { id: `ant.${next}.3`, text: `Next on the sheet: the ${label}.` },
      ],
      2.6,
    );
  }

  private handleJumpLanding(j: JumpResult, comboLabel: string): void {
    const desc = describeJump(j);
    const bigJump = j.revolutions >= 2;

    if (j.fall) {
      this.cleanElements = 0;
      this.trySpeak(
        j.tick,
        "play",
        "assessment",
        4,
        [
          { id: "land.fall.1", text: `Hard fall on the ${desc} — the landing edge couldn't hold it.` },
          { id: "land.fall.2", text: `Down on the ${desc}. Tough break, now get straight back into the program.` },
          { id: "land.fall.3", text: `Can't save the ${desc} landing — she's down on the ice.` },
        ],
        2.8,
      );
      this.queueFollowUp(
        "land.fall.color",
        "color",
        "color",
        j.shortBy > 0.45
          ? "Just shy on the rotation there. Brush it off — there's still plenty of program left to earn back."
          : "Falls happen to every champion in this sport. What the panel watches now is how calmly she resets.",
        2,
        0.4,
      );
      return;
    }

    if (j.stepOut || j.twoFoot) {
      const kind = j.twoFoot ? "two-footed" : "stepped out of";
      this.trySpeak(
        j.tick,
        "play",
        "assessment",
        3,
        [
          { id: "land.save.1", text: `Fought for that ${desc} — ${kind} the landing, but she stays on her feet.` },
          { id: "land.save.2", text: `A scratchy exit on the ${desc}, ${kind}, gutsy save.` },
        ],
        2.5,
      );
      return;
    }

    this.cleanElements++;
    const hasWrongEdge = j.edgeCall === EDGE_CALL.Wrong;
    const hasUnclearEdge = j.edgeCall === EDGE_CALL.Unclear;
    const hasUnder = j.rotationCall === ROTATION_CALL.UnderRotated || j.rotationCall === ROTATION_CALL.Downgraded;
    const hasQuarter = j.rotationCall === ROTATION_CALL.Quarter;

    if (hasWrongEdge || hasUnder) {
      const techNote = hasWrongEdge
        ? "the technical panel will take a hard look at that takeoff edge"
        : "that rotation looked tight — expect an under-rotation call from the panel";
      this.trySpeak(
        j.tick,
        "play",
        "assessment",
        3,
        [
          { id: "land.tech.1", text: `Stands up on the ${desc}, though ${techNote}.` },
          { id: "land.tech.2", text: `Landed the ${desc} — ${techNote}.` },
        ],
        2.6,
      );
      return;
    }

    if (bigJump && j.landingQuality >= 0.72) {
      const extra = comboLabel ? ` — ${comboLabel}!` : "!";
      this.trySpeak(
        j.tick,
        "play",
        "assessment",
        4,
        [
          { id: "land.great.1", text: `Superb ${desc}${extra} Flowing right out onto the running edge.` },
          { id: "land.great.2", text: `What a ${desc}${extra} Quiet knee, clean check, effortless glide out.` },
          { id: "land.great.3", text: `Nails the ${desc}${extra} That's positive Grade of Execution all the way across the panel.` },
        ],
        2.8,
      );
      if (hasQuarter || hasUnclearEdge) {
        this.queueFollowUp(
          "land.q.color",
          "color",
          "color",
          hasQuarter
            ? "Right on the quarter mark — the replay box will check the blade touchdown closely."
            : "Slight edge question on takeoff, but the air position and check were rock solid.",
          2,
          0.35,
        );
      } else {
        this.queueFollowUp(
          "land.great.color",
          "color",
          "color",
          j.height >= 0.42
            ? "Look at the height and distance across the ice — she never forced the shoulders at all."
            : "Textbook timing from knee load to release. The ice barely made a sound on touchdown.",
          2,
          0.35,
        );
      }
      return;
    }

    this.trySpeak(
      j.tick,
      "play",
      "assessment",
      3,
      [
        { id: "land.clean.1", text: `Clean ${desc}, smoothly checked on the exit edge.` },
        { id: "land.clean.2", text: `Right onto the back outside edge — tidy ${desc}.` },
        { id: "land.clean.3", text: `Solid ${desc}, keeps her speed moving right into the next phrase.` },
      ],
      2.4,
    );
  }

  private handleSpinComplete(tick: number, level: number): void {
    const label = level <= 0 ? "Base" : `Level ${level}`;
    if (level >= 4) {
      this.trySpeak(
        tick,
        "play",
        "assessment",
        3,
        [
          { id: "spin.l4.1", text: "Level 4 spin! Centred, fast, and every feature hit." },
          { id: "spin.l4.2", text: "Full Level 4 credit on that spin — crisp exit right on the curve." },
        ],
        2.6,
      );
    } else if (level >= 2) {
      this.trySpeak(
        tick,
        "play",
        "assessment",
        3,
        [
          { id: "spin.mid.1", text: `${label} spin — clean positions and controlled exit.` },
          { id: "spin.mid.2", text: `Well-held ${label} spin to anchor the technical score.` },
        ],
        2.6,
      );
    } else {
      this.trySpeak(
        tick,
        "play",
        "assessment",
        2,
        [
          { id: "spin.base.1", text: `${label} on the spin — stayed centred and exits cleanly.` },
        ],
        2.8,
      );
    }
  }

  private handleFall(tick: number, reason: number): void {
    const cause =
      reason === FALL.Collision
        ? "Catches the boards and goes down."
        : reason === FALL.ToePickTrip
          ? "A toe-pick catch sends her down on the ice."
          : "Loses the edge and goes down — tough moment.";
    this.trySpeak(
      tick,
      "play",
      "assessment",
      4,
      [
        { id: "fall.edge.1", text: cause },
        { id: "fall.edge.2", text: `A slip on the ice — ${cause.charAt(0).toLowerCase()}${cause.slice(1)}` },
      ],
      2.6,
    );
  }

  private handleRecovery(tick: number): boolean {
    return this.trySpeak(
      tick,
      "color",
      "color",
      2,
      [
        { id: "recover.1", text: "Right back on her blades and straight into the music — strong composure." },
        { id: "recover.2", text: "No panic after the fall. That's how you keep the presentation marks alive." },
      ],
      3.0,
    );
  }

  private handleClosing(obs: CommentaryObservation): void {
    const name = this.ctx.skaterName;
    const complete = obs.routineComplete ?? true;
    const falls = obs.routineFalls ?? this.totalFalls;

    if (!complete) {
      this.emit(
        "close.short",
        obs.state.tick,
        "play",
        "closing",
        `The music catches ${name} before the final pose — warm applause from the stands for fighting through every bar.`,
        4,
        4.0,
      );
      return;
    }

    if (falls === 0) {
      this.emit(
        "close.clean",
        obs.state.tick,
        "play",
        "closing",
        `Clean from start to finish! ${name} hits the closing pose and this arena is on its feet.`,
        4,
        4.0,
      );
      this.queueFollowUp(
        "close.clean.color",
        "color",
        "closing",
        "Not a single fall, quiet edges from opening stroke to final hold. Now we wait for the Kiss & Cry.",
        3,
        0.35,
      );
    } else {
      this.emit(
        "close.grit",
        obs.state.tick,
        "play",
        "closing",
        `${name} holds the closing pose! Imperfect in places, but she never let go of the performance.`,
        4,
        4.0,
      );
    }
  }

  private queueFollowUp(
    id: string,
    speaker: BoothSpeaker,
    phase: BoothPhase,
    text: string,
    priority: number,
    delay: number,
  ): void {
    this.pending = { delay, id, speaker, phase, text, priority };
  }

  private trySpeak(
    tick: number,
    speaker: BoothSpeaker,
    phase: BoothPhase,
    priority: number,
    candidates: readonly { id: string; text: string }[],
    nextCooldown: number,
  ): boolean {
    if (!candidates.length) return false;
    // Interrupt active line only if this call is strictly higher priority, or current is nearly done.
    if (this.activeCue) {
      const remaining = this.activeCue.duration - this.activeCue.age;
      if (priority <= this.activeCue.priority && remaining > 0.35) return false;
    }
    if (this.cooldown > 0 && priority < 4) return false;

    const picked = this.pickCandidate(tick, candidates);
    this.emit(picked.id, tick, speaker, phase, picked.text, priority, nextCooldown);
    return true;
  }

  private pickCandidate(
    tick: number,
    candidates: readonly { id: string; text: string }[],
  ): { id: string; text: string } {
    const fresh = candidates.filter((c) => !this.recentIds.includes(c.id));
    const pool = fresh.length > 0 ? fresh : candidates;
    const salt = `${tick}:${pool[0].id}:${this.history.length}`;
    const idx = hash32(this.ctx.seed, salt) % pool.length;
    return pool[idx];
  }

  private emit(
    id: string,
    tick: number,
    speaker: BoothSpeaker,
    phase: BoothPhase,
    text: string,
    priority: number,
    nextCooldown: number,
  ): void {
    const voice = BOOTH[speaker];
    const cue: CommentaryCue = {
      id,
      tick,
      speaker,
      speakerName: voice.name,
      role: voice.role,
      phase,
      text,
      age: 0,
      duration: durationFor(text),
      alpha: 0.01,
      priority,
    };
    this.activeCue = cue;
    this.cooldown = nextCooldown;
    this.recentIds.push(id);
    if (this.recentIds.length > this.recentMax) this.recentIds.shift();
    this.history.push({ ...cue, alpha: 1 });
    if (this.history.length > this.historyMax) this.history.shift();
  }
}

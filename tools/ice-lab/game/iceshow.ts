// game/iceshow.ts — Ice Show night rules, phases, and saved-show format.
//
// Presentation only: tricks carry no score, combos, medals, or breath cost.
// Phases: lights-down (2 s) -> perform (60 s) -> bow (3.6 s) -> done.
//
// A saved show stores the exact deterministic Replay plus the rink, song,
// costume, style, character, and every change to the trick button and chosen
// trick indexed by solver tick. Playback feeds those back into a fresh
// ShowTricks alongside the replayed states, so live and playback match.

import { SHOW_TRICKS, TRICK_SETS } from "./motion/showtricks.ts";
import type { ShowTricks, TrickSet } from "./motion/showtricks.ts";
import { isStyle } from "./choreo.ts";
import type { StyleId } from "./choreo.ts";
import { venueById } from "./venues.ts";
import {
  MAX_REPLAY_BYTES,
  MAX_REPLAY_TICKS,
  parseReplay,
} from "../sim/replay.ts";
import type { Replay } from "../sim/replay.ts";

export const ICESHOW_SCHEMA = "edgework-iceshow/1";
export const ICESHOW_DEFAULT_VENUE = "gala";
export const ICESHOW_LIGHTS_DOWN_SECONDS = 2.0;
export const ICESHOW_PERFORM_SECONDS = 60.0;
export const ICESHOW_BOW_SECONDS = 3.6;
export const ICESHOW_TOTAL_SECONDS =
  ICESHOW_LIGHTS_DOWN_SECONDS + ICESHOW_PERFORM_SECONDS + ICESHOW_BOW_SECONDS;

export type IceShowPhase = "lights-down" | "perform" | "bow" | "done";

export interface IceShowTrickLogEntry {
  tick: number;
  time: number;
  name: string;
  clip: string;
  set: TrickSet;
}

export interface TrickInputEvent {
  tick: number;
  held?: boolean;
  choice?: { set: TrickSet; index: number | null };
}

export interface IceShowSave {
  schema: typeof ICESHOW_SCHEMA;
  venue: string;
  track: number;
  costume: number;
  style: StyleId;
  character: string;
  replay: Replay;
  trickEvents: TrickInputEvent[];
}

export interface IceShowView {
  phase: IceShowPhase;
  elapsed: number;
  remaining: number;
  lightsDown: number;
  performDuration: number;
  bowDuration: number;
  totalDuration: number;
  venue: string;
  track: number;
  costume: number;
  tricksPerformed: number;
  trickLog: IceShowTrickLogEntry[];
  lastTrickTick: number;
  lastTrickName: string;
  browsedSet: TrickSet;
}

export interface IceShowConfig {
  venue?: string;
  track?: number;
  costume?: number;
}

/**
 * Tracks one Ice Show night: lights down -> 60 s performing -> bow -> end card.
 * Pure phase clock and trick log; never writes solver state or computes scores.
 */
export class IceShowSession {
  readonly venue: string;
  readonly track: number;
  readonly costume: number;
  elapsed = 0;
  phase: IceShowPhase = "lights-down";
  lightsDown = 0;
  browsedSet: TrickSet = "skating";
  readonly trickLog: IceShowTrickLogEntry[] = [];
  private lastTrickSeq = 0;
  private lastTrickName = "";
  private lastTrickTick = -1;

  constructor(config: IceShowConfig = {}) {
    this.venue =
      config.venue && venueById(config.venue)
        ? config.venue
        : ICESHOW_DEFAULT_VENUE;
    this.track =
      Number.isInteger(config.track) && (config.track ?? 0) >= 0
        ? (config.track as number)
        : 0;
    this.costume =
      Number.isInteger(config.costume) && (config.costume ?? 0) >= 0
        ? (config.costume as number)
        : 0;
  }

  get tricksAllowed(): boolean {
    return this.phase === "perform";
  }

  get done(): boolean {
    return this.phase === "done";
  }

  get remaining(): number {
    if (this.phase === "lights-down") return ICESHOW_PERFORM_SECONDS;
    if (this.phase === "perform") {
      return Math.max(
        0,
        ICESHOW_LIGHTS_DOWN_SECONDS + ICESHOW_PERFORM_SECONDS - this.elapsed,
      );
    }
    return 0;
  }

  tick(
    dt: number,
    trickSeq = 0,
    activeTrick: { name: string; clip: string; set: TrickSet } | null = null,
    stateTick = 0,
  ): IceShowPhase {
    if (this.phase === "done") return this.phase;
    this.elapsed += dt;
    const performEnd = ICESHOW_LIGHTS_DOWN_SECONDS + ICESHOW_PERFORM_SECONDS;
    const bowEnd = performEnd + ICESHOW_BOW_SECONDS;
    if (this.elapsed < ICESHOW_LIGHTS_DOWN_SECONDS - 1e-9) {
      this.phase = "lights-down";
      this.lightsDown = Math.min(
        1,
        Math.max(0, this.elapsed / ICESHOW_LIGHTS_DOWN_SECONDS),
      );
    } else if (this.elapsed < performEnd - 1e-9) {
      this.phase = "perform";
      this.lightsDown = 1;
    } else if (this.elapsed < bowEnd - 1e-9) {
      this.phase = "bow";
      this.lightsDown = 1;
    } else {
      this.phase = "done";
      this.lightsDown = 1;
    }
    if (trickSeq > this.lastTrickSeq && activeTrick) {
      this.lastTrickSeq = trickSeq;
      this.lastTrickName = activeTrick.name;
      this.lastTrickTick = stateTick;
      this.trickLog.push({
        tick: stateTick,
        time: this.elapsed,
        name: activeTrick.name,
        clip: activeTrick.clip,
        set: activeTrick.set,
      });
    }
    return this.phase;
  }

  cycleBrowsedSet(): TrickSet {
    const idx = TRICK_SETS.indexOf(this.browsedSet);
    this.browsedSet = TRICK_SETS[(idx + 1) % TRICK_SETS.length];
    return this.browsedSet;
  }

  view(): IceShowView {
    return {
      phase: this.phase,
      elapsed: this.elapsed,
      remaining: this.remaining,
      lightsDown: this.lightsDown,
      performDuration: ICESHOW_PERFORM_SECONDS,
      bowDuration: ICESHOW_BOW_SECONDS,
      totalDuration: ICESHOW_TOTAL_SECONDS,
      venue: this.venue,
      track: this.track,
      costume: this.costume,
      tricksPerformed: this.trickLog.length,
      trickLog: this.trickLog.map((entry) => ({ ...entry })),
      lastTrickTick: this.lastTrickTick,
      lastTrickName: this.lastTrickName,
      browsedSet: this.browsedSet,
    };
  }

  resultSummary(replayed = false, mismatch = false) {
    const count = this.trickLog.length;
    const noun = count === 1 ? "trick" : "tricks";
    if (mismatch) {
      return {
        title: "Show replay mismatch",
        detail:
          "This saved show no longer matches the skating engine and was stopped instead of playing wrongly.",
        complete: false,
        replay: true,
        mode: "iceshow",
        tricksPerformed: count,
        venue: this.venue,
        track: this.track,
        costume: this.costume,
      };
    }
    return {
      title: replayed ? "Show replay finished" : "Curtain call",
      detail: `${count} ${noun} performed · nobody keeping score`,
      complete: true,
      ...(replayed ? { replay: true } : {}),
      mode: "iceshow",
      tricksPerformed: count,
      venue: this.venue,
      track: this.track,
      costume: this.costume,
    };
  }
}

/** Records changes only (button edges and trick choices) keyed by solver tick. */
export class IceShowTrickRecorder {
  private readonly log: TrickInputEvent[] = [];
  private lastHeld = false;
  private readonly lastChoices: Record<TrickSet, number | null> = {
    skating: null,
    slow: null,
    air: null,
  };

  recordHeld(tick: number, held: boolean): void {
    if (held === this.lastHeld) return;
    this.lastHeld = held;
    this.log.push({ tick, held });
  }

  recordChoice(tick: number, set: TrickSet, index: number | null): void {
    if (this.lastChoices[set] === index) return;
    this.lastChoices[set] = index;
    this.log.push({ tick, choice: { set, index } });
  }

  events(): TrickInputEvent[] {
    return this.log.map((e) =>
      e.choice
        ? { tick: e.tick, choice: { ...e.choice } }
        : { tick: e.tick, held: e.held },
    );
  }
}

/** Feeds recorded trick button and choice changes back into ShowTricks on the exact tick. */
export class IceShowTrickPlayer {
  private readonly log: readonly TrickInputEvent[];
  private cursor = 0;
  private held = false;

  constructor(log: readonly TrickInputEvent[]) {
    this.log = log;
  }

  applyAtTick(tick: number, tricks: ShowTricks): boolean {
    while (
      this.cursor < this.log.length &&
      this.log[this.cursor].tick <= tick
    ) {
      const ev = this.log[this.cursor++];
      if (ev.choice) tricks.choose(ev.choice.set, ev.choice.index);
      if (ev.held !== undefined) this.held = ev.held;
    }
    return this.held;
  }
}

export interface IceShowParseOptions {
  trackCount?: number;
}

const MAX_TRICK_EVENTS = MAX_REPLAY_TICKS * 4;
const MAX_COSTUME_INDEX = 100;
const MAX_CHARACTER_LEN = 80;

function checkObject(
  value: unknown,
  label: string,
  required: string[],
  optional: string[] = [],
): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(
      `This saved Ice Show is damaged (${label}: expected an object).`,
    );
  }
  const obj = value as Record<string, unknown>;
  for (const key of required) {
    if (!Object.hasOwn(obj, key)) {
      throw new Error(
        `This saved Ice Show is damaged (${label}.${key}: missing).`,
      );
    }
  }
  for (const key of Object.keys(obj)) {
    if (!required.includes(key) && !optional.includes(key)) {
      throw new Error(
        `This saved Ice Show is damaged (${label}.${key}: unexpected field).`,
      );
    }
  }
  return obj;
}

export function serializeIceShowSave(save: IceShowSave): string {
  const json = JSON.stringify(save);
  // Round-trip through the strict validator? Callers pass freshly built objects; keep fast and validate size.
  if (
    json.length > MAX_REPLAY_BYTES ||
    new TextEncoder().encode(json).length > MAX_REPLAY_BYTES
  ) {
    throw new Error("This saved Ice Show exceeds the 64 MiB file limit.");
  }
  return json;
}

/**
 * Strictly parses a saved Ice Show. Rejects outdated schemas, unknown venues or songs,
 * out-of-range costumes, bad trick logs, and damaged or outdated solver replays with clear messages.
 */
export function parseIceShowSave(
  json: string,
  options: IceShowParseOptions = {},
): IceShowSave {
  if (typeof json !== "string" || json.length === 0) {
    throw new Error("This saved Ice Show is empty or unreadable.");
  }
  if (
    json.length > MAX_REPLAY_BYTES ||
    new TextEncoder().encode(json).length > MAX_REPLAY_BYTES
  ) {
    throw new Error("This saved Ice Show exceeds the 64 MiB file limit.");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error("This saved Ice Show is damaged (could not parse JSON).");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("This saved Ice Show is damaged (expected an object).");
  }
  const schema = (parsed as Record<string, unknown>).schema;
  if (schema !== ICESHOW_SCHEMA) {
    throw new Error(
      typeof schema === "string"
        ? `This saved Ice Show uses an outdated or unsupported format (${schema}).`
        : "This saved Ice Show is missing its format header.",
    );
  }
  const root = checkObject(parsed, "show", [
    "schema",
    "venue",
    "track",
    "costume",
    "style",
    "character",
    "replay",
    "trickEvents",
  ]);
  if (typeof root.venue !== "string" || !venueById(root.venue)) {
    throw new Error("This saved Ice Show names an unknown rink.");
  }
  const maxTrack =
    Number.isInteger(options.trackCount) && (options.trackCount ?? 0) > 0
      ? (options.trackCount as number) - 1
      : 63;
  if (
    typeof root.track !== "number" ||
    !Number.isInteger(root.track) ||
    root.track < 0 ||
    root.track > maxTrack
  ) {
    throw new Error("This saved Ice Show names an unknown song.");
  }
  if (
    typeof root.costume !== "number" ||
    !Number.isInteger(root.costume) ||
    root.costume < 0 ||
    root.costume > MAX_COSTUME_INDEX
  ) {
    throw new Error("This saved Ice Show has an invalid costume selection.");
  }
  if (!isStyle(root.style)) {
    throw new Error("This saved Ice Show has an unknown choreography style.");
  }
  if (
    typeof root.character !== "string" ||
    root.character.length === 0 ||
    root.character.length > MAX_CHARACTER_LEN
  ) {
    throw new Error("This saved Ice Show has an invalid skater name.");
  }
  let replay: Replay;
  try {
    replay = parseReplay(JSON.stringify(root.replay));
  } catch (err) {
    const reason = err instanceof Error ? err.message : "invalid replay";
    throw new Error(`This saved Ice Show cannot be played back (${reason}).`);
  }
  if (
    !Array.isArray(root.trickEvents) ||
    root.trickEvents.length > MAX_TRICK_EVENTS
  ) {
    throw new Error("This saved Ice Show has a damaged trick log.");
  }
  const maxTick = replay.frames.length;
  let lastTick = 0;
  let lastHeldTick = -1;
  let lastHeldVal = false;
  const trickEvents: TrickInputEvent[] = [];
  for (let i = 0; i < root.trickEvents.length; i++) {
    const ev = checkObject(
      root.trickEvents[i],
      `trickEvents[${i}]`,
      ["tick"],
      ["held", "choice"],
    );
    if (
      typeof ev.tick !== "number" ||
      !Number.isInteger(ev.tick) ||
      ev.tick < 0 ||
      ev.tick > maxTick
    ) {
      throw new Error(
        `This saved Ice Show has a damaged trick log (tick out of range at entry ${i}).`,
      );
    }
    if (ev.tick < lastTick) {
      throw new Error(
        `This saved Ice Show has a damaged trick log (entries out of order at entry ${i}).`,
      );
    }
    lastTick = ev.tick;
    const hasHeld = Object.hasOwn(ev, "held");
    const hasChoice = Object.hasOwn(ev, "choice");
    if (!hasHeld && !hasChoice) {
      throw new Error(
        `This saved Ice Show has a damaged trick log (empty entry ${i}).`,
      );
    }
    const out: TrickInputEvent = { tick: ev.tick };
    if (hasHeld) {
      if (typeof ev.held !== "boolean") {
        throw new Error(
          `This saved Ice Show has a damaged trick log (invalid button state at entry ${i}).`,
        );
      }
      if (ev.tick === lastHeldTick) {
        throw new Error(
          `This saved Ice Show has a damaged trick log (duplicate button change at tick ${ev.tick}).`,
        );
      }
      if (ev.held === lastHeldVal) {
        throw new Error(
          `This saved Ice Show has a damaged trick log (redundant button state at entry ${i}).`,
        );
      }
      lastHeldTick = ev.tick;
      lastHeldVal = ev.held;
      out.held = ev.held;
    }
    if (hasChoice) {
      const ch = checkObject(ev.choice, `trickEvents[${i}].choice`, [
        "set",
        "index",
      ]);
      if (
        typeof ch.set !== "string" ||
        !TRICK_SETS.includes(ch.set as TrickSet)
      ) {
        throw new Error(
          `This saved Ice Show has a damaged trick log (unknown trick set at entry ${i}).`,
        );
      }
      const set = ch.set as TrickSet;
      if (ch.index !== null) {
        if (
          typeof ch.index !== "number" ||
          !Number.isInteger(ch.index) ||
          ch.index < 0 ||
          ch.index >= SHOW_TRICKS[set].length
        ) {
          throw new Error(
            `This saved Ice Show has a damaged trick log (trick index out of range at entry ${i}).`,
          );
        }
      }
      out.choice = { set, index: ch.index as number | null };
    }
    trickEvents.push(out);
  }
  return {
    schema: ICESHOW_SCHEMA,
    venue: root.venue,
    track: root.track,
    costume: root.costume,
    style: root.style,
    character: root.character,
    replay,
    trickEvents,
  };
}

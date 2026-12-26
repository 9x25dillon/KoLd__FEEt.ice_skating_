// game/pair-types.ts — what the pairs event's modules say to each other. Types, and the few constants
// they share; nothing here does anything. docs/pairs-event.md is the design these come from.
//
//   devices.ts         what controller is this, and how its sticks and triggers are read
//   pair-controls.ts   a pad and a seat        -> PairIntent, SkatingInput, CoachIntent
//   pair-elements.ts   the elements            -> PairElement[]
//   motion/pairs.ts    two bodies in a hold    -> PairClip[]
//   pair-program.ts    a programme to skate    -> PairProgram, its checks and its worth
//   pair-event.ts      the event being skated  -> PairEventView, and the partner's state
//
// FRAMES. A body frame is game/motion/types.ts's: x to that skater's right, y up, z behind (they face
// -z). Angles in Place are degrees, positive anticlockwise seen from above. Ice positions are the sim's
// metres (game/rink.ts RINK).
//
// WHO IS WHO. "Lead" and "partner" are roles in a hold, not people: any skater can take either, and
// nothing here asks who they are.

import type { Ease, Pose } from "./motion/types.ts";
import type { BreathView } from "./breath.ts";
import type { SkatingInput } from "../sim/types.ts";

export type Discipline = "pairs" | "dance";

/** Which controller is whose. The coach is the third pad: it calls, lights and cheers, and never skates. */
export type Seat = "lead" | "partner" | "coach";
export const SEATS: readonly Seat[] = ["lead", "partner", "coach"];

export type PairFamily =
  // pairs, in contact
  | "lift" | "twist" | "throw" | "deathSpiral" | "pairSpin"
  // ice dance
  | "danceLift" | "danceSpin" | "twizzles" | "pattern"
  // both
  | "sideBySide" | "steps" | "choreo";

/** How two skaters are joined. */
export type HoldId =
  | "none"
  | "handInHand"   // side by side, inside hands
  | "handToHand"   // facing, both hands; also a press lift's grip
  | "waltz"        // closed, facing
  | "foxtrot"      // half open, both looking the same way
  | "kilian"       // side by side, hips together, hands at her waist and in front
  | "tandem"       // one behind the other, facing the same way
  | "crossed"      // side by side, arms crossed in front
  | "armpit" | "waist" | "handToHip" | "lasso"   // the lift groups' grips
  | "pivot"        // a death spiral's one arm
  | "embrace"      // close, for a pair spin
  | "armToArm";    // the twist's grip

// ── what the players ask ─────────────────────────────────────────────────────

export type WheelDir = "up" | "right" | "down" | "left";

/** One skater's side of the partnership, this tick. The same few things in every element, so there is one language to learn. */
export interface PairIntent {
  /** Held: my hand is offered, or stays in yours. Let go and the hold comes apart, safely. */
  join: boolean;
  /** Held this tick. It is the PRESS that is timed: both together is what starts and ends an element. */
  cue: boolean;
  /** 0..1: how firmly I hold my own weight. Both have to keep it near the band the element asks for. */
  tension: number;
  /** The right stick, -1..1: the line I make in the element. */
  shape: { x: number; y: number };
  /** Pressed this tick: choose what the wheel offers that way. */
  wheel: WheelDir | null;
  /** Pressed this tick: the next (1) or last (-1) position, or hold. */
  change: -1 | 0 | 1;
  /** Held: spend breath (game/boost.ts). Both at once is worth more than twice one. */
  boost: boolean;
}
export const IDLE_INTENT: PairIntent = { join: false, cue: false, tension: 0.5, shape: { x: 0, y: 0 }, wheel: null, change: 0, boost: false };

/** The third pad. Everything it does helps or decorates; nothing it does can put a skater on the ice. */
export interface CoachIntent {
  /** Pressed this tick: call the element the wheel offers that way. The skaters may skate it or not. */
  call: WheelDir | null;
  /** Pressed this tick, and scored against the beat: a light and music accent. */
  accent: boolean;
  /** The follow spot, -1..1 off the couple. */
  spot: { x: number; y: number };
  /** Held: count them in. Widens the cue's window a little while it is held on the beat. */
  count: boolean;
  /** Pressed this tick: the crowd's lift, which gives both a little breath. */
  cheer: boolean;
  /** Which camera: 0 follow, 1 two-shot, 2 wide, 3 rail; null when not pressed. */
  camera: number | null;
}
export const IDLE_COACH: CoachIntent = { call: null, accent: false, spot: { x: 0, y: 0 }, count: false, cheer: false, camera: null };

/** What one tick of the event is given. A seat with nobody in it is null, and the event skates it itself. */
export interface PairSeats {
  lead: PairIntent;
  partner: PairIntent | null;
  /** The partner player's own skating; null when the event skates the partner. */
  partnerSkate: SkatingInput | null;
  coach: CoachIntent | null;
}

// ── the elements ─────────────────────────────────────────────────────────────

export interface PairElement {
  /** "lift.5a", "twist.3", "throw.3s", "ds.bo", "spin.pco", "dance.stationary-lift". Unique. */
  id: string;
  /** As a protocol writes it: "5ALi", "3Tw", "3STh", "BoDs", "PCoSp", "StaLi". */
  code: string;
  name: string;
  discipline: Discipline | "both";
  family: PairFamily;
  /** A pairs lift's group, 1..5. */
  group?: number;
  /** Turns: of the couple in a lift or a spin, of the partner in a twist or a throw. */
  turns: number;
  /** 1..10, the game's own ladder of how hard it is. AUTHORED. */
  rung: number;
  /** The game's points at its base. AUTHORED for play: not the ISU's scale of values. */
  worth: number;
  /** What can be added to it, each a level: at most four count. */
  features: readonly string[];
  /** What it needs before it can start. `curve` is 1/m, + to the lead's left, 0 straight. */
  entry: { speed: readonly [number, number]; holds: readonly HoldId[]; leadForward: boolean; partnerForward: boolean; curve: number };
  /** Seconds to get into it, that it is held for full credit, and to come out. */
  seconds: { enter: number; hold: number; exit: number };
  /** Metres the partner's hips rise above standing. */
  height: number;
  /** The tension band both hold, 0..1. */
  band: readonly [number, number];
  /** Breath each spends on it, 0..1. */
  breath: number;
  /** game/motion/pairs.ts's clip. */
  clip: string;
  note: string;
}

/** The two of them, as an element's readiness reads them. */
export interface Couple {
  hold: HoldId;
  /** 0..1. */
  holdQuality: number;
  /** m/s over the ice, each. */
  speed: number;
  partnerSpeed: number;
  /** m between their hips. */
  gap: number;
  leadForward: boolean;
  partnerForward: boolean;
  /** 1/m, + to the lead's left. */
  curve: number;
  /** On the ice, upright and doing nothing else. */
  leadFree: boolean;
  partnerFree: boolean;
}

// ── two bodies ───────────────────────────────────────────────────────────────

/** Where the partner is from the lead: metres in the lead's body frame, `y` the partner's pelvis over the ICE, `yaw` how far they are turned from the lead's facing. */
export interface Place { x: number; y: number; z: number; yaw: number }

export type Grip = "handL" | "handR" | "ribsL" | "ribsR" | "waistL" | "waistR" | "hipL" | "hipR" | "back" | "thighL" | "thighR";
/** A hand of the lead's on something of the partner's, for the share of the clip from `from` to `until`. The client closes the last centimetres with IK. */
export interface HandLink { lead: "handL" | "handR"; to: Grip; from: number; until: number }

export interface PairKey { t: number; lead: Pose; partner: Pose; place: Place; ease?: Ease }
export interface PairClip {
  id: string;
  name: string;
  family: PairFamily | "hold";
  /** Phases for an element (3, or 4 with a flight), seconds for a hold or a position: docs/pairs-event.md. */
  duration: number;
  loop: boolean;
  keys: readonly PairKey[];
  links: readonly HandLink[];
  note: string;
}
/** A clip at one moment. `links` are only those that hold just then. */
export interface PairSample { lead: Pose; partner: Pose; place: Place; links: readonly HandLink[] }

/** What a client is told to draw on one skater: skater.gd's own `motion` (layer "full" is the whole body, "arms" only the arms and head). */
export interface BodyMotion { layer: "full" | "body" | "arms"; pose: Pose }

// ── the programme ────────────────────────────────────────────────────────────

export type SegmentId = "short" | "free" | "rhythm" | "freeDance" | "open";

/** One thing in a programme: which element, when, and where on the ice it is meant to happen. */
export interface ProgramSlot {
  element: string;
  /** Seconds into the music. The studio puts it on a bar. */
  at: number;
  /** How many of the element's features are planned, 0..4. */
  level: number;
  x: number;
  y: number;
}
export interface PairProgram {
  version: 1;
  name: string;
  discipline: Discipline;
  segment: SegmentId;
  track: number;
  seconds: number;
  /** A character from game/characters.ts, or "". */
  character: string;
  slots: readonly ProgramSlot[];
}

// ── the event, as a client sees it ───────────────────────────────────────────

export type PairPhase =
  | "approach"   // chosen; not ready to start yet
  | "cue"        // ready; waiting for both presses
  | "enter" | "hold" | "exit"
  | "air" | "catch"   // a twist's or a throw's flight, and the lead's hands for a twist
  | "land";
/** How near together the two presses were. */
export type CueGrade = "as one" | "together" | "close" | "apart";

export interface PairOffer {
  dir: WheelDir;
  id: string;
  code: string;
  name: string;
  /** 0..1: how nearly it could start now. */
  ready: number;
  /** What is missing, in a few words; "" when nothing is. */
  why: string;
}

export interface SeatView {
  /** "player", or "event" when the event is skating it. */
  by: "player" | "event";
  join: boolean;
  tension: number;
  boost: boolean;
  breath: BreathView;
}

export interface PairElementView {
  id: string;
  code: string;
  name: string;
  family: PairFamily;
  phase: PairPhase;
  /** Seconds into the phase, and how long it lasts (0: until something ends it). */
  t: number;
  of: number;
  /** Levels earned so far, and what for. */
  level: number;
  features: readonly { name: string; done: boolean }[];
  /** The next pair of presses: seconds until it is asked, how wide it is, and where each came (seconds from the mark, null not yet). */
  cue: { inSeconds: number; width: number; lead: number | null; partner: number | null; grade: CueGrade | null };
  tension: { lead: number; partner: number; band: readonly [number, number]; steady: number };
  /** 0..1 so far. */
  quality: number;
}

export interface PairEventView {
  discipline: Discipline;
  seats: { lead: SeatView; partner: SeatView; coach: boolean };
  hold: HoldId;
  /** 0..1: how good the hold is just now. */
  holdQuality: number;
  /** 0..1: how nearly they are one: speed, line, edge and beat. */
  unison: number;
  offers: readonly PairOffer[];
  element: PairElementView | null;
  /** What to draw on each, and where the partner is from the lead while the element carries them. */
  bodies: { lead: BodyMotion | null; partner: BodyMotion | null; place: Place | null; links: readonly HandLink[] };
  program: { name: string; clock: number; seconds: number; index: number; slots: readonly { code: string; name: string; at: number; state: "todo" | "next" | "now" | "done" | "missed"; points: number | null }[] } | null;
  score: { elements: number; unison: number; total: number };
  /** The last element finished, for a second or two after it. */
  last: { code: string; name: string; points: number; grade: CueGrade | null; level: number; say: string } | null;
  /** One line for the HUD. */
  say: string;
}

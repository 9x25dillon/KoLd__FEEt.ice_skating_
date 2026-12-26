// game/pack-types.ts — what the fx pack's parts say to each other and to a client. Types only.
//
//   characters.ts   who somebody is on the ice: their gestures, colours and motif   -> Character
//   embellish.ts    what a boost adds to what they just did                         -> EmbellishView
//   trickbook.ts    every element, and how this player is getting on with it        -> TrickEntry, LedgerView
//   pack.ts         all of it behind one object                                     -> PackView (frame.pack)
//
// docs/boost-and-tricks.md is the design. Everything in a view is plain JSON: a client in any engine reads it.

import type { CarriageView, LayerPose } from "./carriage.ts";
import type { StyleId } from "./choreo.ts";
import type { AirPosition } from "./motion/jumps.ts";
import type { Heritage } from "./motion/heritage.ts";
import type { RouteView, RouteWant } from "./route.ts";

// ── characters ───────────────────────────────────────────────────────────────

/** What drifts off somebody when they boost. A client draws each from one shader and a shape number: fx/character_fx.gd. */
export type Motif = "snow" | "petals" | "feathers" | "sparks" | "leaves" | "notes" | "ribbons" | "stars" | "ink" | "water" | "embers" | "glass";
export const MOTIFS: readonly Motif[] = ["snow", "petals", "feathers", "sparks", "leaves", "notes", "ribbons", "stars", "ink", "water", "embers", "glass"];

/** "rrggbb", no hash. */
export interface Palette { main: string; accent: string; spark: string }

/** The moments a boost can dress. */
export type Occasion = "takeoff" | "air" | "landing" | "spinIn" | "spin" | "spinOut" | "turn" | "edge" | "glide" | "stop" | "combo" | "finish";

/** One thing a character does there, under a boost. */
export interface Flourish {
  /** What the caption calls it: "The snowbank", "Ringmaster's bow". */
  name: string;
  /** 0..1: how big the effect is. */
  power: number;
  /** Breath it costs, 0..0.12, on top of the boost's own. */
  breath: number;
}

export interface Character {
  /** "rival:Ansa Merrow", "origin:ballet", or "style:classical" for a skater nobody has written about yet. */
  id: string;
  name: string;
  /** Two or three words: "The frozen lake". */
  title: string;
  style: StyleId;
  /** One line on how they move, for the character screen. */
  note: string;
  palette: Palette;
  motif: Motif;
  /** How they like to be in the air when there is room for it. */
  air: AirPosition;
  /** Their own gestures, written as lines (game/motion/heritage.ts line(entry, "gesture")): carriage.ts learns them. */
  lines: readonly Heritage[];
  flourish: Partial<Record<Occasion, Flourish>>;
  /** How the boost's trail moves: width in metres, seconds it lasts, and how much it waves, 0..1. */
  trail: { width: number; seconds: number; wave: number };
}

export interface FlourishView extends Flourish {
  /** Goes up by one for each: a client plays an id once. */
  id: number;
  on: Occasion;
  /** Sim metres and height, where it happened; the way they were travelling; and rad/s they were turning. */
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  turn: number;
}
export interface EmbellishView {
  character: Pick<Character, "id" | "name" | "title" | "style" | "palette" | "motif" | "trail">;
  /** 0..1: how much of the character is showing now. It comes in with the boost and lingers a moment after. */
  showing: number;
  /** The last one, for a second and a half after it; null otherwise. */
  flourish: FlourishView | null;
  /** Different flourishes in a row without a fall or a repeat: a variety meter, for show. */
  chain: number;
}

// ── the trick book ───────────────────────────────────────────────────────────

export type TrickFamily = "jump" | "combination" | "spin" | "step" | "turn" | "field" | "choreography" | "historic";
export interface TrickEntry {
  /** "3Lz", "CCoSp", "StSq", "spiral", "hydroblade". Unique. */
  id: string;
  /** As a protocol writes it, or "" for something with no code of its own. */
  code: string;
  name: string;
  family: TrickFamily;
  /** The base value in data/*.csv at its lowest level, or null where that data has none. Never made up. */
  base: number | null;
  /** 1..10, the game's own ladder. AUTHORED. */
  rung: number;
  /** Seen in a senior programme at a national championship. */
  national: boolean;
  /** What game/route.ts lays for it, or null. */
  route: RouteWant | null;
  /** The clip that shows it (game/motion), or "". */
  clip: string;
  /** How to skate it, in the body's words, not the controller's. */
  how: string;
  /** What a judge looks at. */
  judged: string;
  /** Where it comes from, one sentence; "" where that is not known. */
  history: string;
  /** Ids to learn first. */
  after: readonly string[];
}
export interface TrickRecord { tried: number; clean: number; /** Best quality seen, 0..1. */ best: number }
export interface LedgerView {
  /** The last element finished, for two seconds after it. */
  last: { id: string; name: string; code: string; clean: boolean; quality: number; first: boolean; say: string } | null;
  known: number;
  of: number;
  /** The next one worth trying. */
  next: { id: string; name: string; code: string; why: string } | null;
}

// ── the frame ────────────────────────────────────────────────────────────────

export interface PackView {
  /** What fx/pose_layer.gd lays over them now: a jump's shape, or the carriage's line, or the pump. */
  pose: LayerPose | null;
  /** Which of those it is. */
  from: "jump" | "line" | "pump" | "none";
  line: CarriageView["line"];
  /** m/s^2, their own frame: for cloth, camera and rumble. */
  felt: CarriageView["felt"];
  route: RouteView | null;
  embellish: EmbellishView;
  ledger: LedgerView;
  /** The blade that is cutting: which foot, metres deep, 0..1 how hard it is being pressed, and 0..1 of its grip in use. */
  cut: { foot: number; depth: number; press: number; used: number };
}

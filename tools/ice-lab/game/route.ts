// game/route.ts — the blade route: a line on the ice to follow into the next element.
//
// The owner, 2026-12-24: "a small highlighted skate blade route to follow for maximum inertia and
// vertical and horizontal momentum to help with ... landing harder and harder trick sequences."
//
// A jump is made before it leaves the ice. What it needs is written down already, in
// data/entry-templates.json: how fast to arrive, on how long and how tight a curve. This lays that
// out from where she is now: ice to build speed on, the setup, the entry curve closing toward the
// takeoff, where the knee goes down, the flight over the ice, and the back outside edge out of it.
// A second jump grows out of the first one's landing edge, as it does for a skater.
//
// It tries a fan of ways to build the speed and keeps the one with the most room: clear of the
// boards (game/rink.ts) and of a venue's stones, the takeoff and the landing well inside.
//
// It reads the state and writes nothing: a player who ignores it skates exactly as before. What
// the clients draw is view(): the points, the marks, how well she is on the line, and one short cue.
//
// THE NUMBERS ARE AUTHORED (L3) except the ones marked transcribed.

import type { SkaterState } from "../sim/types.ts";
import type { Foot, Edge, Dir } from "../sim/types.ts";
import { DIR, EDGE, FOOT, MOVE } from "../sim/types.ts";
import { ENTRY_SPEED, JUMP, JUMP_CODE, JUMP_DEFS, JUMP_NONE, JUMP_PHASE, jumpSense } from "../sim/jump.ts";
import { atan2, clamp, cos, lerp, saturate, sin, wrapPi } from "../sim/math.ts";
import { RINK, STONE_BODY } from "./rink.ts";
import type { Stone } from "./venues.ts";

const G = 9.81;

// ── what a jump asks for ─────────────────────────────────────────────────────

/** data/entry-templates.json template_length_m and max_curvature, in JUMP order: T, S, Lo, F, Lz, A. Transcribed. */
export const ENTRY_LENGTH = [7, 8, 6.5, 9, 12, 10] as const;
export const ENTRY_CURVE = [0.11, 0.14, 0.13, 0.10, 0.06, 0.09] as const;
/** The Euler, the one-turn step between jumps: not one of sim/jump.ts's six, so it is numbered after them. */
export const EULER = 6;
/** Share of the triple's entry speed that each number of turns wants, 0 (a hop) to 4. */
const SPEED_SHARE = [0.5, 0.62, 0.82, 1, 1.06] as const;
/** Seconds in the air for each number of turns. */
const AIR_SECONDS = [0.3, 0.42, 0.54, 0.66, 0.74] as const;
/** What is left of the speed after a landing: data/entry-templates.json's exit_speed_factor is 0.72 for the whole jump. Transcribed. */
const EXIT_SPEED = 0.72;
/** Seconds of knee before the takeoff (sim/jump.ts's ideal load is 0.3). */
const LOAD_SECONDS = 0.32;
/** 1/m the landing edge starts at, and opens to. */
const LAND_CURVE = [0.15, 0.085] as const;

export interface JumpWant { kind: number; revolutions: number }
export type FieldMove = "spiral" | "ina-bauer" | "spread-eagle" | "hydroblade";
export type RouteWant =
  | { do: "jump"; jumps: readonly JumpWant[] }
  | { do: "spin"; flying: boolean }
  | { do: "steps" }
  | { do: "field"; move: FieldMove };

const REVS = ["", "Single", "Double", "Triple", "Quad"];
const NAMES = ["toe loop", "Salchow", "loop", "flip", "Lutz", "Axel", "Euler"];
/** "3Lz+3T". */
export function codeOf(jumps: readonly JumpWant[]): string {
  return jumps.map(j => j.kind === EULER ? "1Eu" : `${j.revolutions}${JUMP_CODE[j.kind] ?? "?"}`).join("+");
}
/** "Triple Lutz, triple toe loop". */
export function sayJumps(jumps: readonly JumpWant[]): string {
  const said = jumps.map(j => j.kind === EULER ? "Euler" : `${REVS[j.revolutions] ?? ""} ${NAMES[j.kind] ?? "jump"}`.trim());
  return said.map((s, i) => i === 0 ? s : s.toLowerCase()).join(", ");
}

/** m/s to arrive at the takeoff with. */
export const speedFor = (j: JumpWant): number =>
  j.kind === EULER ? 3 : ENTRY_SPEED[j.kind] * SPEED_SHARE[clamp(j.revolutions, 0, 4)];
export const airFor = (j: JumpWant): number => j.kind === EULER ? 0.26 : AIR_SECONDS[clamp(j.revolutions, 0, 4)];

/**
 * Which way an edge curves the way she is travelling: +1 anticlockwise from above, -1 clockwise.
 * On an outside edge she leans out over that foot, on an inside edge in across it; travelling
 * backward, the same lean curves the path the other way.
 */
export function edgeCurve(foot: Foot, side: Edge, dir: Dir): number {
  const leansRight = foot === FOOT.Right ? side === EDGE.Outside : side === EDGE.Inside;
  return leansRight === (dir === DIR.Backward) ? 1 : -1;
}
const entryCurve = (kind: number): number =>
  kind === EULER ? 1 : edgeCurve(JUMP_DEFS[kind].foot, JUMP_DEFS[kind].side, JUMP_DEFS[kind].dir);

// ── the ladder: harder and harder ────────────────────────────────────────────

const { Toeloop: T, Salchow: S, Loop: Lo, Flip: F, Lutz: Lz, Axel: A } = JUMP;
const j = (revolutions: number, kind: number): JumpWant => ({ kind, revolutions });
/** Every jump and combination on the way from a first single to a quad, in the order a coach would ask for them. */
export const LADDER: readonly (readonly JumpWant[])[] = [
  [j(1, T)], [j(1, S)], [j(1, Lo)], [j(1, F)], [j(1, Lz)], [j(1, Lo), j(1, Lo)], [j(1, A)],
  [j(2, S)], [j(2, T)], [j(1, A), j(1, T)], [j(2, Lo)], [j(2, F)], [j(2, F), j(1, T)], [j(2, Lz)], [j(2, Lz), j(2, T)], [j(2, Lo), j(2, Lo)],
  [j(2, A)], [j(2, A), j(2, T)], [j(2, F), j(1, EULER), j(2, S)],
  [j(3, S)], [j(3, T)], [j(3, S), j(2, T)], [j(3, T), j(3, T)], [j(3, Lo)], [j(3, F)], [j(3, F), j(2, T)], [j(3, Lz)], [j(3, Lz), j(2, T), j(2, Lo)],
  [j(3, Lz), j(3, T)], [j(3, F), j(1, EULER), j(3, S)], [j(3, Lz), j(2, A)],
  [j(3, A)], [j(3, A), j(2, T)], [j(4, T)], [j(4, S)], [j(4, T), j(3, T)], [j(4, Lo)], [j(4, F)], [j(4, Lz)], [j(4, Lz), j(3, T)], [j(4, A)],
];
/** Clean ones in a row to move up a rung, and misses in a row to come back down one. */
export const CLIMB = 2, SLIP = 2;

export class RouteLadder {
  rung = 0;
  clean = 0;
  missed = 0;
  /** How far into this rung's combination she has landed. */
  landed = 0;
  /** Jumps they asked for instead of the rung's, from the trick book. It moves no rungs either way. */
  asked: readonly JumpWant[] | null = null;
  private lastTick = -1;
  constructor(rung = 0) { this.rung = clamp(Math.round(rung), 0, LADDER.length - 1); }
  get jumps(): readonly JumpWant[] { return this.asked ?? LADDER[this.rung]; }

  /** Reads the last landing once. True when the rung moved. */
  read(s: SkaterState): boolean {
    const r = s.landed;
    if (r.tick < 0 || r.tick === this.lastTick) return false;
    this.lastTick = r.tick;
    if (r.kind === JUMP_NONE) return false;
    const want = this.jumps[this.landed] ?? this.jumps[0];
    const ok = !r.fall && !r.stepOut && !r.twoFoot && r.revolutions >= want.revolutions;
    if (!ok) {
      this.landed = 0; this.clean = 0;
      if (++this.missed < SLIP) return false;
      this.missed = 0;
      if (this.rung === 0 || this.asked) return false;
      this.rung--;
      return true;
    }
    if (++this.landed < this.jumps.length) return false;
    this.landed = 0; this.missed = 0;
    if (++this.clean < CLIMB || this.asked || this.rung >= LADDER.length - 1) return false;
    this.clean = 0;
    this.rung++;
    return true;
  }
  /** She went off to do something else: the combination starts over. */
  drop(): void { this.landed = 0; }
}

// ── laying the line ──────────────────────────────────────────────────────────

export type RoutePhase = "build" | "set" | "entry" | "load" | "air" | "land" | "out" | "hold";
export const PHASES: readonly RoutePhase[] = ["build", "set", "entry", "load", "air", "land", "out", "hold"];
const PH = Object.fromEntries(PHASES.map((p, i) => [p, i])) as Record<RoutePhase, number>;

/** One point, in sim metres: where, how high (a flight), the speed to have there, the curve (1/m, + anticlockwise), which phase. */
export interface RoutePoint { x: number; y: number; z: number; v: number; k: number; phase: number }
export type MarkKind = "load" | "pick" | "takeoff" | "land" | "centre" | "change";
/** A place on the line worth drawing by itself; dx, dy is the way she is travelling there. */
export interface RouteMark { kind: MarkKind; x: number; y: number; dx: number; dy: number; turns: number; label: string }

export interface RoutePlan {
  id: number;
  code: string;
  label: string;
  points: RoutePoint[];
  marks: RouteMark[];
  /** Metres of ice it keeps from the boards and stones at its closest. */
  room: number;
}

interface Piece { metres: number; k0: number; k1: number; v0: number; v1: number; phase: RoutePhase; rise?: number; mark?: { kind: MarkKind; turns: number; label: string } }
interface Start { x: number; y: number; heading: number; speed: number; curve: number }

/** Metres between points. */
const STEP = 0.2;
/** m/s she gains for each metre of ice given to building speed. */
const GAIN_PER_METRE = 0.3;
const MOST_BUILD = 24, LEAST_SPEED = 1.8;

function lay(from: Start, pieces: readonly Piece[]): { points: RoutePoint[]; marks: RouteMark[] } {
  const points: RoutePoint[] = [], marks: RouteMark[] = [];
  let { x, y } = from, a = from.heading;
  for (const p of pieces) {
    if (p.metres <= 0) continue;
    if (p.mark) marks.push({ ...p.mark, x, y, dx: cos(a), dy: sin(a) });
    const n = Math.max(1, Math.round(p.metres / STEP)), ds = p.metres / n;
    for (let i = 0; i < n; i++) {
      const u = i / n;
      points.push({ x, y, z: p.rise ? 4 * p.rise * u * (1 - u) : 0, v: lerp(p.v0, p.v1, u), k: lerp(p.k0, p.k1, u), phase: PH[p.phase] });
      // Through the middle of the step: an arc drawn from its ends drifts outward.
      const k = lerp(p.k0, p.k1, u + 0.5 / n), half = a + k * ds / 2;
      x += cos(half) * ds; y += sin(half) * ds; a += k * ds;
    }
  }
  const last = pieces[pieces.length - 1];
  points.push({ x, y, z: 0, v: last.v1, k: last.k1, phase: PH[last.phase] });
  return { points, marks };
}

/** The ways of building speed it tries: two lobes, each this tight and either way. */
const LOBES = [0, 1 / 20, -1 / 20, 1 / 12, -1 / 12, 1 / 8, -1 / 8, 1 / 6, -1 / 6] as const;

function buildPieces(from: Start, need: number, a: number, b: number, extra: number): { pieces: Piece[]; curve: number; speed: number } {
  const v = Math.max(from.speed, LEAST_SPEED);
  const metres = clamp((need + 0.25 - v) / GAIN_PER_METRE, 0, MOST_BUILD) + extra;
  if (metres < 0.8) return { pieces: [], curve: from.curve, speed: v };
  const top = Math.max(need + 0.25, v - 0.02 * metres), mid = lerp(v, top, 0.55);
  return {
    pieces: [
      { metres: metres / 2, k0: from.curve, k1: a, v0: v, v1: mid, phase: "build" },
      { metres: metres / 2, k0: a, k1: b, v0: mid, v1: top, phase: "build" },
    ], curve: b, speed: top,
  };
}

function jumpPieces(from: Start, jumps: readonly JumpWant[], sense: number, a: number, b: number, extra: number): Piece[] {
  const first = jumps[0], need = speedFor(first);
  const built = buildPieces(from, need, a, b, extra);
  const out = built.pieces;
  let v = built.speed, curve = built.curve;
  jumps.forEach((want, n) => {
    const bend = entryCurve(want.kind) * sense * (want.kind === EULER ? 0.14 : ENTRY_CURVE[want.kind]);
    if (n === 0) {
      const at = Math.min(v, need + 0.25);
      out.push({ metres: 2.2, k0: curve, k1: bend * 0.35, v0: v, v1: at, phase: "set" });
      // The curve closes as she nears the takeoff: the same speed on a tighter edge turns her faster.
      out.push({ metres: ENTRY_LENGTH[want.kind] * (0.55 + 0.15 * want.revolutions), k0: bend * 0.35, k1: bend, v0: at, v1: need, phase: "entry" });
      v = need;
    } else {
      // The landing edge IS the next entry.
      out.push({ metres: v * (want.kind === EULER ? 0.18 : 0.42), k0: sense * LAND_CURVE[0], k1: bend, v0: v, v1: v * 0.97, phase: "land" });
      v *= 0.97;
    }
    const toe = want.kind !== EULER && JUMP_DEFS[want.kind].toe;
    out.push({ metres: v * LOAD_SECONDS, k0: bend, k1: bend * 1.2, v0: v, v1: v, phase: "load", mark: { kind: "load", turns: 0, label: "Knee" } });
    const air = airFor(want);
    out.push({
      metres: v * 0.82 * air, k0: 0, k1: 0, v0: v, v1: v * 0.86, phase: "air", rise: G * air * air / 8,
      mark: { kind: toe ? "pick" : "takeoff", turns: want.kind === EULER ? 1 : want.revolutions, label: codeOf([want]) },
    });
    v *= EXIT_SPEED + 0.1;
    curve = sense * LAND_CURVE[0];
  });
  out.push({ metres: Math.max(2.5, v * 1.1), k0: curve, k1: sense * LAND_CURVE[1], v0: v, v1: v * 0.9, phase: "land", mark: { kind: "land", turns: 0, label: "Hold" } });
  out.push({ metres: 3, k0: sense * LAND_CURVE[1], k1: 0, v0: v * 0.9, v1: v * 0.88, phase: "out" });
  return out;
}

function spinPieces(from: Start, flying: boolean, sense: number, a: number, b: number, extra: number): Piece[] {
  const need = flying ? 5.5 : 3.8;
  const built = buildPieces(from, need, a, b, extra), out = built.pieces;
  const v = Math.min(built.speed, need + 0.25);
  out.push({ metres: 2, k0: built.curve, k1: sense * 0.1, v0: built.speed, v1: v, phase: "set" });
  // Winding in to a point: the entry curve closes until there is nowhere left to go but round.
  out.push({ metres: flying ? 7 : 4.5, k0: sense * 0.12, k1: sense * 0.55, v0: v, v1: need * 0.85, phase: "entry" });
  if (flying) out.push({ metres: 1.4, k0: 0, k1: 0, v0: need * 0.85, v1: need * 0.6, phase: "air", rise: 0.3, mark: { kind: "takeoff", turns: 1, label: "Fly" } });
  out.push({ metres: 1.6, k0: sense * 0.8, k1: sense * 3.2, v0: need * 0.6, v1: 0.6, phase: "hold", mark: { kind: "centre", turns: 0, label: "Spin" } });
  return out;
}

function stepPieces(from: Start, sense: number, a: number, extra: number): Piece[] {
  const built = buildPieces(from, 4.6, a, a, extra), out = built.pieces;
  let k = sense / 5, at = built.curve;
  // A serpentine: five lobes the width of the pattern, a change of edge on every crossing of the line.
  for (let i = 0; i < 5; i++) {
    out.push({ metres: 1, k0: at, k1: k, v0: 4.6 - i * 0.12, v1: 4.6 - i * 0.12, phase: "entry", ...(i ? { mark: { kind: "change" as const, turns: 0, label: "Edge" } } : {}) });
    out.push({ metres: 5.2, k0: k, k1: k, v0: 4.6 - i * 0.12, v1: 4.5 - i * 0.12, phase: "entry" });
    at = k; k = -k;
  }
  out.push({ metres: 3, k0: at, k1: 0, v0: 4, v1: 3.9, phase: "out" });
  return out;
}

const FIELD: Record<FieldMove, { speed: number; lobes: readonly (readonly [number, number])[] }> = {
  // [curve 1/m, metres]: a spiral shows both edges; the eagle and the Bauer are one long one; the blade lies over in a circle.
  spiral: { speed: 5.4, lobes: [[1 / 8, 11], [-1 / 8, 9]] },
  "ina-bauer": { speed: 5.6, lobes: [[1 / 14, 14]] },
  "spread-eagle": { speed: 5.6, lobes: [[1 / 9, 15]] },
  hydroblade: { speed: 6, lobes: [[1 / 3.4, 13]] },
};
function fieldPieces(from: Start, move: FieldMove, sense: number, a: number, b: number, extra: number): Piece[] {
  const f = FIELD[move], built = buildPieces(from, f.speed, a, b, extra), out = built.pieces;
  let at = built.curve, v = Math.min(built.speed, f.speed + 0.25);
  f.lobes.forEach(([bend, metres], i) => {
    out.push({ metres: 1.6, k0: at, k1: bend * sense, v0: v, v1: v, phase: "entry", ...(i ? { mark: { kind: "change" as const, turns: 0, label: "Edge" } } : {}) });
    out.push({ metres, k0: bend * sense, k1: bend * sense, v0: v, v1: v * 0.9, phase: "hold" });
    at = bend * sense; v *= 0.9;
  });
  out.push({ metres: 2.5, k0: at, k1: 0, v0: v, v1: v, phase: "out" });
  return out;
}

/** Metres from a point to the nearest board or stone, less her own width at a stone; negative is into it. */
export function clearance(x: number, y: number, stones: readonly Stone[] = []): number {
  const { minX, maxX, minY, maxY, corner } = RINK;
  const qx = Math.abs(x - (minX + maxX) / 2) - ((maxX - minX) / 2 - corner);
  const qy = Math.abs(y - (minY + maxY) / 2) - ((maxY - minY) / 2 - corner);
  let room = corner - Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - Math.min(Math.max(qx, qy), 0);
  for (const s of stones) room = Math.min(room, Math.hypot(x - s.x, y - s.y) - s.r - STONE_BODY);
  return room;
}

/** Metres of room each phase wants around it, in PHASES order. A landing in the boards is the worst thing it could draw. */
const WANT_ROOM = [1.2, 1.6, 2.2, 3, 3.2, 2.6, 1.6, 2.4] as const;
/** Closer than this anywhere and it is not a route. */
const LEAST_ROOM = 0.45;

function judge(points: readonly RoutePoint[], from: Start, stones: readonly Stone[]): { cost: number; room: number } {
  let cost = 0, room = Infinity, turned = 0;
  for (const p of points) {
    const here = clearance(p.x, p.y, stones), short = WANT_ROOM[p.phase] - here;
    room = Math.min(room, here);
    if (short > 0) cost += short * short * 0.6;
    turned += Math.abs(p.k) * STEP;
  }
  if (room < LEAST_ROOM) cost += 4000 * (1 + LEAST_ROOM - room);
  // Among the ones with room, the plainest: not wound about, not long, and going the way she is already curving.
  cost += turned * 0.5 + points.length * STEP * 0.03 + Math.abs(points[Math.min(8, points.length - 1)].k - from.curve) * 5;
  return { cost, room };
}

/** The way she is going: along her travel once she is moving, along her blade before that. */
function startOf(s: SkaterState): Start {
  const speed = Math.hypot(s.vel.x, s.vel.y);
  const along = speed > 0.6 ? s.vel : s.heading;
  const curve = speed > 1.2 ? clamp(s.yawRate / speed, -1 / 5, 1 / 5) : 0;
  return { x: s.pos.x, y: s.pos.y, heading: atan2(along.y, along.x), speed, curve };
}

let plans = 0;
/** The best line from here into `want`, or null when there is no room for one. */
export function planRoute(s: SkaterState, want: RouteWant, stones: readonly Stone[] = [], sense = jumpSense(s.jump)): RoutePlan | null {
  const from = startOf(s);
  let best: { points: RoutePoint[]; marks: RouteMark[]; cost: number; room: number } | null = null;
  const consider = (pieces: Piece[]) => {
    const line = lay(from, pieces), { cost, room } = judge(line.points, from, stones);
    if (!best || cost < best.cost) best = { ...line, cost, room };
  };
  // Steps and field moves may start on either lobe; a jump and a spin turn only her way.
  const ways = want.do === "steps" || want.do === "field" ? [sense, -sense] : [sense];
  for (const way of ways) for (const extra of [0, 4, 10]) for (const a of LOBES) {
    if (want.do === "steps") { consider(stepPieces(from, way, a, extra)); continue; }
    for (const b of LOBES) consider(want.do === "jump" ? jumpPieces(from, want.jumps, way, a, b, extra)
      : want.do === "spin" ? spinPieces(from, want.flying, way, a, b, extra)
      : fieldPieces(from, want.move, way, a, b, extra));
  }
  const found = best as { points: RoutePoint[]; marks: RouteMark[]; cost: number; room: number } | null;
  if (!found || found.room < LEAST_ROOM) return null;
  return {
    id: ++plans, points: found.points, marks: found.marks, room: found.room,
    code: want.do === "jump" ? codeOf(want.jumps) : want.do === "spin" ? (want.flying ? "FSp" : "Sp") : want.do === "steps" ? "StSq" : "ChSq",
    label: want.do === "jump" ? sayJumps(want.jumps) : want.do === "spin" ? (want.flying ? "Flying spin" : "Spin")
      : want.do === "steps" ? "Step sequence" : { spiral: "Spiral", "ina-bauer": "Ina Bauer", "spread-eagle": "Spread eagle", hydroblade: "Hydroblade" }[want.move],
  };
}

// ── following it ─────────────────────────────────────────────────────────────

export type CueCode = "none" | "push" | "ease" | "left" | "right" | "deeper" | "softer" | "wait" | "knee" | "up" | "in" | "open" | "hold" | "room";
export interface RouteCue { code: CueCode; say: string; /** 0..1: how much it matters this instant. */ now: number }

/** What the takeoff will have to work with, each 0..1 of what the jump asks: speed over the ice, turn off the edge, spring in the knee. */
export interface Momentum { along: number; round: number; up: number }

export interface RouteView {
  id: number;
  code: string;
  label: string;
  /** Flat, six to a point: x, y, z, speed, curve, phase. Only when the line is new, and every so often after. */
  points?: number[];
  marks: RouteMark[];
  /** Index of the point she is level with. */
  at: number;
  phase: RoutePhase;
  /** 0..1: how nearly she is on the line. */
  on: number;
  /** Metres to its left (+) or right (-). */
  off: number;
  /** m/s over (+) or under (-) what the line asks for here. */
  fast: number;
  momentum: Momentum;
  cue: RouteCue;
  ladder: { rung: number; of: number; clean: number; climb: number };
}

/** Metres off the line it lets go at, and for how long, before drawing a new one. */
const LOST = 2.2, LOST_FOR = 0.6;
/** Seconds a line stands before anything but its end can replace it. */
const SETTLE = 1.2;
/** The client keeps the points it was sent; they go again this often in case one was missed. */
const RESEND = 90;
const cm = (v: number): number => Math.round(v * 100) / 100;

export class BladeRoute {
  on = true;
  ladder: RouteLadder;
  plan: RoutePlan | null = null;
  want: RouteWant | null = null;
  at = 0;
  off = 0;
  private lost = 0;
  private age = 0;
  private cue: RouteCue = { code: "none", say: "", now: 0 };
  private momentum: Momentum = { along: 0, round: 0, up: 0 };
  private fast = 0;
  private sent = -1;
  private since = 0;
  private noRoom = 0;
  private asked: RouteWant | null = null;

  constructor(rung = 0) { this.ladder = new RouteLadder(rung); }

  /** Lay the line for this and nothing else until asked again; null goes back to the ladder. A program's own element still comes first. */
  ask(want: RouteWant | null): void {
    this.asked = want;
    this.ladder.asked = want?.do === "jump" ? want.jumps : null;
    this.ladder.clean = this.ladder.missed = 0;
    this.ladder.drop();
    this.plan = null; this.want = null; this.noRoom = 0;
  }

  reset(): void { this.plan = null; this.want = null; this.at = 0; this.lost = 0; this.sent = -1; this.noRoom = 0; this.ladder.drop(); }

  /** One tick. `element`: the career's current element (game/career.ts ELEMENTS), or null when she skates as she likes. */
  update(s: SkaterState, dt: number, element: string | null = null, stones: readonly Stone[] = []): void {
    if (!this.on) return;
    this.age += dt;
    this.noRoom = Math.max(0, this.noRoom - dt);
    const moved = this.ladder.read(s);
    if (s.fallen) { this.plan = null; this.lost = 0; this.ladder.drop(); return; }
    const want = this.wanting(element);
    if (!want) { this.plan = null; this.want = null; return; }
    // In the knee, in the air and in a spin she is doing it: the line stays as it is.
    const busy = s.jump.phase !== JUMP_PHASE.None || s.move === MOVE.Spin;
    if (this.plan) this.follow(s, dt);
    const done = this.plan !== null && this.at >= this.plan.points.length - 6;
    const changed = this.want === null || !same(this.want, want);
    if (!busy && this.noRoom <= 0 && (!this.plan || moved || done || changed && this.age > 0.3 || this.lost > LOST_FOR && this.age > SETTLE)) {
      this.want = want;
      this.plan = planRoute(s, want, stones);
      this.at = 0; this.lost = 0; this.age = 0;
      // Nowhere to go from here: try again shortly, not every tick.
      if (!this.plan) this.noRoom = 0.5; else this.follow(s, 0);
    }
    this.coach(s);
  }

  private wanting(element: string | null): RouteWant | null {
    if (element === null && this.asked) return this.asked;
    const jumps = this.ladder.jumps;
    switch (element) {
      case null: return { do: "jump", jumps };
      case "jump": return { do: "jump", jumps: jumps.slice(0, 1) };
      case "combo": return { do: "jump", jumps: jumps.length > 1 ? jumps : [jumps[0], { kind: JUMP.Toeloop, revolutions: Math.max(1, Math.min(2, jumps[0].revolutions)) }] };
      case "spin": return { do: "spin", flying: false };
      case "step": return { do: "steps" };
      case "spiral": return { do: "field", move: "spiral" };
      default: return null;
    }
  }

  private follow(s: SkaterState, dt: number): void {
    const points = this.plan!.points;
    // Only ever forward, and only a little way: a line that crosses itself must not be jumped along.
    let near = this.at, best = Infinity;
    for (let i = this.at; i < Math.min(points.length, this.at + 24); i++) {
      const d = Math.hypot(points[i].x - s.pos.x, points[i].y - s.pos.y);
      if (d < best) { best = d; near = i; }
    }
    this.at = near;
    const here = points[near], next = points[Math.min(near + 1, points.length - 1)], back = points[Math.max(near - 1, 0)];
    const tx = next.x - back.x, ty = next.y - back.y, t = Math.hypot(tx, ty) || 1;
    this.off = (tx * (s.pos.y - here.y) - ty * (s.pos.x - here.x)) / t;
    const speed = Math.hypot(s.vel.x, s.vel.y);
    this.fast = speed - here.v;
    const turnedAway = speed > 1 ? Math.abs(wrapPi(atan2(s.vel.y, s.vel.x) - atan2(ty, tx))) : 0;
    this.lost = best > LOST || turnedAway > 1 ? this.lost + dt : Math.max(0, this.lost - 2 * dt);
  }

  private coach(s: SkaterState): void {
    const plan = this.plan;
    if (!plan) { this.cue = this.noRoom > 0 ? { code: "room", say: "Turn up the ice: no room for it here", now: 0.6 } : { code: "none", say: "", now: 0 }; return; }
    const here = plan.points[this.at], phase = PHASES[here.phase], speed = Math.hypot(s.vel.x, s.vel.y);
    const first = plan.points.findIndex(p => p.phase === PH.air), take = plan.points[Math.max(0, first - 1)];
    const ask = Math.abs(take.v * take.k) || 1;
    this.momentum = {
      along: saturate(speed / Math.max(1, take.v)),
      round: saturate(Math.abs(s.yawRate) / ask),
      up: s.jump.phase === JUMP_PHASE.Load ? saturate(s.jump.peakKnee / 0.85) * saturate(1.6 - Math.abs(s.jump.t - 0.3) / 0.3) : saturate(s.knee / 0.85) * 0.5,
    };
    const say = (code: CueCode, words: string, now: number): void => { this.cue = { code, say: words, now }; };
    if (s.jump.phase === JUMP_PHASE.Air) return s.jump.vz > 0 ? say("in", "In, and hold it", 1) : say("open", "Open for the ice", 1);
    if (s.jump.phase === JUMP_PHASE.Load) return s.jump.t < 0.2 ? say("knee", "Down", 1) : say("up", "Up!", 1);
    if (phase === "land" || phase === "out") return say("hold", "Soft knee, hold the edge", 0.7);
    // How far off the line matters more than how fast, and both more than how deep the edge is.
    if (Math.abs(this.off) > 0.9) return this.off > 0 ? say("right", "The line is on your right", 0.6) : say("left", "The line is on your left", 0.6);
    if (phase === "load") return say("knee", "Knee down", 1);
    if (phase === "build" || phase === "set") {
      if (this.fast < -0.5) return say("push", `Push: ${speed.toFixed(1)} of ${take.v.toFixed(1)} m/s`, 0.5);
      if (this.fast > 1.2) return say("ease", "Fast enough: let it glide", 0.4);
      return say("wait", "On it: wait for the curve", 0.2);
    }
    const curve = speed > 1 ? s.yawRate / speed : 0;
    if (Math.abs(curve - here.k) > 0.05) return Math.abs(curve) < Math.abs(here.k) || curve * here.k < 0 ? say("deeper", here.k > 0 ? "Deeper to the left" : "Deeper to the right", 0.6) : say("softer", "Ease the edge", 0.5);
    say("wait", phase === "hold" ? "Hold it" : "Let it close", 0.3);
  }

  view(): RouteView | null {
    const plan = this.plan;
    if (!this.on || !plan) return null;
    const fresh = plan.id !== this.sent || ++this.since >= RESEND;
    if (fresh) { this.sent = plan.id; this.since = 0; }
    return {
      id: plan.id, code: plan.code, label: plan.label,
      ...(fresh ? { points: plan.points.flatMap(p => [cm(p.x), cm(p.y), cm(p.z), cm(p.v), Math.round(p.k * 1000) / 1000, p.phase]) } : {}),
      marks: plan.marks, at: this.at, phase: PHASES[plan.points[this.at].phase],
      on: saturate(1 - Math.abs(this.off) / 1.2), off: cm(this.off), fast: cm(this.fast),
      momentum: { along: cm(this.momentum.along), round: cm(this.momentum.round), up: cm(this.momentum.up) },
      cue: this.cue,
      ladder: { rung: this.ladder.rung, of: LADDER.length, clean: this.ladder.clean, climb: CLIMB },
    };
  }
}

function same(a: RouteWant, b: RouteWant): boolean {
  if (a.do !== b.do) return false;
  if (a.do === "jump" && b.do === "jump") return codeOf(a.jumps) === codeOf(b.jumps);
  if (a.do === "spin" && b.do === "spin") return a.flying === b.flying;
  if (a.do === "field" && b.do === "field") return a.move === b.move;
  return true;
}

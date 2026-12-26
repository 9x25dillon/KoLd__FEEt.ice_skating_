// game/embellish.ts — what a boost buys besides force: at the right moment, something of the character's own.
//
// game/characters.ts writes the flourishes. This decides which moment, whether it happens, how big it is and
// what it costs. Clients draw it from view(), which is plain JSON.
//
//   const e = new Embellish(character);
//   e.tick(state, { boost, reserve, combo, finished }, SIM_DT);   // after every solver tick
//   breath.spend(e.cost);                                         // 0 but on the tick one happens
//   frame.embellish = e.view();
//
// It reads the state the solver left and never writes to it. But the cost comes out of the boost's breath, and
// breath decides how the next tick is skated: so nothing here is random, the only clock is dt, and the
// arithmetic is + - * / and sqrt, whose bits are the same in every engine.
//
// EVERY NUMBER HERE IS AUTHORED (L3) and untuned: retune them from play. The comments say what each was set
// against.

import type { MoveResult, SkaterState } from "../sim/types.ts";
import { MOVE } from "../sim/types.ts";
import { JUMP_PHASE } from "../sim/jump.ts";
import { len, lerp, moveToward, saturate } from "../sim/math.ts";
import type { Character, EmbellishView, Flourish, FlourishView, Occasion } from "./pack-types.ts";

export interface EmbellishContext {
  /** 0..1, game/boost.ts. */
  boost: number;
  /** 0..1, game/breath.ts. */
  reserve: number;
  /** sim/combo.ts's label on the tick a combination grows, "" otherwise. */
  combo: string;
  /** The program has ended. */
  finished: boolean;
}

/** s for the character to come in with a boost, and to go after it. */
const COMES_IN = 0.25, LINGERS = 1.2;
/** A boost this deep dresses what they do, and for this many seconds after it was. */
const BOOSTED = 0.35, STILL_BOOSTED = 0.25;
/** The finish needs no boost, only this much breath: a program is always ended, not just stopped. */
const FINISH_BREATH = 0.15;
/** s between two, so that each reads as a gesture and not as weather. */
const GAP = 0.6;
/** s a client has to see one: long enough to survive dropped frames. */
const STAYS = 1.5;
/** Of the written power: the least one is ever given, and the most a chain adds. */
const LEAST = 0.4, CHAIN_RAISE = 0.2;
/** How many after the first earn all of that, and the seconds without one that end a chain. */
const CHAIN_FULL = 5, CHAIN_SECONDS = 9;

/** s in the air. The weakest hop is 0.37 and a full jump 0.6: under this there is no top to speak of. */
const AIR_MATTERS = 0.42;
/** rad between two in a spin: four full turns, at least 0.8 s at any speed a body spins. */
const SPIN_EVERY = 8 * Math.PI;
/** rad, m/s and s of a deep edge held a beat, and the lean at which they have come up off it. */
const EDGE_LEAN = 0.32, EDGE_SPEED = 3, EDGE_HELD = 0.7, EDGE_OVER = 0.2;
/** m/s and s of a long glide. */
const GLIDE_SPEED = 2, GLIDE_HELD = 1.4;
/** s a glide outlives a break. The boost's own first push (game/boost.ts pushes) comes a tick before the boost is deep enough to count. */
const GLIDE_KEPT = 0.1;
/** m/s to stop from and to, and the most seconds between: slower than that they only ran down. The brake takes 0.7. */
const STOP_FROM = 3, STOP_TO = 0.6, STOP_WITHIN = 3;
/** m/s lost in one tick that no blade could take off. The brake takes 0.03. */
const KNOCK = 0.5;
/** m/s under which there is no direction of travel, only the way they face. */
const STILL = 0.3;

/** Which goes first when one tick offers several. Down to the landing, they also break the gap. */
const RANK: Record<Occasion, number> = {
  finish: 0, combo: 1, landing: 2, takeoff: 3, stop: 4, spinOut: 5, spinIn: 6, air: 7, turn: 8, edge: 9, spin: 10, glide: 11,
};

export class Embellish {
  /** Breath the last tick's flourish costs: 0 on every other tick. */
  cost = 0;

  private readonly character: Character;
  private readonly shown: EmbellishView["character"];
  private showing = 0;
  private sinceBoost = Infinity;

  // The last one, and the chain it belongs to.
  private last: FlourishView | null = null;
  private since = Infinity;
  private count = 0;
  private chain = 0;
  private readonly recent: string[] = ["", "", ""];

  // The best of what this tick has offered, and how well that was done.
  private best: Occasion | null = null;
  private quality = 0;

  // The tick before, to tell what is new.
  private started = false;
  private landedTick = -1;
  private movedTick = -1;
  private phase = 0;
  private move = 0;
  private speed = 0;
  private yaw = 0;
  private combo = "";
  private ended = false;

  // What they are in the middle of.
  private rising = false;
  private fours = 0;
  private side = 0;
  private edgeFor = 0;
  private edgeGiven = false;
  private glideFor = 0;
  private glideOver = Infinity;
  private glideGiven = false;
  private slowing = Infinity;

  constructor(character: Character) {
    this.character = character;
    const { id, name, title, style, palette, motif, trail } = character;
    this.shown = { id, name, title, style, palette, motif, trail };
  }

  /** The start of a run. The ids go on counting: a client plays each once, and would take a second 1 for the first. */
  reset(): void {
    this.cost = this.showing = this.chain = this.quality = 0;
    this.sinceBoost = this.since = Infinity;
    this.last = this.best = null;
    this.recent.fill("");
    this.started = this.ended = false;
    this.landedTick = this.movedTick = -1;
    this.phase = this.move = this.speed = this.yaw = 0;
    this.combo = "";
    this.drop();
  }

  /** After every solver tick, and every tick of a replay. */
  tick(s: SkaterState, c: EmbellishContext, dt: number): void {
    this.cost = 0;
    this.since += dt;
    this.sinceBoost = c.boost > BOOSTED ? 0 : this.sinceBoost + dt;
    this.showing = moveToward(this.showing, saturate(c.boost), dt / (c.boost > this.showing ? COMES_IN : LINGERS));
    if (this.chain > 0 && (s.fallen || this.since >= CHAIN_SECONDS)) { this.chain = 0; this.recent.fill(""); }
    const on = this.notice(s, c, dt);
    if (on) this.give(on, s, c.reserve);
    this.yaw = s.yawRate;
  }

  view(): EmbellishView {
    return { character: this.shown, showing: places(this.showing, 1000), flourish: this.since <= STAYS ? this.last : null, chain: this.chain };
  }

  // ── which moment ──────────────────────────────────────────────────────────

  /** The first by RANK of what has just happened that this character has something for and can pay for, or null. */
  private notice(s: SkaterState, c: EmbellishContext, dt: number): Occasion | null {
    const speed = len(s.vel), done = s.moveDone, flying = s.jump.phase === JUMP_PHASE.Air;
    if (!this.started) this.begin(s, speed);
    const landed = s.landed.tick >= 0 && s.landed.tick !== this.landedTick, moved = done.tick >= 0 && done.tick !== this.movedTick;
    const left = flying && this.phase !== JUMP_PHASE.Air, spun = s.move === MOVE.Spin && this.move !== MOVE.Spin;
    const grown = c.combo !== "" && c.combo !== this.combo, knocked = this.speed - speed > KNOCK;
    this.landedTick = s.landed.tick; this.movedTick = done.tick;
    this.phase = s.jump.phase; this.move = s.move; this.speed = speed; this.combo = c.combo;
    this.best = null;
    if (!c.finished) this.ended = false;
    if (s.fallen) { this.drop(); return null; }

    // Now or never: a client may stop its ticks on the one that ends the program. Only a fall puts it off.
    if (c.finished && !this.ended) { this.ended = true; this.offer("finish", Math.max(this.showing, c.reserve / 0.5), c); }
    // The label comes with the landing that earned it, even one that ended in a fall.
    if (grown) this.offer("combo", held(s.landed.landingQuality), c);
    if (landed && !s.landed.fall) this.offer("landing", held(s.landed.landingQuality), c);
    if (left) { this.rising = true; this.offer("takeoff", s.jump.quality, c); }
    if (flying && this.rising && s.jump.vz <= 0) {
      this.rising = false;
      if (s.jump.airTime >= AIR_MATTERS) this.offer("air", (s.jump.height - 0.2) / 0.35, c);
    }
    // Out of less than four turns it is a change of mind, not an exit.
    if (moved && done.kind === MOVE.Spin) this.offer("spinOut", centred(done.travel) * saturate(done.revolutions / 4), c);
    if (moved && (done.kind === MOVE.Turn || done.kind === MOVE.Twizzle)) this.offer("turn", kept(speed, done), c);
    this.spinning(s, spun, c);
    this.stopping(s, speed, knocked, c, dt);
    this.edging(s, speed, c, dt);
    this.gliding(s, speed, c, dt);
    return this.best;
  }

  /** Whatever had already happened before this began is not news. */
  private begin(s: SkaterState, speed: number): void {
    this.started = true;
    this.landedTick = s.landed.tick; this.movedTick = s.moveDone.tick;
    this.phase = s.jump.phase; this.move = s.move; this.speed = speed; this.yaw = s.yawRate;
    this.fours = Math.floor(s.spin.swept / SPIN_EVERY);
  }

  private spinning(s: SkaterState, spun: boolean, c: EmbellishContext): void {
    if (s.move !== MOVE.Spin) return;
    // Nothing has travelled yet on the way in: what shows is the speed they hooked, from the 3 m/s a spin needs.
    if (spun) { this.fours = 0; this.offer("spinIn", (s.spin.entrySpeed - 2.5) / 3, c); }
    const fours = Math.floor(s.spin.swept / SPIN_EVERY);
    if (fours <= this.fours) return;
    this.fours = fours;
    // Four turns a second, 25 rad/s, is as fast as anybody needs.
    this.offer("spin", centred(s.spin.travel) * lerp(0.35, 1, saturate((s.spin.omega - 5) / 20)), c);
  }

  private stopping(s: SkaterState, speed: number, knocked: boolean, c: EmbellishContext, dt: number): void {
    // A spin's hook takes the travel in one tick, a landing some of it and the boards all of it. None of those is a stop.
    if (knocked || s.move !== MOVE.None || s.jump.phase === JUMP_PHASE.Air) { this.slowing = Infinity; return; }
    this.slowing = speed > STOP_FROM ? 0 : this.slowing + dt;
    if (speed >= STOP_TO || s.supportMode !== 2 || this.slowing > STOP_WITHIN) return;
    this.offer("stop", 1 - (this.slowing - 0.7) / 1.6, c);
    this.slowing = Infinity;
  }

  /** Once an edge, on offer for as long as it is held: a boost that comes late still finds it. */
  private edging(s: SkaterState, speed: number, c: EmbellishContext, dt: number): void {
    const lean = Math.abs(s.lean), side = s.lean < 0 ? -1 : 1, same = side === this.side;
    const carving = s.jump.phase !== JUMP_PHASE.Air && (s.move === MOVE.None || s.move === MOVE.InaBauer || s.move === MOVE.Spiral);
    this.side = side;
    if (!carving || !same || lean < EDGE_OVER) this.edgeGiven = false;
    this.edgeFor = carving && same && lean > EDGE_LEAN && speed > EDGE_SPEED ? this.edgeFor + dt : 0;
    // With a jump loading on it the edge is only the way in, and must not take the takeoff's place.
    if (this.edgeFor >= EDGE_HELD && !this.edgeGiven && s.jump.phase === JUMP_PHASE.None) this.offer("edge", (lean - EDGE_LEAN) / 0.35, c);
  }

  /** Once a glide, on offer for as long as it lasts. A spiral is one. */
  private gliding(s: SkaterState, speed: number, c: EmbellishContext, dt: number): void {
    const running = s.jump.phase !== JUMP_PHASE.Air && (s.move === MOVE.None || s.move === MOVE.Spiral)
      && s.supportMode === 1 && s.strokeTime <= 0 && speed > GLIDE_SPEED;
    this.glideOver = running ? 0 : this.glideOver + dt;
    if (running) this.glideFor += dt;
    else if (this.glideOver > GLIDE_KEPT) { this.glideFor = 0; this.glideGiven = false; }
    if (this.glideFor >= GLIDE_HELD && !this.glideGiven && s.jump.phase === JUMP_PHASE.None) this.offer("glide", (speed - GLIDE_SPEED) / 4, c);
  }

  /** Nothing they were in the middle of is still going on. */
  private drop(): void {
    this.rising = this.edgeGiven = this.glideGiven = false;
    this.fours = this.side = this.edgeFor = this.glideFor = 0;
    this.glideOver = this.slowing = Infinity;
  }

  // ── whether it happens ────────────────────────────────────────────────────

  /** `quality` is how well it was done, 0..1 and cut to that. One they cannot give now does not stand in the way of one they can. */
  private offer(on: Occasion, quality: number, c: EmbellishContext): void {
    const f = this.character.flourish[on];
    if (!f || c.reserve < f.breath) return;
    if (this.best && RANK[this.best] < RANK[on]) return;
    if (RANK[on] > RANK.landing && this.since < GAP) return;
    if (on === "finish" ? this.showing <= 0 && c.reserve <= FINISH_BREATH : this.sinceBoost > STILL_BOOSTED) return;
    this.best = on;
    this.quality = saturate(quality);
  }

  private give(on: Occasion, s: SkaterState, reserve: number): void {
    const f = this.character.flourish[on];
    if (!f) return;
    if (on === "edge") this.edgeGiven = true;
    if (on === "glide") this.glideGiven = true;
    // The same thing again is still worth doing, but it is not variety. By name, because that is what is seen.
    if (!this.recent.includes(f.name)) this.chain++;
    this.recent.shift();
    this.recent.push(f.name);

    const share = lerp(LEAST, 1, this.quality) * (1 + CHAIN_RAISE * saturate((this.chain - 1) / CHAIN_FULL));
    const power = Math.min(1, f.power * share);
    // They pay for what is seen: one written near its biggest has little left to raise. Never more than there is.
    this.cost = Math.min(reserve, f.breath * (f.power > 0 ? power / f.power : share));
    this.since = 0;

    const speed = len(s.vel), still = speed < STILL, spin = on === "spinIn" || on === "spin" || on === "spinOut";
    // The solver has already stopped the turning on the tick it reports a landing or a turn, so the tick before counts too.
    const yaw = Math.abs(this.yaw) > Math.abs(s.yawRate) ? this.yaw : s.yawRate;
    this.last = {
      id: ++this.count, on, name: f.name, power: places(power, 1000), breath: places(this.cost, 10000),
      x: places(s.pos.x, 100), y: places(s.pos.y, 100), z: s.jump.phase === JUMP_PHASE.Air ? places(s.jump.z, 100) : 0,
      dx: places(still ? s.heading.x : s.vel.x / speed, 1000), dy: places(still ? s.heading.y : s.vel.y / speed, 1000),
      turn: places(spin ? s.spin.dir * s.spin.omega : yaw, 100),
    };
  }
}

/** To the nearest 1 / per: what a client can tell apart, and no more digits than that. */
const places = (v: number, per: number): number => Math.round(v * per) / per;

/** 0 a landing barely stood up, 1 as good as they come: 0.18 is a fall (sim/jump.ts), 0.8 a landing with flow (game/choreo.ts). */
const held = (landingQuality: number): number => saturate((landingQuality - 0.2) / 0.65);

/** 1 a spin that stayed where it started, 0 one that wandered: 0.2 m is a slow entry's own drift, and past 0.5 the data stops calling it centred. */
const centred = (travel: number): number => 1 - saturate((travel - 0.2) / 0.5);

/** 0..1 by the share of its speed a turn kept. Per half turn: or a long twizzle could never be as good as a single three-turn. */
function kept(speed: number, r: MoveResult): number {
  const entry = speed + r.speedLost, each = r.speedLost / Math.max(1, 2 * r.revolutions);
  return entry > 0 ? saturate((1 - each / entry - 0.75) / 0.18) : 0;
}

/** From the first glide of a program to its last pose. */
const RUNNING_ORDER: readonly Occasion[] = ["glide", "edge", "turn", "takeoff", "air", "landing", "combo", "spinIn", "spin", "spinOut", "stop", "finish"];

/** What a character does and when, in the order a program would show it: for a character screen to list. */
export function flourishScript(character: Character): readonly { on: Occasion; flourish: Flourish }[] {
  const script: { on: Occasion; flourish: Flourish }[] = [];
  for (const on of RUNNING_ORDER) {
    const flourish = character.flourish[on];
    if (flourish) script.push({ on, flourish });
  }
  return script;
}

export const OCCASION_LABEL: Record<Occasion, string> = {
  takeoff: "At the takeoff",
  air: "At the top of a jump",
  landing: "On the landing",
  spinIn: "Going into a spin",
  spin: "Every fourth turn of a spin",
  spinOut: "Coming out of a spin",
  turn: "Out of a turn",
  edge: "On a deep edge",
  glide: "In a long glide",
  stop: "Coming to a stop",
  combo: "On a combination",
  finish: "At the finish",
};

// game/trickbook.ts — the trick book: every element, and how this player is getting on with each.
//
// The table is game/trickbook-data.ts. This looks up what was just skated and keeps the score of it.
// game/pack.ts makes one TrickLedger a run, calls tick() after each solver tick, puts view() on the
// frame and saves serialize(). It reads the state and never writes it.
//
// The solver knows six jumps, three spin positions, seven turns, a twizzle, an Ina Bauer and a spiral. It
// does not know where a back or an arm is. SCORED is the part of the book it can tell apart; the rest is
// there to be read, so it is never counted, never asked for, and never stands in the way of what follows it.
//
// AUTHORED (L3): the numbers in the block below, and the coach's lines. Not authored: the rotation and
// edge calls (sim/jump.ts), what joins two jumps on one edge (sim/combo.ts), the base values (data/*.csv).

import { ComboTracker, MAX_COMBO_JUMPS } from "../sim/combo.ts";
import { EDGE_CALL, JUMP, JUMP_CODE, JUMP_NONE, ROTATION_CALL } from "../sim/jump.ts";
import { clamp, saturate } from "../sim/math.ts";
import type { JumpResult, SkaterState } from "../sim/types.ts";
import { DIR, FOOT, MOVE, SPIN_POSITION, SPIN_VARIATION, codeDir } from "../sim/types.ts";
import type { LedgerView, TrickEntry, TrickRecord } from "./pack-types.ts";
import { TRICKBOOK } from "./trickbook-data.ts";

export { TRICKBOOK };
export const TRICK_BY_ID: ReadonlyMap<string, TrickEntry> =
  new Map(TRICKBOOK.map((t): [string, TrickEntry] => [t.id, t]));

// ── the authored numbers ─────────────────────────────────────────────────────

/** Seconds the last element stays up. */
const SHOW = 2;
/** A fall this soon after an element, in seconds, belongs to it: the landing that gave way was never clean. */
const GRACE = 0.7;
/** Most seconds from a landing to the next takeoff that still read as one direct step: into an Axel, or off an Euler. */
const DIRECT_STEP = 1.4;
/** Most seconds from a hop coming down to a spin starting that make it a flying spin. */
const FLY = 0.6;
/** A jump's quality is this much landing; the rest is takeoff. */
const LANDING_SHARE = 0.7;
/** What a fault leaves of a jump's quality: under-rotated, downgraded, two feet down. */
const UNDER = 0.7, DOWNGRADED = 0.4, TWO_FEET = 0.6;

/** Turns a spin needs before a panel calls it one, and needs on each foot for the change to count. */
const SPIN_LEAST = 3;
/** Turns that earn all of a spin's length. game/elementstats.ts calls this a long spin. */
const SPIN_LONG = 8;
/** Metres of drift: under the first is centred, past the second is travelling. The same two as game/elementstats.ts. */
const CENTRED = 0.25, TRAVELLING = 1;

/** Share of its speed a turn has to keep to be clean, and the share that is as good as it gets. */
const KEPT_LEAST = 0.55, KEPT_BEST = 0.92;
/** Seconds a held glide needs to count, and to earn full marks. */
const BAUER_LEAST = 1.8, SPIRAL_LEAST = 2, HOLD_BEST = 4;

/** A step sequence here: this many clean turns, of this many kinds, with no more than this many seconds between two. */
const STEP_TURNS = 5, STEP_KINDS = 3, STEP_GAP = 4;
/** A choreographic sequence here: two different held moves, no more than this many seconds apart. */
const CHOREO_GAP = 5;

// ── the coach ────────────────────────────────────────────────────────────────

type Mood = "first" | "jump" | "spin" | "turn" | "hold" | "wrongEdge" | "unclearEdge"
  | "fall" | "stepOut" | "twoFoot" | "under" | "downgraded" | "unheld" | "travelled" | "scraped" | "half" | "brief";

/** Only what the ledger measured is said here: a coach who praises the arms when nobody looked at them is not believed twice. */
const LINES: Record<Mood, readonly string[]> = {
  first: [
    "That is the first clean one. Remember how it felt.",
    "There it is. Do it again before you think about it.",
    "First one in the book. The next ten make it yours.",
    "You have it. Once more, same speed.",
    "Clean, and it was not a moment ago. Again.",
  ],
  jump: [
    "Clean. Same again.",
    "Good. That one scores.",
    "Yes. Now bring more speed into it.",
    "Good landing. Ride it to the end of the curve.",
    "That is the timing. Keep it.",
  ],
  spin: [
    "That counts. Be in the position a turn sooner.",
    "Good spin. Eight turns is what you are after.",
    "Held. Leave it while it is still fast.",
    "Yes. Same spot on the ice, every time.",
  ],
  turn: [
    "Clean turn. Now on the other foot.",
    "Good. Let the knee do that every time.",
    "Yes. Quieter still, and it will look like nothing.",
    "Clean. Go into the next one deeper.",
  ],
  hold: [
    "Held. Longer next time, and further.",
    "Good. Stay in it until you have to leave.",
    "Yes. That fills the ice.",
    "Good line. Come out of it as slowly as you went in.",
  ],
  wrongEdge: [
    "Landed, off the wrong edge. Hold it until the pick is in.",
    "It counts, but the edge rolled over and they will call it.",
    "Good jump, wrong edge. Slow the last second of the entry down.",
  ],
  unclearEdge: [
    "Landed. Make the edge plainer going in.",
    "It counts. The edge went flat at the pick; lean on it.",
    "Clean landing, unclear edge. Show them which one it is.",
  ],
  fall: [
    "Up. Shake it off and come round again.",
    "That happens. Same entry, less hurry.",
    "Down. Take a breath, take the entry again.",
    "Everyone who has this one fell on it first.",
  ],
  stepOut: [
    "You had it in the air. Bend the landing knee and wait.",
    "Stepped out. Send the free leg back and sit into the edge.",
    "Too quick to leave. Count two on that landing.",
  ],
  twoFoot: [
    "Two feet down. Trust the landing one.",
    "The free foot touched. Keep it behind you.",
    "Nearly. On one foot, that counts.",
  ],
  under: [
    "Short of the turn. Go up first, then pull in.",
    "It ran out of air. More knee before you leave the ice.",
    "Under-rotated. Stay in one beat longer.",
  ],
  downgraded: [
    "That was the smaller jump. Do it on purpose, then come back.",
    "Half a turn short. Build the height before the turns.",
    "Not round. You opened before you were over the landing.",
  ],
  unheld: [
    "Two full turns in one position, or it is not called.",
    "It never settled. Hook the edge, then wait for it.",
    "Not enough turns to call. Come in faster.",
  ],
  travelled: [
    "It wandered. Find the centre before you pull in.",
    "You drew circles with it. One spot.",
    "Turning well, going somewhere. Hold the entry edge longer.",
  ],
  scraped: [
    "It stopped you. Rise into the turn, sink out of it.",
    "You scraped it. Let the edge come round to you.",
    "Round, but it cost you the speed. Stay over the middle of the blade.",
  ],
  half: [
    "One full turn at least, or it is only a three.",
    "Keep it going. A twizzle does not stop halfway.",
  ],
  brief: [
    "Too short to count. Get there sooner and stay.",
    "Hold it until I stop counting.",
    "You left before anyone saw it.",
  ],
};

// ── what the ledger can see ──────────────────────────────────────────────────

/** In TURN_KIND order, with the twizzle after them. */
const TURN_IDS = ["three-turn", "mohawk", "bracket", "loop-turn", "rocker", "counter", "choctaw", "twizzle"] as const;
const TWIZZLE = 7;
/** In SPIN_POSITION order: how a spin's code spells its position. */
const SPIN_LETTER = ["U", "S", "C"] as const;
const SPIN_CODE = /^F?C?(U|S|C|Co)Sp$/;
/** Not a jump, a combination or a spin code, and told apart all the same. */
const WATCHED: ReadonlySet<string> = new Set<string>([
  ...TURN_IDS, "StSq", "ChSq", "waltz-jump", "ina-bauer", "spiral", "back-spiral",
  "back-spin", "attitude", "i-position", "spin-change-foot", "flying-camel-entry", "flying-sit-entry",
]);
/** The ids the ledger can ever award. A client greys out the rest of the book, or marks it "to read". */
export const SCORED: ReadonlySet<string> = new Set(TRICKBOOK
  .filter(t => t.family === "jump" || t.family === "combination" || SPIN_CODE.test(t.id) || WATCHED.has(t.id))
  .map(t => t.id));

/** What has to be clean before `t` is ready. An entry the ledger cannot see is looked through to what it needs itself. */
function needsOf(t: TrickEntry, out: string[] = []): string[] {
  for (const id of t.after) {
    if (SCORED.has(id)) { if (!out.includes(id)) out.push(id); continue; }
    const under = TRICK_BY_ID.get(id);
    if (under) needsOf(under, out);
  }
  return out;
}
const NEEDS: ReadonlyMap<string, readonly string[]> =
  new Map(TRICKBOOK.map((t): [string, readonly string[]] => [t.id, needsOf(t)]));
/** The way up: what a national programme holds and the ledger can score, lowest rung first, then the smaller base value. */
const PATH: readonly TrickEntry[] = TRICKBOOK.filter(t => t.national && SCORED.has(t.id))
  .sort((a, b) => a.rung - b.rung || (a.base ?? 99) - (b.base ?? 99));

/** The entry for a landed jump, or null for a hop or a takeoff no jump leaves from. */
export function trickForJump(r: JumpResult): TrickEntry | null {
  if (r.kind === JUMP_NONE || r.revolutions < 1) return null;
  return TRICK_BY_ID.get(`${r.revolutions}${JUMP_CODE[r.kind]}`) ?? null;
}

// ── judging one landing ──────────────────────────────────────────────────────

const stood = (r: JumpResult): boolean => !r.fall && !r.stepOut && !r.twoFoot;
const cleanJump = (r: JumpResult): boolean => stood(r) && r.rotationCall <= ROTATION_CALL.Quarter;
function jumpQuality(r: JumpResult): number {
  if (r.fall) return 0;
  const kept = (r.rotationCall === ROTATION_CALL.Downgraded ? DOWNGRADED : r.rotationCall === ROTATION_CALL.UnderRotated ? UNDER : 1)
    * (r.twoFoot ? TWO_FEET : 1);
  return saturate(LANDING_SHARE * r.landingQuality + (1 - LANDING_SHARE) * r.takeoffQuality) * kept;
}
/** What the coach would talk about first. */
const jumpMood = (r: JumpResult): Mood =>
  r.fall ? "fall" : r.rotationCall === ROTATION_CALL.Downgraded ? "downgraded" : r.rotationCall === ROTATION_CALL.UnderRotated ? "under"
  : r.stepOut ? "stepOut" : r.twoFoot ? "twoFoot"
  : r.edgeCall === EDGE_CALL.Wrong ? "wrongEdge" : r.edgeCall === EDGE_CALL.Unclear ? "unclearEdge" : "jump";

/** A single loop with a Salchow straight after it is the Euler between two jumps. */
const isEuler = (jumps: readonly JumpResult[], i: number): boolean =>
  i > 0 && jumps[i].kind === JUMP.Loop && jumps[i].revolutions === 1 && jumps[i + 1]?.kind === JUMP.Salchow;
const chainId = (jumps: readonly JumpResult[], from: number): string =>
  jumps.slice(from).map((r, i) => isEuler(jumps, from + i) ? "1Eu" : `${r.revolutions}${JUMP_CODE[r.kind]}`).join("+");

// ── words ────────────────────────────────────────────────────────────────────

/** "Triple Lutz, triple toe loop" inside a sentence: "triple Lutz-triple toe loop". */
function inline(id: string): string {
  const name = (TRICK_BY_ID.get(id)?.name ?? id).replaceAll(", ", "-");
  return /^(Ina|Euler|Biellmann|Charlotte|Russian|I |Y|T-)/.test(name) ? name : name.charAt(0).toLowerCase() + name.slice(1);
}
/** "a, b and c", three at most: it goes on one line of a small panel. */
function together(ids: readonly string[]): string {
  const names = ids.slice(0, 3).map(inline);
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const count = (v: unknown): number => typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
const cents = (v: number): number => Math.round(saturate(v) * 100) / 100;

// ── the ledger ───────────────────────────────────────────────────────────────

/** An entry as it was before the last element, in case a fall takes that back. */
interface Before { id: string; tried: number; clean: number; best: number }

export class TrickLedger {
  private readonly records = new Map<string, TrickRecord>();
  private readonly combo = new ComboTracker();
  /** Jumps joined so far, oldest first. The solver makes a new result for each landing, so these can be kept. */
  private readonly chain: JumpResult[] = [];

  private last: LedgerView["last"] = null;
  private showing = 0;
  private readonly before: Before[] = [];
  private grace = 0;
  /** Lines said of each kind, so none comes twice running; and where to start, so a new day does not open with yesterday's. */
  private readonly said = new Map<Mood, number>();
  private offset = 0;
  /** The view, until something in it changes. */
  private drawn: LedgerView | null = null;

  private now = -1;
  private landing = -1;
  private moved = -1;
  private wasMove: number = MOVE.None;
  private down = false;

  private sinceLanding = 0;
  private pushed = false;
  /** Seconds left in which a spin would be the end of the hop that just came down. */
  private hop = 0;

  private flew = false;
  private entryPosition: number = SPIN_POSITION.Upright;
  private spinFoot = 0;
  /** Revolutions turned when the spin changed feet, 0 while it has not. */
  private changedAt = 0;

  private turns = 0;
  private kinds = 0;
  private variety = 0;
  private turnSum = 0;
  private sinceTurn = 0;
  private heldMove: number = MOVE.None;
  private heldQuality = 0;
  private sinceHeld = 0;

  /** Never throws: a save that is not one of ours is an empty book, and an id the book no longer has is dropped. */
  static restore(data: unknown): TrickLedger {
    const ledger = new TrickLedger();
    if (!isObject(data) || data.v !== 1 || !isObject(data.tricks)) return ledger;
    for (const [id, raw] of Object.entries(data.tricks)) {
      if (!TRICK_BY_ID.has(id) || !isObject(raw)) continue;
      const tried = count(raw.tried);
      if (tried === 0) continue;
      const best = typeof raw.best === "number" && Number.isFinite(raw.best) ? clamp(raw.best, 0, 1) : 0;
      ledger.records.set(id, { tried, clean: Math.min(count(raw.clean), tried), best });
      ledger.offset += tried;
    }
    return ledger;
  }

  /** In the book's order, so two saves of the same record are the same file. */
  serialize(): { v: 1; tricks: Record<string, TrickRecord> } {
    const tricks: Record<string, TrickRecord> = {};
    for (const t of TRICKBOOK) {
      const r = this.records.get(t.id);
      if (r) tricks[t.id] = { ...r };
    }
    return { v: 1, tricks };
  }

  record(id: string): TrickRecord | null {
    const r = this.records.get(id);
    return r ? { ...r } : null;
  }

  view(): LedgerView {
    if (this.drawn === null) {
      let known = 0;
      for (const [id, r] of this.records) if (r.clean > 0 && SCORED.has(id)) known++;
      this.drawn = { last: this.last, known, of: SCORED.size, next: this.next() };
    }
    return this.drawn;
  }

  /** After each solver tick. */
  tick(s: SkaterState, dt: number): void {
    if (this.now < 0 || s.tick < this.now) this.begin(s);
    this.now = s.tick;

    if (this.showing > 0) {
      this.showing -= dt;
      if (this.showing <= 0) { this.last = null; this.drawn = null; }
    }
    if (this.grace > 0) this.grace -= dt;
    if (this.hop > 0) this.hop -= dt;
    this.sinceLanding += dt; this.sinceTurn += dt; this.sinceHeld += dt;
    if (s.strokeTime > 0) this.pushed = true;

    const fell = s.fallen && !this.down;
    this.down = s.fallen;

    const grew = this.combo.sample(s) !== "";
    const landed = s.landed.tick >= 0 && s.landed.tick !== this.landing;
    if (landed) { this.landing = s.landed.tick; this.land(s, grew); }

    if (s.move === MOVE.Spin) this.watchSpin(s);
    const done = s.moveDone.tick >= 0 && s.moveDone.tick !== this.moved;
    if (done) { this.moved = s.moveDone.tick; this.finish(s); }
    this.wasMove = s.move;

    if (fell && !landed && !done) this.tumble(s);
    if (fell) this.drop();
  }

  // ── starting and stopping ──────────────────────────────────────────────────

  /** The first tick, or the clock went back: a new run with the same book. What was half done is dropped, the record stays. */
  private begin(s: SkaterState): void {
    this.combo.reset();
    this.drop();
    this.before.length = 0;
    this.grace = 0; this.hop = 0; this.showing = 0; this.sinceLanding = 0; this.pushed = false;
    this.last = null; this.drawn = null;
    // Something finished before this ledger was watching is not something it saw.
    this.landing = s.landed.tick < s.tick ? s.landed.tick : -1;
    this.moved = s.moveDone.tick < s.tick ? s.moveDone.tick : -1;
    this.wasMove = MOVE.None;
    this.down = s.fallen;
  }

  /** Nothing carries on through a fall. */
  private drop(): void {
    this.chain.length = 0;
    this.turns = 0; this.kinds = 0; this.variety = 0; this.turnSum = 0;
    this.heldMove = MOVE.None;
  }

  // ── jumps ──────────────────────────────────────────────────────────────────

  private land(s: SkaterState, grew: boolean): void {
    const r = s.landed, stepped = !this.pushed && this.sinceLanding - r.airTime <= DIRECT_STEP;
    this.sinceLanding = 0; this.pushed = false;
    this.open();

    if (r.kind === JUMP_NONE) {
      this.chain.length = 0;
      if (r.fall) return;
      this.hop = FLY;
      // The solver has no name for half a turn off the Axel's edge; a skater does.
      if (s.jump.kind === JUMP.Axel && r.turned >= 0.25) this.credit("waltz-jump", stood(r), jumpQuality(r), jumpMood(r));
      return;
    }

    // Joined on the landing edge (sim/combo.ts), by one direct step into an Axel, or over an Euler to a Salchow.
    const prev = this.chain[this.chain.length - 1];
    const overEuler = this.chain.length > 1 && r.kind === JUMP.Salchow && prev.kind === JUMP.Loop && prev.revolutions === 1 && !prev.fall;
    const joins = prev !== undefined && this.chain.length < MAX_COMBO_JUMPS
      && (grew || stepped && (overEuler || r.kind === JUMP.Axel && stood(prev)));
    if (!joins) this.chain.length = 0;
    this.chain.push(r);

    // A single loop that comes down on the other foot is an Euler half done: it is called when the Salchow lands.
    const other = (r.direction ?? 1) < 0 ? FOOT.Right : FOOT.Left;
    if (joins && !r.fall && r.kind === JUMP.Loop && r.revolutions === 1 && s.supportFoot === other) return;

    const jump = trickForJump(r);
    if (jump) this.credit(jump.id, cleanJump(r), jumpQuality(r), jumpMood(r));
    if (joins && overEuler) this.credit("1Eu", true, jumpQuality(prev), null);
    // The whole of it if the book has that, else the last two of three.
    for (let from = 0; from <= this.chain.length - 2; from++) {
      const id = chainId(this.chain, from);
      if (!TRICK_BY_ID.has(id)) continue;
      let clean = true, quality = 1, mood = jumpMood(r);
      for (let i = this.chain.length - 1; i >= from; i--) {
        const one = this.chain[i];
        if (isEuler(this.chain, i)) continue;
        // A combination is as good as its worst jump, and the coach talks about the one that went wrong.
        quality = Math.min(quality, jumpQuality(one));
        if (clean && !cleanJump(one)) { clean = false; mood = jumpMood(one); }
      }
      this.credit(id, clean, quality, mood);
      break;
    }
  }

  // ── everything on the ice ──────────────────────────────────────────────────

  /** Notes what a spin's result will not say: whether it was flown into, from which position, and where it changed feet. */
  private watchSpin(s: SkaterState): void {
    if (this.wasMove !== MOVE.Spin) {
      this.flew = this.hop > 0;
      this.entryPosition = s.spin.position;
      this.spinFoot = s.spin.foot;
      this.changedAt = 0;
      this.hop = 0;
      if (this.flew) this.withdraw("waltz-jump");
    } else if (this.changedAt === 0 && s.spin.foot !== this.spinFoot) {
      this.changedAt = s.spin.swept / (2 * Math.PI);
    }
  }

  private spinId(held: number, position: number, changed: boolean): string {
    // Two positions held for two turns each make it a combination spin.
    const shape = (held & (held - 1)) !== 0 ? "Co"
      : SPIN_LETTER[held === 1 << SPIN_POSITION.Sit ? 1 : held === 1 << SPIN_POSITION.Camel ? 2 : held === 1 ? 0 : position];
    return `${this.flew ? "F" : ""}${changed ? "C" : ""}${shape}Sp`;
  }

  private finish(s: SkaterState): void {
    const r = s.moveDone;
    this.open();
    switch (r.kind) {
      case MOVE.Turn: this.turned(s, r.detail, 1); return;
      case MOVE.Twizzle: this.turned(s, TWIZZLE, r.revolutions); return;
      case MOVE.Spin: this.spun(s); return;
      case MOVE.InaBauer: this.glided(s, "ina-bauer", BAUER_LEAST); return;
      case MOVE.Spiral: this.glided(s, codeDir(r.fromCode) === DIR.Backward ? "back-spiral" : "spiral", SPIRAL_LEAST); return;
    }
  }

  private spun(s: SkaterState): void {
    const r = s.moveDone, held = r.positions & 7;
    this.breakSteps();
    const changed = this.changedAt >= SPIN_LEAST && r.revolutions - this.changedAt >= SPIN_LEAST;
    const enough = held !== 0 && r.revolutions >= SPIN_LEAST, clean = enough && r.travel < TRAVELLING && !s.fallen;
    const length = saturate((r.revolutions - SPIN_LEAST) / (SPIN_LONG - SPIN_LEAST));
    const centred = 1 - saturate((r.travel - CENTRED) / (TRAVELLING - CENTRED));
    const quality = s.fallen ? 0 : enough ? 0.2 + 0.4 * length + 0.4 * centred : 0.1;
    const id = this.spinId(held, r.detail, changed);
    if (clean) {
      const variations = r.variations ?? 0;
      if (variations & (1 << SPIN_VARIATION.Attitude)) this.credit("attitude", true, quality, null);
      if (variations & (1 << SPIN_VARIATION.Split)) this.credit("i-position", true, quality, null);
      if (changed) this.credit("spin-change-foot", true, quality, null);
      if (this.flew && this.entryPosition === SPIN_POSITION.Camel) this.credit("flying-camel-entry", true, quality, null);
      if (this.flew && this.entryPosition === SPIN_POSITION.Sit) this.credit("flying-sit-entry", true, quality, null);
      // Upright on the foot that lands the jumps, which is why it is learned.
      if (held === 1 && this.changedAt === 0 && s.spin.foot === (s.spin.dir > 0 ? FOOT.Right : FOOT.Left)) this.credit("back-spin", true, quality, null);
    }
    this.credit(id, clean, quality, s.fallen ? "fall" : !enough ? "unheld" : clean ? "spin" : "travelled");
  }

  private turned(s: SkaterState, kind: number, revolutions: number): void {
    const r = s.moveDone;
    const kept = 1 - r.speedLost / Math.max(s.turn.entrySpeed, 0.5);
    // A twizzle stopped inside its first full turn is a three-turn with ideas.
    const round = kind !== TWIZZLE || revolutions >= 0.95;
    const clean = round && kept >= KEPT_LEAST && !s.fallen;
    const flow = saturate((kept - KEPT_LEAST) / (KEPT_BEST - KEPT_LEAST));
    const quality = s.fallen ? 0 : !round ? 0.1 : kind === TWIZZLE ? 0.2 + 0.5 * flow + 0.3 * saturate((revolutions - 1) / 3) : 0.3 + 0.7 * flow;
    this.credit(TURN_IDS[kind], clean, quality, s.fallen ? "fall" : !round ? "half" : clean ? "turn" : "scraped");
    if (!clean) return;

    if (this.sinceTurn > STEP_GAP) this.breakSteps();
    this.sinceTurn = 0;
    this.turns++; this.turnSum += quality;
    if ((this.kinds & (1 << kind)) === 0) { this.kinds |= 1 << kind; this.variety++; }
    if (this.turns < STEP_TURNS || this.variety < STEP_KINDS) return;
    // Most of the mark is how the turns went; the rest is how many kinds there were.
    const mean = this.turnSum / this.turns;
    this.credit("StSq", true, 0.7 * mean + 0.3 * saturate((this.variety - 1) / (STEP_TURNS - 1)), "turn");
    this.breakSteps();
  }

  private glided(s: SkaterState, id: string, least: number): void {
    const r = s.moveDone;
    const clean = r.seconds >= least && !s.fallen;
    // The free leg counts too, in the runs where the solver has it: at the hip is where a spiral begins.
    const high = r.peakRaise === undefined ? 1 : saturate(0.4 + 1.2 * r.peakRaise);
    const quality = s.fallen ? 0 : clean ? (0.4 + 0.6 * saturate((r.seconds - least) / (HOLD_BEST - least))) * high : 0.3 * saturate(r.seconds / least);
    this.credit(id, clean, quality, s.fallen ? "fall" : clean ? "hold" : "brief");
    if (!clean) return;

    if (this.heldMove !== MOVE.None && this.heldMove !== r.kind && this.sinceHeld - r.seconds <= CHOREO_GAP) {
      this.credit("ChSq", true, (this.heldQuality + quality) / 2, "hold");
      this.heldMove = MOVE.None;
      return;
    }
    this.heldMove = r.kind; this.heldQuality = quality; this.sinceHeld = 0;
  }

  private breakSteps(): void { this.turns = 0; this.kinds = 0; this.variety = 0; this.turnSum = 0; }

  // ── the book itself ────────────────────────────────────────────────────────

  /** A new element: what the last one did to the record is settled. */
  private open(): void { this.before.length = 0; this.grace = GRACE; }

  /** One attempt. With no mood it is counted and not shown: part of an element, not the element. */
  private credit(id: string, clean: boolean, quality: number, mood: Mood | null): void {
    const t = TRICK_BY_ID.get(id);
    if (!t) return;
    let r = this.records.get(id);
    if (!r) { r = { tried: 0, clean: 0, best: 0 }; this.records.set(id, r); }
    this.before.push({ id, tried: r.tried, clean: r.clean, best: r.best });
    const first = clean && r.clean === 0, q = cents(quality);
    r.tried++;
    if (clean) r.clean++;
    r.best = Math.max(r.best, q);
    this.drawn = null;
    if (mood === null) return;
    // The first clean one is the news, unless there is an edge to put right with it.
    const said = first && mood !== "wrongEdge" && mood !== "unclearEdge" ? "first" : mood;
    this.last = { id, name: t.name, code: t.code, clean, quality: q, first, say: this.line(said) };
    this.showing = SHOW;
  }

  private line(mood: Mood): string {
    const lines = LINES[mood], n = this.said.get(mood) ?? 0;
    this.said.set(mood, n + 1);
    return lines[(this.offset + n) % lines.length];
  }

  /** Down, and nothing finished on this tick to say why. */
  private tumble(s: SkaterState): void {
    // A turn or a spin that ends on the ice never reaches moveDone. A held glide does, one tick from now.
    const id = s.move === MOVE.Turn ? TURN_IDS[s.turn.kind] : s.move === MOVE.Twizzle ? "twizzle"
      : s.move === MOVE.Spin ? this.spinId(s.spin.positionsHeld & 7, s.spin.position, false) : "";
    if (id !== "") {
      this.open();
      this.credit(id, false, 0, "fall");
    } else if (this.grace > 0 && s.move === MOVE.None) {
      for (const b of this.before) {
        const r = this.records.get(b.id);
        if (r) { r.clean = b.clean; r.best = b.best; }
      }
      if (this.last) {
        this.last = { ...this.last, clean: false, quality: 0, first: false, say: this.line("fall") };
        this.showing = SHOW;
      }
      this.drawn = null;
    }
    this.grace = 0;
  }

  /** It turned out to be the way into something else, and was never tried. */
  private withdraw(id: string): void {
    const at = this.before.findIndex(b => b.id === id);
    if (at < 0) return;
    const b = this.before[at], r = this.records.get(id);
    if (b.tried === 0) this.records.delete(id);
    else if (r) { r.tried = b.tried; r.clean = b.clean; r.best = b.best; }
    this.before.splice(at, 1);
    if (this.last?.id === id) { this.last = null; this.showing = 0; }
    this.drawn = null;
  }

  // ── what to try next ───────────────────────────────────────────────────────

  private isClean(id: string): boolean { return (this.records.get(id)?.clean ?? 0) > 0; }

  private next(): LedgerView["next"] {
    const wanting = PATH.filter(t => !this.isClean(t.id));
    const ready = wanting.find(t => this.missing(t.id) === "");
    const t = ready ?? wanting.find(w => !this.records.has(w.id)) ?? wanting[0];
    if (!t) return null;
    return { id: t.id, name: t.name, code: t.code, why: this.why(t) };
  }

  /** The first thing `id` needs that is not clean yet, or "". */
  private missing(id: string): string { return NEEDS.get(id)?.find(n => !this.isClean(n)) ?? ""; }

  private why(t: TrickEntry): string {
    let short = this.missing(t.id);
    if (short !== "") {
      // Down to the one they could go and do now.
      for (let under = this.missing(short); under !== ""; under = this.missing(short)) short = under;
      return `Get the ${inline(short)} clean first. This is built on it.`;
    }
    const needs = NEEDS.get(t.id) ?? [];
    if (needs.length > 0) return `Your ${together(needs)} ${needs.length > 1 ? "are" : "is"} clean, and that is what it is made of.`;
    return t.after.length > 0 ? `It asks for the ${together(t.after)}, and nothing harder.` : "Nothing has to come before it.";
  }
}

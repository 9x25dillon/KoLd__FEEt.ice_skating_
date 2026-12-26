// game/pack.ts — everything the fx pack adds to a run, behind one object.
//
// The bridge (and the browser, and Unreal's) makes one Pack a run, calls tick() after each solver tick and
// puts view() on the frame as `pack`. It reads the state and never writes it. The one thing it asks for is
// breath: a flourish costs a little, and the caller spends `breathOwed` from the boost's reserve.
//
//   const pack = new Pack({ who, style });
//   pack.tick(state, params, { ... }, SIM_DT);
//   frame.pack = pack.view();
//
// Who has the body, in order: a jump being set up or flown, then a line or a gesture, then the pump of the
// arms. One at a time, because two half-poses added together are not a pose.

import type { Params } from "../sim/params.ts";
import type { SkaterState } from "../sim/types.ts";
import { JUMP_PHASE } from "../sim/jump.ts";
import { clamp, saturate } from "../sim/math.ts";
import type { BoostView } from "./boost.ts";
import { Carriage, tidy } from "./carriage.ts";
import { characterFor } from "./characters.ts";
import type { BeatGrid, StyleId } from "./choreo.ts";
import { Embellish } from "./embellish.ts";
import { JumpShape } from "./jumpshape.ts";
import type { Character, PackView } from "./pack-types.ts";
import { PHASES, BladeRoute } from "./route.ts";
import { TrickLedger } from "./trickbook.ts";
import type { Stone } from "./venues.ts";

export interface PackOptions {
  style: StyleId;
  /** A rival's name, an origin's id, or nothing. */
  rival?: string | null;
  origin?: string | null;
  /** Rung of the route's ladder to start on. */
  rung?: number;
  /** The player's trick record, as TrickLedger.serialize() gave it. */
  ledger?: unknown;
}
export interface PackContext {
  boost: BoostView;
  /** The career's current element, or null (game/route.ts). */
  element: string | null;
  stones: readonly Stone[];
  time: number;
  beat: BeatGrid | null;
  /** 0..1 (game/armfocus.ts). */
  expression: number;
  /** sim/combo.ts's label on the tick a combination grows. */
  combo: string;
  finished: boolean;
  /** 0..1: how far something else has the arms (a dance, a partner). */
  taken: number;
}

export class Pack {
  readonly route: BladeRoute;
  readonly carriage = new Carriage();
  readonly shape = new JumpShape();
  readonly embellish: Embellish;
  readonly ledger: TrickLedger;
  readonly character: Character;
  /** Breath the last tick's flourishes cost: the caller takes it from the boost's reserve. */
  breathOwed = 0;
  private boosted = 0;
  private cut: PackView["cut"] = { foot: 0, depth: 0, press: 0, used: 0 };

  constructor(o: PackOptions) {
    this.character = characterFor({ rival: o.rival ?? null, origin: o.origin ?? null, style: o.style });
    this.route = new BladeRoute(o.rung ?? 0);
    this.embellish = new Embellish(this.character);
    this.ledger = TrickLedger.restore(o.ledger);
    this.carriage.learn(this.character.lines);
  }

  reset(): void { this.route.reset(); this.carriage.reset(); this.shape.reset(); this.embellish.reset(); this.breathOwed = 0; this.boosted = 0; }

  tick(s: SkaterState, p: Params, c: PackContext, dt: number): void {
    this.boosted = c.boost.level;
    this.route.update(s, dt, c.element, c.stones);
    this.ledger.tick(s, dt);
    this.shape.tick(s, p, { boost: c.boost.level, expression: c.expression, planned: this.planned(), air: this.character.air }, dt);
    this.embellish.tick(s, { boost: c.boost.level, reserve: c.boost.breath.reserve, combo: c.combo, finished: c.finished }, dt);
    this.breathOwed = this.embellish.cost;
    this.carriage.tick(s, {
      style: this.character.style, boost: c.boost.level, expression: c.expression, time: c.time, beat: c.beat,
      swing: c.boost.swing, finished: c.finished, taken: c.taken,
    }, dt);
    this.cutting(s, c.boost.swing.cut, c.boost.swing.load);
  }

  /** The jump the route is laid for, and how near its takeoff they are. */
  private planned(): { kind: number; near: number } | null {
    const plan = this.route.plan, want = this.route.want;
    if (!plan || !want || want.do !== "jump") return null;
    const kind = want.jumps[this.route.ladder.landed]?.kind ?? want.jumps[0].kind;
    const phase = PHASES[plan.points[this.route.at].phase];
    const on = saturate(1 - Math.abs(this.route.off) / 1.5);
    // The set and the entry are the setup; from the load on, the solver says what is happening.
    return { kind, near: phase === "entry" || phase === "load" ? on : phase === "set" ? on * 0.6 : 0 };
  }

  private cutting(s: SkaterState, depth: number, load: number): void {
    let foot = s.supportFoot as number, most = -1;
    s.blade.forEach((b, i) => { if (b.inContact && b.normalLoad > most) { most = b.normalLoad; foot = i; } });
    const on = most > 0 && s.jump.phase !== JUMP_PHASE.Air && !s.fallen;
    this.cut = { foot, depth: on ? depth : 0, press: on ? saturate(load / 0.12) * (0.4 + 0.6 * this.boosted) : 0, used: on ? clamp(s.blade[foot].demandRatio, 0, 1) : 0 };
  }

  view(): PackView {
    const c = this.carriage.view(), jump = this.shape.pose;
    const jumping = jump !== null && jump.weight > 0.02;
    return {
      pose: jumping ? tidy(jump) : c.pose,
      from: jumping ? "jump" : c.line ? "line" : c.pose ? "pump" : "none",
      line: c.line, felt: c.felt, route: this.route.view(), embellish: this.embellish.view(), ledger: this.ledger.view(),
      cut: { foot: this.cut.foot, depth: Math.round(this.cut.depth * 1e5) / 1e5, press: Math.round(this.cut.press * 100) / 100, used: Math.round(this.cut.used * 100) / 100 },
    };
  }
}

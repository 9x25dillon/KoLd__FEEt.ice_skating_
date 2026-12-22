// game/floating.ts — the floating rink: learn to read the ice you are on.
//
// The owner, 2026-12-16: "a floating ice rink that slowly shifts and sways
// beneath the skater like a spinning top kind of so the player can learn rink
// navigation". The sway is physics, not a camera trick: sim/params.ts
// `rinkTilt` tips the whole sheet three and a half degrees, its low side goes
// round the compass like a top's precession, and the angle swells and eases
// like its nutation. Downhill the ice carries you, uphill it bleeds your
// speed (sim/blade.ts rinkTiltAccel, along the travel, as the rink's relief).
//
// The drill: eight beacons round the sheet, lit one at a time in an order
// that crosses the rink, so every leg runs uphill, downhill or across a slope
// that is never where it was. Reach each one. The clock is the score; the
// hint says which way the next beacon lies against the slope right now.
//
// Its own drill, off everywhere else: free skate and every other mode keep a
// level sheet (rinkTilt 0). Every number below is AUTHORED (L3), untuned.

import type { Params } from "../sim/params.ts";
import type { SkaterState } from "../sim/types.ts";
import { rinkTiltAt } from "../sim/blade.ts";

/**
 * MEASURED 2026-12-18: the steepest held slope a skater can still push up. A scripted pusher (A tapped every
 * other 0.1 s) starting at 0.5 m/s climbs 20 m in Simulation up to 7° (33.7 s) and stalls at 7.5°; Explorer,
 * Repertoire and the default scheme climb far steeper. Simulation is the binding setup.
 * MEASURED 2026-12-21, Experimental and Dig Gate (identical at every angle): a closed-loop leg pilot (LT, RT
 * pumped full for 8-12 ticks in turn, sticks holding the uphill line) climbs the drill's 4.7° peak clean in
 * 7.7-10.7 s; pumping 0.3 s apart it climbs to 14-16° and stalls at 17° (stands at ~9.5 m, no fall). Pumping
 * 0.2-0.25 s apart topples her on slopes from about 6° (physics, left as found). So legs climb far steeper than
 * Simulation's tapped A: the stall below still binds.
 */
export const FLOATING_UPHILL_STALL = 7.5 * Math.PI / 180;

/**
 * The tilt the drill skates on. The owner, 2026-12-18: "let it be visible but don't exceed an angle so steep
 * skating uphill is impossible." AUTHORED 3.5°, nodding to a 4.7° peak: at that peak, held, Simulation's
 * pusher still climbs 20 m in about 13 s, so uphill is work, never a wall (tests pin both). Was 1.5°, which
 * the clients' honest tilt made hard to see. g sin 3.5° ≈ 0.60 m/s².
 */
export const FLOATING_TILT = {
  rinkTilt: 3.5 * Math.PI / 180,
  rinkTiltPeriod: 48,      // s: the low side goes round once
  rinkTiltNod: 0.35,       // the angle swells and eases by a third of itself
  rinkTiltNodPeriod: 13,   // s
} as const;

export function floatingParams(p: Params): Params {
  return { ...p, ...FLOATING_TILT };
}

/** The sheet's centre in the game's world (scene.ts draws the rink round (0, 18)). */
const CENTRE = { x: 0, y: 18 };
/** AUTHORED: beacons 15 m out, eight round the compass; visited by a stride of three, so each leg crosses the rink. */
export const BEACONS = [0, 3, 6, 1, 4, 7, 2, 5].map(k => {
  const a = k * Math.PI / 4;
  return { x: CENTRE.x + 15 * Math.cos(a), y: CENTRE.y + 15 * Math.sin(a) };
});
/** m: close enough to count. */
export const REACH = 2.2;
export const FLOATING_BEST_KEY = "edgework-floating-best/1";

export type Slope = "downhill" | "uphill" | "across";

export class FloatingCourse {
  index = 0;
  elapsed = 0;
  splits: number[] = [];
  /** The slope toward the next beacon, as last sampled. */
  slope: Slope = "across";
  /** The low side's compass direction, rad, and the tilt now, rad: for the scene's shading and arrow. */
  downhill = 0;
  angle = 0;
  /** The best time on this machine before this run, s; null before the first. */
  readonly best: number | null;
  /** That best was skated on Easy mode (game/easy.ts; the owner, 2026-12-18: Easy runs are tagged). */
  readonly bestEasy: boolean;
  constructor(best: number | null = null, bestEasy = false) { this.best = best; this.bestEasy = best !== null && bestEasy; }

  get done(): boolean { return this.index >= BEACONS.length; }
  get target(): { x: number; y: number } { return BEACONS[Math.min(this.index, BEACONS.length - 1)]; }
  get title(): string {
    return this.done ? `The floating rink · ${this.elapsed.toFixed(1)} s${this.best !== null && this.elapsed <= this.best ? " · a best" : ""}` : `Beacon ${this.index + 1} of ${BEACONS.length}`;
  }
  get hint(): string {
    if (this.done) return this.best !== null && this.elapsed > this.best ? `Best ${this.best.toFixed(1)} s${this.bestEasy ? " (Easy)" : ""}. R to skate it again: the slope will be somewhere else.` : "R to skate it again: the slope will be somewhere else.";
    return this.slope === "downhill" ? "Downhill to the beacon: let the ice carry you, and check your speed before you arrive."
      : this.slope === "uphill" ? "Uphill to the beacon: push early. The slope bleeds your speed the whole way."
      : "Across the slope: it is turning under you. Aim a little above the beacon.";
  }

  /** One tick: the tilt now, the slope to the beacon, and whether you have reached it. */
  sample(s: SkaterState, dt: number, p: Params): void {
    const tilt = rinkTiltAt(s.tick * dt, p);
    this.downhill = tilt.downhill; this.angle = tilt.angle;
    if (this.done) return;
    this.elapsed += dt;
    const to = { x: this.target.x - s.pos.x, y: this.target.y - s.pos.y };
    const d = Math.hypot(to.x, to.y);
    const along = d > 1e-6 ? (to.x * Math.cos(tilt.downhill) + to.y * Math.sin(tilt.downhill)) / d : 0;
    this.slope = along > 0.35 ? "downhill" : along < -0.35 ? "uphill" : "across";
    if (d < REACH && !s.fallen) { this.splits.push(this.elapsed); this.index++; }
  }
}

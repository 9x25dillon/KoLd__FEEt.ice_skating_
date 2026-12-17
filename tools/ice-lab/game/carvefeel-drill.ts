import type { SkaterState } from "../sim/types.ts";
import { FigureEightChallenge, CARVE_CENTRES, CARVE_RADIUS } from "./carvefeel.ts";
import type { Attempt } from "../app/router.ts";
import type { CarveFeelSnapshot } from "./carvefeel.ts";

export const CARVE_DRILL_TITLE = "Carving feel — figure eight";
/** The standalone drill deliberately exposes no tier recommendation. */
export type DrillSnapshot = Omit<CarveFeelSnapshot, "recommendation">;

/** A fresh, read-only observer for each browser drill attempt. */
export class CarveFeelDrill {
  private challenge: FigureEightChallenge;
  /** Signed distance from the nearer circle (+ wide, − tight), over the samples the RMS uses. */
  private signed = 0;
  private samples = 0;

  constructor(s: SkaterState) { this.challenge = new FigureEightChallenge(s); }
  get done(): boolean { return this.challenge.done; }

  sample(s: SkaterState, dt: number): void {
    if (!Number.isFinite(dt) || dt <= 0) return;
    const blade = s.blade[s.supportFoot];
    if (!this.challenge.done && blade.inContact && !s.fallen) {
      this.signed += signedDeviation(blade.contact.x, blade.contact.y);
      this.samples++;
    }
    this.challenge.sample(s, Math.min(dt, this.challenge.seconds));
  }

  /** Mean signed offset from the figure, m: what app/router.ts calls drift. */
  get drift(): number { return this.samples > 0 ? this.signed / this.samples : 0; }

  /**
   * The figure as the router reads it, or null: like the rig's Figure Eight,
   * only a finished figure counts, and a fall is not graded.
   */
  attempt(): Attempt | null {
    const d = this.challenge.snapshot();
    if (!d.done || !d.completed || d.falls > 0) return null;
    return { rms: d.rms, edgeShare: d.edgeShare, drift: this.drift };
  }

  snapshot(s?: SkaterState): DrillSnapshot {
    const { recommendation: _recommendation, ...snapshot } = this.challenge.snapshot(s);
    return snapshot;
  }
}

export function carveDrillResult(s: DrillSnapshot): string {
  return `Time ${s.elapsed.toFixed(1)} s · RMS deviation ${s.rms.toFixed(2)} m · Stage reached ${s.stage + 1}/3 (${s.requiredEdge}) · ${s.completed ? "Figure eight complete" : "Time up"} · ${s.score}/100 drill points.`;
}

/** Distance from the nearer figure-eight circle, signed: + outside it, − inside. */
export function signedDeviation(x: number, y: number): number {
  const d0 = Math.hypot(x - CARVE_CENTRES[0].x, y - CARVE_CENTRES[0].y) - CARVE_RADIUS;
  const d1 = Math.hypot(x - CARVE_CENTRES[1].x, y - CARVE_CENTRES[1].y) - CARVE_RADIUS;
  return Math.abs(d0) <= Math.abs(d1) ? d0 : d1;
}

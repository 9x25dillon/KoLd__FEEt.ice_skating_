import type { SkaterState } from "../sim/types.ts";
import { FigureEightChallenge } from "./carvefeel.ts";
import type { CarveFeelSnapshot } from "./carvefeel.ts";

export const CARVE_DRILL_TITLE = "Carving feel — figure eight";
/** The standalone drill deliberately exposes no tier recommendation. */
export type DrillSnapshot = Omit<CarveFeelSnapshot, "recommendation">;

/** A fresh, read-only observer for each browser drill attempt. */
export class CarveFeelDrill {
  private challenge: FigureEightChallenge;

  constructor(s: SkaterState) { this.challenge = new FigureEightChallenge(s); }
  get done(): boolean { return this.challenge.done; }

  sample(s: SkaterState, dt: number): void {
    if (!Number.isFinite(dt) || dt <= 0) return;
    this.challenge.sample(s, Math.min(dt, this.challenge.seconds));
  }

  snapshot(s?: SkaterState): DrillSnapshot {
    const { recommendation: _recommendation, ...snapshot } = this.challenge.snapshot(s);
    return snapshot;
  }
}

export function carveDrillResult(s: DrillSnapshot): string {
  return `Time ${s.elapsed.toFixed(1)} s · RMS deviation ${s.rms.toFixed(2)} m · Stage reached ${s.stage + 1}/3 (${s.requiredEdge}) · ${s.completed ? "Figure eight complete" : "Time up"} · ${s.score}/100 drill points.`;
}

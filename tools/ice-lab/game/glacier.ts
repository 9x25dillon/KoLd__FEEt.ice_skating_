import type { SkaterState } from "../sim/types.ts";

export interface GlacierGate {
  x: number;
  y: number;
  angle: number;
  jump: boolean;
}

export type GlacierSurface = "hard" | "soft" | "electric";

export interface GlacierZone {
  x: number;
  y: number;
  radius: number;
  kind: GlacierSurface;
  label: string;
  tip: string;
}

export type GlacierHazardKind = "crack" | "crevasse" | "ledge" | "boulder";

export interface GlacierHazard {
  x: number;
  y: number;
  angle: number;
  length: number;
  width: number;
  radius: number;
  kind: GlacierHazardKind;
  requiresJump: boolean;
  label: string;
  tip: string;
}

/** A hand-authored route through a frozen tarn, kept inside the playable rink. */
export const GLACIER_GATES: readonly GlacierGate[] = [
  { x: -18, y: 5, angle: 0.55, jump: false },
  { x: -11, y: 10, angle: 0.45, jump: false },
  { x: -3, y: 15, angle: 0.15, jump: true },
  { x: 6, y: 16, angle: -0.3, jump: false },
  { x: 14, y: 12, angle: -0.75, jump: false },
  { x: 18, y: 21, angle: 0.35, jump: true },
  { x: 10, y: 29, angle: 2.5, jump: false },
  { x: 1, y: 35, angle: 2.85, jump: false },
  { x: -9, y: 31, angle: -2.65, jump: true },
  { x: -17, y: 39, angle: -0.15, jump: false },
];

/** Surface changes are placed on the route so each one teaches a useful edge habit. */
export const GLACIER_ZONES: readonly GlacierZone[] = [
  { x: -13, y: 9, radius: 4.2, kind: "hard", label: "HARD ICE", tip: "Hard ice · stand tall, use a quiet edge, and carve early." },
  { x: 6, y: 16, radius: 3.7, kind: "soft", label: "SOFT ICE", tip: "Soft ice · keep your knees loose and carry speed through the turn." },
  { x: 11, y: 28, radius: 4.5, kind: "electric", label: "ELECTRIC BLUE ICE", tip: "Electric blue ice · hold one clean edge through the glowing patch." },
  { x: -9, y: 32, radius: 3.7, kind: "hard", label: "HARD ICE", tip: "Hard ice · finish the carve before the next obstacle." },
];

/** Readable silhouettes give the player a reaction window before each route feature. */
export const GLACIER_HAZARDS: readonly GlacierHazard[] = [
  { x: -15.2, y: 7.2, angle: 0.25, length: 5.4, width: 0.18, radius: 0, kind: "crack", requiresJump: false, label: "CRACK FIELD", tip: "Cracks ahead · lighten the edge and steer across the gaps." },
  { x: -1.5, y: 17.8, angle: 0.08, length: 6.4, width: 1.1, radius: 0, kind: "crevasse", requiresJump: true, label: "CREVASSE", tip: "Crevasse ahead · load your knees, then jump the blue lip." },
  { x: 15.2, y: 18.8, angle: 1.05, length: 5.2, width: 1.3, radius: 0, kind: "ledge", requiresJump: true, label: "ICE LEDGE", tip: "Ice ledge · aim straight, jump from the near edge, land soft." },
  { x: 5.5, y: 25.5, angle: 0, length: 0, width: 0, radius: 1.25, kind: "boulder", requiresJump: false, label: "ICE BOULDER", tip: "Boulder ahead · look past it and make one early carve around." },
  { x: 2.2, y: 34.8, angle: -0.5, length: 5.8, width: 0.18, radius: 0, kind: "crack", requiresJump: false, label: "CRACK FIELD", tip: "More cracks · keep your shoulders quiet while the feet steer." },
  { x: -14.3, y: 37.2, angle: -0.2, length: 5.7, width: 1.15, radius: 0, kind: "crevasse", requiresJump: true, label: "DEEP CREVASSE", tip: "Deep crevasse · save a little speed and jump from the marked lip." },
];

export function glacierZoneAt(x: number, y: number): GlacierZone | null {
  return GLACIER_ZONES.find(zone => Math.hypot(x - zone.x, y - zone.y) <= zone.radius) ?? null;
}

function hazardDistance(hazard: GlacierHazard, x: number, y: number): number {
  if (hazard.kind === "boulder") return Math.max(0, Math.hypot(x - hazard.x, y - hazard.y) - hazard.radius);
  const dx = x - hazard.x;
  const dy = y - hazard.y;
  const along = Math.abs(dx * Math.cos(hazard.angle) + dy * Math.sin(hazard.angle)) - hazard.length / 2;
  const across = Math.abs(-dx * Math.sin(hazard.angle) + dy * Math.cos(hazard.angle)) - hazard.width / 2;
  return Math.hypot(Math.max(0, along), Math.max(0, across));
}

export class GlacierCourse {
  index = 0;
  cleared = 0;
  score = 0;
  knocked = GLACIER_GATES.flatMap(() => [0, 0]);
  results: boolean[] = [];
  message = "Follow the blue line through the tarn. Keep your speed for the jumps.";
  toast = 0;
  surface: GlacierSurface = "hard";
  surfaceLabel = "HARD ICE";
  hazardsEncountered = 0;
  private warnedHazards = new Set<number>();
  private crossedHazards = new Set<number>();

  get done(): boolean { return this.index === GLACIER_GATES.length; }
  get target(): GlacierGate { return GLACIER_GATES[Math.min(this.index, GLACIER_GATES.length - 1)]; }
  get title(): string {
    return this.done ? `Glacier complete · ${this.cleared}/${GLACIER_GATES.length}`
      : this.target.jump ? "Clear the ice shelf" : this.index < 2 ? "Find the tarn entrance" : "Thread the blue gates";
  }
  get hint(): string {
    return this.done ? "You made a clean line across the glacier. R to skate it again."
      : this.target.jump ? "Launch before the blue shelf. Tap J / D-pad up, or load and release Shift."
      : this.surface === "soft" ? "Soft ice: bend your knees, keep speed, and avoid a late skid."
      : this.surface === "electric" ? "Electric blue ice: hold one clean edge until the glow ends."
      : "Stay on the blue line and start the next carve before the gate.";
  }

  sample(s: SkaterState, dt: number): void {
    this.toast = Math.max(0, this.toast - dt);
    this.knocked = this.knocked.map(value => Math.max(0, value - dt));
    if (s.fallen || this.done) return;

    const zone = glacierZoneAt(s.pos.x, s.pos.y);
    const nextSurface = zone?.kind ?? "hard";
    if (nextSurface !== this.surface || (zone && this.surfaceLabel !== zone.label)) {
      this.surface = nextSurface;
      this.surfaceLabel = zone?.label ?? "HARD ICE";
      if (zone) {
        this.message = zone.tip;
        this.toast = 2.5;
      }
    }

    GLACIER_HAZARDS.forEach((hazard, hazardIndex) => {
      const distance = hazardDistance(hazard, s.pos.x, s.pos.y);
      if (distance < 4 && !this.warnedHazards.has(hazardIndex)) {
        this.warnedHazards.add(hazardIndex);
        this.message = hazard.tip;
        this.toast = 2.5;
      }
      const crossingDistance = hazard.kind === "boulder" ? hazard.radius + 0.55 : Math.max(0.75, hazard.width + 0.35);
      if (distance >= crossingDistance || this.crossedHazards.has(hazardIndex)) return;
      this.crossedHazards.add(hazardIndex);
      this.hazardsEncountered++;
      const airborne = s.jump.z >= 0.18;
      if (hazard.requiresJump && airborne) {
        this.score += 100;
        this.message = `${hazard.label} CLEARED · +100`; this.toast = 2.4;
      } else if (hazard.requiresJump) {
        this.score = Math.max(0, this.score - 75);
        this.message = `${hazard.label} clipped · jump from the blue lip`; this.toast = 2.4;
      } else {
        this.message = `${hazard.label} · keep looking ahead`; this.toast = 1.8;
      }
    });

    const gate = this.target;
    const normal = { x: Math.cos(gate.angle), y: Math.sin(gate.angle) };
    for (const side of [-1, 1] as const) {
      const x = gate.x - normal.y * side * 2.4;
      const y = gate.y + normal.x * side * 2.4;
      const marker = this.index * 2 + (side === 1 ? 1 : 0);
      if (!this.knocked[marker] && Math.hypot(s.pos.x - x, s.pos.y - y) < 0.65) {
        this.knocked[marker] = 4;
        this.score = Math.max(0, this.score - 25);
        this.message = "Snow marker clipped · keep the line!";
        this.toast = 2;
      }
    }

    const distance = Math.hypot(s.pos.x - gate.x, s.pos.y - gate.y);
    const airborne = s.jump.z >= 0.18;
    if (distance < (gate.jump ? airborne ? 2.6 : 1.2 : 2.7)) {
      const success = !gate.jump || airborne;
      this.results.push(success);
      this.index++;
      if (success) {
        this.cleared++;
        this.score += gate.jump ? 650 : 250;
        this.message = gate.jump ? "ICE SHELF CLEARED! +650" : "Blue line held +250";
      } else {
        this.message = "Missed the shelf · the next gate is ahead";
      }
      this.toast = 3;
    }
  }
}

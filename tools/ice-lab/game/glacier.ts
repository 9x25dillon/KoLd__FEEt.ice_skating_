// game/glacier.ts — "Glacier crossing": ten gates over cracks, crevasses and an ice ledge, between the
// icebergs of The Glacier Fjord (game/venues.ts "glacier-fjord").
//
// PURE OBSERVER. It reads SkaterState each tick and changes nothing in it: the cracks, the crevasses and
// the surface patches are painted, and cost points, not speed. The one solid thing on the route is the
// venue's own iceberg, which game/rink.ts answers as it answers the boards.
//
// She starts at (0, 0) heading +x, so the line opens to her right, sweeps left across the sheet, up the far
// side and home across the top. EVERY NUMBER HERE IS AUTHORED, but for the iceberg, which is the venue's.

import type { SkaterState } from "../sim/types.ts";
import { STONE_BODY } from "./rink.ts";
import { venueById } from "./venues.ts";

export const GLACIER_VENUE = "glacier-fjord";

export interface GlacierGate {
  x: number;
  y: number;
  /** The way she skates through it, radians. */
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
  /** Along its length, radians: across the line she skates. */
  angle: number;
  length: number;
  width: number;
  radius: number;
  kind: GlacierHazardKind;
  requiresJump: boolean;
  label: string;
  tip: string;
}

/**
 * A hand-authored route, inside the boards and clear of the icebergs. Its corners are arcs of about 8 m: in
 * Beginner a stick held about 60 degrees ahead of her holds near that at 4.8 m/s. Each jump gate stands on what it jumps.
 */
export const GLACIER_GATES: readonly GlacierGate[] = [
  { x: 9, y: 0.3, angle: 0, jump: false },
  { x: 20, y: 8.5, angle: 1.57, jump: false },
  { x: 12, y: 16.5, angle: 3.14, jump: false },
  { x: 1, y: 16.2, angle: 3.14, jump: true },
  { x: -12, y: 15.5, angle: 3.14, jump: false },
  { x: -20.5, y: 24, angle: 1.57, jump: true },
  { x: -12, y: 32.5, angle: 0, jump: false },
  { x: -3.5, y: 32, angle: 0, jump: false },
  { x: 8, y: 31.7, angle: 0, jump: true },
  { x: 17.5, y: 34.5, angle: 0.5, jump: false },
];

/** Surface changes are placed on the route so each one teaches a useful edge habit. */
export const GLACIER_ZONES: readonly GlacierZone[] = [
  { x: 19, y: 8, radius: 4.2, kind: "hard", label: "HARD ICE", tip: "Hard ice · stand tall, use a quiet edge, and carve early." },
  { x: -12, y: 15.5, radius: 3.7, kind: "soft", label: "SOFT ICE", tip: "Soft ice · keep your knees loose and carry speed through the turn." },
  { x: -13, y: 31, radius: 4.5, kind: "electric", label: "ELECTRIC BLUE ICE", tip: "Electric blue ice · hold one clean edge through the glowing patch." },
  { x: 17, y: 34.5, radius: 3.7, kind: "hard", label: "HARD ICE", tip: "Hard ice · finish the carve before the boards." },
];

/** The venue's iceberg above the way home: solid, so where it stands is the venue's to say. */
const ICEBERG = venueById(GLACIER_VENUE)!.stones![2];

/** Readable silhouettes give the player a reaction window before each route feature. */
export const GLACIER_HAZARDS: readonly GlacierHazard[] = [
  { x: 17.7, y: 2.8, angle: 2.36, length: 5.4, width: 0.18, radius: 0, kind: "crack", requiresJump: false, label: "CRACK FIELD", tip: "Cracks ahead · lighten the edge and steer across the gaps." },
  { x: 1, y: 16.2, angle: 1.57, length: 6.4, width: 1.1, radius: 0, kind: "crevasse", requiresJump: true, label: "CREVASSE", tip: "Crevasse ahead · load your knees, then jump at the blue lip." },
  { x: -20.5, y: 24, angle: 0, length: 5.2, width: 1.3, radius: 0, kind: "ledge", requiresJump: true, label: "ICE LEDGE", tip: "Ice ledge · aim straight, jump from the near edge, land soft." },
  { x: ICEBERG.x, y: ICEBERG.y, angle: 0, length: 0, width: 0, radius: ICEBERG.r, kind: "boulder", requiresJump: false, label: "ICEBERG", tip: "Iceberg ahead · it is solid. Look past it and hold the line below." },
  { x: 2.5, y: 31.9, angle: 1.57, length: 5.8, width: 0.18, radius: 0, kind: "crack", requiresJump: false, label: "CRACK FIELD", tip: "More cracks · keep your shoulders quiet while the feet steer." },
  { x: 8, y: 31.7, angle: 1.57, length: 5.7, width: 1.15, radius: 0, kind: "crevasse", requiresJump: true, label: "DEEP CREVASSE", tip: "Deep crevasse · save a little speed and jump from the marked lip." },
];

/** m off the ice that counts as in the air: just clear of it, so a jump taken at the lip counts. */
const AIRBORNE = 0.02;
/** m from a gate's middle that still goes through it, and that a jump over it counts from. */
const GATE_REACH = 2.7, JUMP_REACH = 2.6;
/** m from a hazard's edge its tip is shown at. */
const WARN_AT = 4;

export function glacierZoneAt(x: number, y: number): GlacierZone | null {
  return GLACIER_ZONES.find(zone => Math.hypot(x - zone.x, y - zone.y) <= zone.radius) ?? null;
}

/** m to the hazard's edge; 0 on it. */
function hazardDistance(hazard: GlacierHazard, x: number, y: number): number {
  const dx = x - hazard.x;
  const dy = y - hazard.y;
  if (hazard.kind === "boulder") return Math.max(0, Math.hypot(dx, dy) - hazard.radius);
  const along = Math.abs(dx * Math.cos(hazard.angle) + dy * Math.sin(hazard.angle)) - hazard.length / 2;
  const across = Math.abs(-dx * Math.sin(hazard.angle) + dy * Math.cos(hazard.angle)) - hazard.width / 2;
  return Math.hypot(Math.max(0, along), Math.max(0, across));
}

export interface GlacierSnapshot {
  index: number;
  total: number;
  cleared: number;
  score: number;
  done: boolean;
  title: string;
  hint: string;
  message: string;
  surface: GlacierSurface;
  surfaceLabel: string;
  target: GlacierGate;
}

export class GlacierCourse {
  index = 0;
  cleared = 0;
  score = 0;
  knocked = GLACIER_GATES.flatMap(() => [0, 0]);
  results: boolean[] = [];
  message = "Follow the blue line across the glacier. Keep your speed for the jumps.";
  toast = 3;
  surface: GlacierSurface = "hard";
  surfaceLabel = "HARD ICE";
  hazardsEncountered = 0;
  private warnedHazards = new Set<number>();
  private crossedHazards = new Set<number>();

  get done(): boolean { return this.index === GLACIER_GATES.length; }
  get target(): GlacierGate { return GLACIER_GATES[Math.min(this.index, GLACIER_GATES.length - 1)]; }
  get title(): string {
    return this.done ? `Glacier complete · ${this.cleared}/${GLACIER_GATES.length}`
      : this.target.jump ? "Clear the gap" : this.index < 2 ? "Find the way onto the glacier" : "Thread the blue gates";
  }
  get hint(): string {
    return this.done ? "You made a line across the glacier. Restart to skate it again, or keep skating."
      : this.target.jump ? "Bend the knee (RT / Shift) on the way in and let go at the blue lip. Beginner: J / D-pad up."
      : this.surface === "soft" ? "Soft ice: bend your knees, keep speed, and avoid a late skid."
      : this.surface === "electric" ? "Electric blue ice: hold one clean edge until the glow ends."
      : "Stay on the blue line and start the next carve before the gate.";
  }

  snapshot(): GlacierSnapshot {
    return {
      index: this.index, total: GLACIER_GATES.length, cleared: this.cleared, score: this.score, done: this.done,
      title: this.title, hint: this.hint, message: this.toast > 0 ? this.message : "",
      surface: this.surface, surfaceLabel: this.surfaceLabel, target: this.target,
    };
  }

  private say(message: string, seconds: number): void { this.message = message; this.toast = seconds; }

  sample(s: SkaterState, dt: number): void {
    this.toast = Math.max(0, this.toast - dt);
    this.knocked = this.knocked.map(value => Math.max(0, value - dt));
    if (s.fallen || this.done) return;
    const { x, y } = s.pos;
    const airborne = s.jump.z > AIRBORNE;

    const zone = glacierZoneAt(x, y);
    const label = zone?.label ?? "HARD ICE";
    if (label !== this.surfaceLabel) {
      this.surface = zone?.kind ?? "hard";
      this.surfaceLabel = label;
      if (zone) this.say(zone.tip, 2.5);
    }

    GLACIER_HAZARDS.forEach((hazard, i) => {
      const distance = hazardDistance(hazard, x, y);
      if (distance < WARN_AT && !this.warnedHazards.has(i)) {
        this.warnedHazards.add(i);
        this.say(hazard.tip, 2.5);
      }
      // Judged where it is crossed, not on the way in: the lip itself is a fair place to jump from.
      // An iceberg stops her at arm's length, so that is where it is met.
      const met = hazard.kind === "boulder" ? distance <= STONE_BODY + 0.05 : distance === 0;
      if (!met || this.crossedHazards.has(i)) return;
      this.crossedHazards.add(i);
      this.hazardsEncountered++;
      if (hazard.requiresJump && airborne) {
        this.score += 100;
        this.say(`${hazard.label} CLEARED · +100`, 2.4);
      } else if (hazard.requiresJump || hazard.kind === "boulder") {
        this.score = Math.max(0, this.score - 75);
        this.say(hazard.requiresJump ? `${hazard.label} clipped · jump from the blue lip` : "Into the iceberg · steer earlier", 2.4);
      } else this.say(`${hazard.label} · keep looking ahead`, 1.8);
    });

    const gate = this.target;
    const forward = { x: Math.cos(gate.angle), y: Math.sin(gate.angle) };
    for (const side of [-1, 1] as const) {
      const marker = this.index * 2 + (side === 1 ? 1 : 0);
      if (!this.knocked[marker] && !airborne
        && Math.hypot(x - (gate.x - forward.y * side * 2.4), y - (gate.y + forward.x * side * 2.4)) < 0.65) {
        this.knocked[marker] = 4;
        this.score = Math.max(0, this.score - 25);
        this.say("Snow marker clipped · keep the line!", 2);
      }
    }

    const distance = Math.hypot(x - gate.x, y - gate.y);
    // A jump gate is missed only once she has skated through its middle: until then she can still take off.
    const past = (x - gate.x) * forward.x + (y - gate.y) * forward.y >= 0;
    const through = gate.jump ? airborne ? distance < JUMP_REACH : past && distance < GATE_REACH : distance < GATE_REACH;
    if (!through) return;
    const success = !gate.jump || airborne;
    this.results.push(success);
    this.index++;
    if (success) {
      this.cleared++;
      this.score += gate.jump ? 650 : 250;
      this.say(gate.jump ? "GAP CLEARED! +650" : "Blue line held +250", 3);
    } else this.say("Missed the jump · the next gate is ahead", 3);
  }
}

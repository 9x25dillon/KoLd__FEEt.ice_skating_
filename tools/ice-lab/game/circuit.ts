// tools/ice-lab/game/circuit.ts — "The Silicon Bus": skate as an electrical charge across a
// printed circuit board, carving around IC chips and capacitors to energize 6 copper contact pads.
//
// PURE-OBSERVER GAME MODE. Reads SkaterState each tick without mutating physics, scores, or replay
// streams. All coordinates sit inside game/rink.ts RINK and clear of Venue.stones ("silicon-bus").
//
// Erasable-syntax TypeScript only (Node 24 stripTypeScriptTypes clean, zero dependencies).

import { MOVE, REGIME } from "../sim/types.ts";
import type { SkaterState } from "../sim/types.ts";
import { JUMP_PHASE } from "../sim/jump.ts";

export type CircuitNodeKind = "pad" | "clock" | "jump" | "spin";

export interface CircuitNode {
  readonly id: string;
  readonly code: string;
  readonly title: string;
  readonly hint: string;
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly kind: CircuitNodeKind;
  readonly minSpeed: number;
  readonly points: number;
}

/** Six copper contact pads routed around U1 (-11,18), C1 (11,18), U2 (-7.5,32), L1 (7.5,32). AUTHORED. */
export const CIRCUIT_NODES: readonly CircuitNode[] = [
  {
    id: "power-rail",
    code: "PAD-01 · VCC",
    title: "Inject charge at VCC",
    hint: "Build at least 2.8 m/s and glide cleanly across the golden VCC power pad.",
    x: 0,
    y: 6,
    r: 3.2,
    kind: "pad",
    minSpeed: 2.8,
    points: 250,
  },
  {
    id: "west-bus",
    code: "PAD-02 · U1 BUS",
    title: "Route around Processor U1",
    hint: "Carve wide around the West Processor chip (-11, 18) and hit the outer gold bus pad.",
    x: -16,
    y: 18,
    r: 3.4,
    kind: "pad",
    minSpeed: 2.4,
    points: 300,
  },
  {
    id: "clock-gate",
    code: "PAD-03 · CLK",
    title: "Sync the Clock Gate",
    hint: "Cut back through centre board at 3.4+ m/s on a clean, skid-free edge.",
    x: 0,
    y: 18,
    r: 3.0,
    kind: "clock",
    minSpeed: 3.4,
    points: 400,
  },
  {
    id: "cap-bank",
    code: "PAD-04 · C1 CAP",
    title: "Charge Capacitor Bank C1",
    hint: "Swing east around the tall Capacitor tower (11, 18) to charge the eastern rail.",
    x: 16,
    y: 18,
    r: 3.4,
    kind: "pad",
    minSpeed: 2.4,
    points: 300,
  },
  {
    id: "hv-bridge",
    code: "PAD-05 · HV GAP",
    title: "Arc across the High-V Bridge",
    hint: "Hop cleanly through the air across the high-voltage bridge pad between U2 and L1.",
    x: 0,
    y: 28,
    r: 3.8,
    kind: "jump",
    minSpeed: 2.0,
    points: 500,
  },
  {
    id: "output-pin",
    code: "PAD-06 · OUT",
    title: "Resonator Spin at Output",
    hint: "Enter the golden Output Pin and wind a full 360° spin to energize the whole motherboard.",
    x: 0,
    y: 38,
    r: 3.6,
    kind: "spin",
    minSpeed: 0.0,
    points: 600,
  },
];

export interface CircuitSnapshot {
  readonly index: number;
  readonly total: number;
  readonly cleared: number;
  readonly done: boolean;
  readonly score: number;
  readonly voltageV: number;
  readonly currentMa: number;
  readonly charge: number;
  readonly shorts: number;
  readonly title: string;
  readonly hint: string;
  readonly message: string;
  readonly target: CircuitNode;
  readonly nodes: readonly CircuitNode[];
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Pure-observer electrical-charge circuit run.
 * Translates skating speed, clean edges, jumps, and spins into live Voltage, Current, and Charge.
 */
export class CircuitCourse {
  index = 0;
  cleared = 0;
  score = 0;
  voltageV = 3.3;
  currentMa = 0;
  charge = 20;
  shorts = 0;
  message = "VCC live · skate across the copper pads to energize the board.";
  toast = 3.0;
  private wasFallen = false;
  private surgeBoost = 0;
  private lastLandingTick = -1;

  get done(): boolean {
    return this.index >= CIRCUIT_NODES.length;
  }

  get target(): CircuitNode {
    return CIRCUIT_NODES[Math.min(this.index, CIRCUIT_NODES.length - 1)];
  }

  get title(): string {
    return this.done ? `Circuit live · ${this.score} pts` : `${this.target.code} — ${this.target.title}`;
  }

  get hint(): string {
    return this.done
      ? "All 6 copper pads energized! Keep carving live plasma traces across the board."
      : this.target.hint;
  }

  sample(s: SkaterState, dt: number): boolean {
    const stepDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
    this.toast = Math.max(0, this.toast - stepDt);
    this.surgeBoost = Math.max(0, this.surgeBoost - stepDt * 1.4);

    const speed = Math.hypot(s.vel.x, s.vel.y);
    const skidding = s.blade.some(b => b.inContact && b.regime === REGIME.Skid);
    const airborne = s.jump.phase === JUMP_PHASE.Air || s.jump.z >= 0.14;
    const cleanCarve = !s.fallen && !skidding && Math.abs(s.lean) >= 0.22 && speed >= 2.2;

    if (s.fallen && !this.wasFallen) {
      this.shorts++;
      this.charge = Math.max(0, this.charge - 22);
      this.voltageV = Math.max(1.2, this.voltageV - 2.5);
      this.message = "Ground fault! Recover to restore bus voltage.";
      this.toast = 2.6;
    }
    this.wasFallen = s.fallen;

    // Clean landing triggers a brief high-voltage surge.
    if (s.landed.tick >= 0 && s.landed.tick !== this.lastLandingTick) {
      this.lastLandingTick = s.landed.tick;
      if (!s.landed.fall) {
        this.surgeBoost = 2.4;
        this.charge = clamp(this.charge + 12, 0, 100);
      }
    }

    // Electrical telemetry mapped directly from live skating kinematics.
    const targetCurrent = s.fallen ? 0 : clamp(speed * 95 + (cleanCarve ? 110 : 0) + (airborne ? 140 : 0), 0, 850);
    this.currentMa += (targetCurrent - this.currentMa) * clamp(stepDt * 6, 0, 1);

    const targetVoltage = s.fallen
      ? 1.1
      : clamp(3.3 + speed * 0.72 + Math.abs(s.lean) * 2.1 + this.surgeBoost - (skidding ? 1.4 : 0), 1.1, 12.0);
    this.voltageV += (targetVoltage - this.voltageV) * clamp(stepDt * 5, 0, 1);

    if (!s.fallen) {
      const rate = skidding ? -12 : cleanCarve ? 9.5 : speed >= 2.0 ? 4.5 : -1.5;
      this.charge = clamp(this.charge + rate * stepDt, 0, 100);
    }

    if (s.fallen || this.done) return false;

    const node = this.target;
    const dist = Math.hypot(s.pos.x - node.x, s.pos.y - node.y);
    if (dist > node.r) return false;

    let hit = false;
    if (node.kind === "pad") {
      hit = speed >= node.minSpeed;
    } else if (node.kind === "clock") {
      hit = speed >= node.minSpeed && !skidding;
    } else if (node.kind === "jump") {
      hit = airborne && speed >= node.minSpeed;
    } else if (node.kind === "spin") {
      hit = s.move === MOVE.Spin && s.spin.swept >= Math.PI * 2;
    }

    if (!hit) return false;

    const bonus = Math.round(this.charge * 1.5);
    this.cleared++;
    this.index++;
    this.score += node.points + bonus;
    this.charge = clamp(this.charge + 18, 0, 100);
    this.surgeBoost = Math.max(this.surgeBoost, 2.0);
    this.message = this.done
      ? `MOTHERBOARD LIVE! +${node.points + bonus} · Circuit complete`
      : `${node.code} ENERGIZED! +${node.points + bonus}`;
    this.toast = 3.2;
    return true;
  }

  snapshot(): CircuitSnapshot {
    return {
      index: this.index,
      total: CIRCUIT_NODES.length,
      cleared: this.cleared,
      done: this.done,
      score: this.score,
      voltageV: +this.voltageV.toFixed(1),
      currentMa: Math.round(this.currentMa),
      charge: Math.round(this.charge),
      shorts: this.shorts,
      title: this.title,
      hint: this.hint,
      message: this.toast > 0 ? this.message : "",
      target: this.target,
      nodes: CIRCUIT_NODES,
    };
  }
}

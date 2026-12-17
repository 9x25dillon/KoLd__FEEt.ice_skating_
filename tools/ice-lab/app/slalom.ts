// app/slalom.ts — the plain slalom: §7's "Slalom ×5, alternating lobes under
// time pressure" (docs/pre-production-plan.md).
//
// The owner's call, 2026-12-16 (Porter Q5): the edge course (app/edges.ts) is
// NOT the Slalom block. Its gates name an edge ("LFI"), which teaches, and §7's
// facilitator rules count teaching as explanation. This course is the same
// weave with the names taken off: a gate counts if the skater passes through
// its opening, on any edge, on either foot. Nothing on the ice or the panel
// names an edge.
//
// The geometry is the edge course's, imported rather than copied, so both stay
// the task the steering bot measured (test/figurebot.ts, 2026-09-11: 14 m
// spacing, 1.5 m weave, 2.6 m openings). The time pressure is the clock: it
// runs on the panel against par, and pace is a fifth of the score.
//
// A game layer like the others (app/course.ts): it reads the state after each
// step and never writes it.

import type { SkaterState } from "../sim/types.ts";
import type { Course, CourseResult, RunState, Best, PanelLine } from "./course.ts";
import { INK, DIM, GOLD, JADE, RED } from "./course.ts";
import { GATES, GATE_SPACING, GATE_WIDTH, WEAVE, START_SPEED as EDGES_START, guideY } from "./edges.ts";

/** Every run starts here, so two times are the same task: the edge course's start. m/s. */
export const START_SPEED = EDGES_START;
/** Par is the course skated at this speed, as the edge course measures pace. m/s. */
export const PAR_SPEED = 4.5;
/** Seconds the whole course takes at par: the clock the panel runs against. */
export const PAR_SECONDS = GATES[GATES.length - 1].x / PAR_SPEED;
/**
 * A tracing this far off the weave, RMS, scores nothing for line: the edge
 * course's own figure (app/edges.ts `RMS_ZERO`). AUTHORED there, not measured.
 */
const RMS_ZERO = 1.2;
/** Gates through, line, pace. AUTHORED: the edge course's weights, with "clean" read as "through". */
const WEIGHT = { through: 0.6, accuracy: 0.2, pace: 0.2 } as const;

export const SLALOM_BEST_KEY = "edgework-slalom-best/1";

export type SlalomOutcome = "through" | "missed";
export interface SlalomGate { gate: number; outcome: SlalomOutcome }

export interface SlalomResult extends CourseResult {
  through: number;
  missed: number;
  /** 0–100: par time over the time taken, capped at 100. */
  pace: number;
  /** RMS distance from the weave, m. */
  rms: number;
  /** 0–100: the line, from `rms`. */
  accuracy: number;
  gates: SlalomGate[];
  /** Kept as `clean` too, so the lab's best-run record reads it like the other courses. */
  clean: number;
}

/** Where the tracing is: the support blade on the ice, or the body above it. */
function tracePoint(s: SkaterState): { x: number; y: number } {
  const b = s.blade[s.supportFoot];
  return b.inContact ? b.contact : s.pos;
}

export class SlalomCourse implements Course {
  state: RunState = "running";
  ticks = 0;
  /** Index of the gate you are heading for. */
  next = 0;
  readonly gates: SlalomGate[] = [];
  private lastX: number;
  private dt = 0;
  private sq = 0;
  private samples = 0;

  constructor(s: SkaterState) { this.lastX = tracePoint(s).x; }

  get pastHalf(): boolean { return this.next >= GATES.length / 2; }

  sample(s: SkaterState, dt: number): void {
    if (this.state !== "running") return;
    this.ticks++;
    this.dt = dt;
    if (s.fallen) { this.state = "fell"; return; }
    const p = tracePoint(s);
    const dev = p.y - guideY(p.x);
    this.sq += dev * dev;
    this.samples++;
    const g = GATES[this.next];
    if (this.lastX < g.x && p.x >= g.x) {
      this.gates.push({ gate: this.next, outcome: Math.abs(p.y - g.y) <= GATE_WIDTH / 2 ? "through" : "missed" });
      this.next++;
      if (this.next === GATES.length) this.state = "done";
    }
    this.lastX = p.x;
  }

  result(): SlalomResult {
    const seconds = this.ticks * this.dt;
    const through = this.gates.filter((g) => g.outcome === "through").length;
    const pace = seconds > 0 ? 100 * Math.min(1, PAR_SECONDS / seconds) : 0;
    const from = this.next > 0 ? GATES[this.next - 1].x : 0;
    const to = this.next < GATES.length ? GATES[this.next].x : from;
    const along = this.state === "done" || to === from ? 0
      : Math.min(1, Math.max(0, (this.lastX - from) / (to - from)));
    const rms = this.samples > 0 ? Math.sqrt(this.sq / this.samples) : 0;
    const accuracy = 100 * Math.max(0, 1 - rms / RMS_ZERO);
    const total = WEIGHT.through * (100 * through) / GATES.length + WEIGHT.accuracy * accuracy + WEIGHT.pace * pace;
    return {
      state: this.state, seconds, progress: this.next + along,
      score: this.state === "done" ? Math.round(total) : 0,
      through, missed: this.gates.length - through, pace, rms, accuracy,
      gates: this.gates.slice(), clean: through,
    };
  }
}

// ── drawing ─────────────────────────────────────────────────────────────────

const colourOf = (course: SlalomCourse | null, i: number): string => {
  const r = course?.gates[i];
  if (r) return r.outcome === "through" ? "rgba(125,255,196,0.85)" : "rgba(159,179,194,0.35)";
  return course?.state === "running" && course.next === i ? "rgba(255,201,74,0.95)" : "rgba(236,246,255,0.45)";
};

/** The gates and the finish, on the ice, in metres, under draw.ts's transform. No labels: no edge names. */
export function drawSlalom(ctx: CanvasRenderingContext2D, px: number, course: SlalomCourse | null): void {
  const end = GATES[GATES.length - 1].x + GATE_SPACING / 2;
  GATES.forEach((g, i) => {
    const col = colourOf(course, i);
    ctx.strokeStyle = col;
    ctx.lineWidth = (course?.next === i ? 3 : 2) / px;
    ctx.beginPath(); ctx.moveTo(g.x, g.y - GATE_WIDTH / 2); ctx.lineTo(g.x, g.y + GATE_WIDTH / 2); ctx.stroke();
    ctx.fillStyle = col;
    for (const e of [-1, 1]) {
      ctx.beginPath(); ctx.arc(g.x, g.y + e * GATE_WIDTH / 2, 0.14, 0, Math.PI * 2); ctx.fill();
    }
  });
  ctx.strokeStyle = "rgba(236,246,255,0.5)";
  ctx.lineWidth = 2 / px;
  ctx.beginPath(); ctx.moveTo(end, -WEAVE - 2); ctx.lineTo(end, WEAVE + 2); ctx.stroke();
}

/** The panel's lines: the clock against par, gates through, and the result. Never an edge name. */
export function slalomLines(course: SlalomCourse | null, best: Best | null, newBest: boolean): PanelLine[] {
  const lines: PanelLine[] = [["SLALOM (G) · through every gate, against the clock", JADE]];
  const r = course?.result();
  if (course && r?.state === "running") {
    lines.push([`gate ${course.next + 1} of ${GATES.length} · ${r.seconds.toFixed(1)} s · par ${PAR_SECONDS.toFixed(1)} s`,
      r.seconds <= PAR_SECONDS ? GOLD : RED]);
    const last = course.gates[course.gates.length - 1];
    if (last) lines.push(last.outcome === "through" ? [`gate ${last.gate + 1} through`, JADE] : [`gate ${last.gate + 1} missed`, DIM]);
    lines.push([`through ${r.through} · missed ${r.missed}`, INK]);
  } else if (r?.state === "done") {
    lines.push([`SCORE ${r.score}${newBest ? "   NEW BEST" : ""}`, GOLD]);
    lines.push([`${r.through} of ${GATES.length} through · ${r.seconds.toFixed(1)} s (par ${PAR_SECONDS.toFixed(1)})`
      + ` · line ${Math.round(r.accuracy)} · pace ${Math.round(r.pace)}`, INK]);
  } else if (r?.state === "fell" && course) {
    lines.push([`down before gate ${course.next + 1} · R to go again`, RED]);
  }
  lines.push([best ? `best ${best.score} · ${best.seconds.toFixed(1)} s · ${best.clean ?? "?"} of ${GATES.length} through`
    : "no best yet: finish one", DIM]);
  return lines;
}

// tools/ice-lab/bench/serac-steer.ts — D3: the race skater's steering envelope.
//
// Owner decision D3 (2026-12-21): the maximum sustainable yaw rate against
// speed, 1 → 18 m/s, on flat ice, a plane bank and a curved bank (after D2b),
// with NO held body lean, and rest-on-slope with an explicit push. The regime
// map to validate: strides/step turns low, bounded skid-steer mid, carve above.
// The owner locks the boundaries; this only measures.
//
// Nothing here changes the sim. A closed-loop pilot writes SkatingInput every
// tick, as a player's hands would, and the existing mechanics decide the rest:
//   lean   from the local surface's demand (in-plane v²/R less gravity's help
//          toward the centre, over the normal load g/N + v² κn) plus feedback
//          on the radius and heading error, the feedback bounded to ±0.15 rad.
//          Inward, the lean is capped at what the turn being made can balance:
//          the tighter of the blade's tightest carve (rocker / sin maxTilt,
//          about 24 m on the race blade) and the lateral acceleration actually
//          measured (smoothed over ~0.25 s, net of gravity's help), plus
//          0.05 rad. A player does not lean on past balance:
//          below √(gρ) no lean balances a carve on this blade, and leaning for
//          a circle the blade cannot cut only lays the pilot down. Never held:
//          it moves every tick.
//   push   tapped (a fresh press each time) whenever the speed is under the
//          target: strides upright, crossovers once leaning (movesMode decides).
//          Strategy "carve" never pushes: the edge alone.
//   step   strategies "step" (weight on the inside foot) and "step2" (two-
//          footed) also turn both feet toward the turn in the hips
//          (toeOutSplit, footMode 1), by an amount the same feedback sets.
// A case passes when the skater turns 45° (a race turn's heading change is
// well under 90°; a longer arc only measures drag) without
// a fall, the path staying near the circle (mean |d − R| ≤ 10% of R, worst ≤
// 25%). The turn counted is the smaller of the body's heading change and the
// travel's (its velocity smoothed over ~0.17 s, since a push kicks the raw
// velocity sideways): a skid that yaws the body without the path following
// does not count, nor does an angle swept round a nearby centre. The yaw rate
// reported is the achieved one, 45° over the time it took,
// beside the mean speed over the arc.
//
// Turns are clockwise (right). On the plane bank the slope rises to the left
// (+y): turning right is on-camber (toward the fall line), and a mirrored run
// turning left is off-camber. The curved bank is a cone round the circle's
// centre (sim/surface.ts bankedTurnSurface), on-camber. The circle's radius is
// the in-plane (unrolled) radius; on the cone a horizontal r is drawn at
// r / cos β (design doc §6.8).
//
// Deterministic: no clock, no randomness. Run: node bench/serac-steer.ts [--json out.json]

import { writeFileSync } from "node:fs";
import { SIM_DT } from "../sim/params.ts";
import type { Params } from "../sim/params.ts";
import { createState, step } from "../sim/solver.ts";
import { NEUTRAL_INPUT, REGIME, FALL_NAME } from "../sim/types.ts";
import type { SkaterState, SkatingInput } from "../sim/types.ts";
import { planeSurface, bankedTurnSurface } from "../sim/surface.ts";
import type { Surface } from "../sim/surface.ts";
import { setupParams } from "../game/setups.ts";
import { downhillParams } from "../game/serac.ts";

const DEG = Math.PI / 180;
export const BANK = 7.4 * DEG;
export const SPEEDS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 14, 16, 18];
export const RADII = [1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 15, 18, 21, 24, 27, 30, 34, 38, 43, 50, 60, 75];
export const SETUP_IDS = ["simulation", "explorer"] as const;
export const STRATEGIES = ["carve", "lean", "step", "step2"] as const;
export const ARC = Math.PI / 4;
export type SurfaceKind = "flat" | "plane-on" | "plane-off" | "cone";
export const SURFACES: SurfaceKind[] = ["flat", "plane-on", "plane-off", "cone"];

export interface ArcResult {
  setup: string; surface: SurfaceKind; strategy: string; speed: number; radius: number;
  pass: boolean; why: string; yawRate: number; seconds: number;
  meanErr: number; worstErr: number; skidShare: number; pushes: number;
  entrySpeed: number; meanSpeed: number; exitSpeed: number; meanTilt: number; maxFootTurn: number;
}

/** The circle, its turning sense (+1 left, −1 right) and the surface under it. */
function course(kind: SurfaceKind, R: number): { cx: number; cy: number; sense: number; surface?: Surface } {
  const tb = Math.tan(BANK);
  switch (kind) {
    case "flat": return { cx: 0, cy: -R, sense: -1 };
    case "plane-on": return { cx: 0, cy: -R, sense: -1, surface: planeSurface(0, tb) };
    case "plane-off": return { cx: 0, cy: R, sense: 1, surface: planeSurface(0, tb) };
    case "cone": return { cx: 0, cy: -R, sense: -1, surface: bankedTurnSurface({ x: 0, y: -R }, BANK) };
  }
}

const hyp = (x: number, y: number): number => Math.sqrt(x * x + y * y);

/** One quarter-turn attempt. */
export function arc(setup: string, kind: SurfaceKind, strategy: string, v: number, R: number): ArcResult {
  const p: Params = downhillParams(setupParams(setup as never));
  const { cx, cy, sense, surface } = course(kind, R);
  const g = p.gravity;
  // Feedforward lean for the circle at this point and speed (the pilot sees the ice).
  const ff = (s: SkaterState, speed: number, radius = R): number => {
    const rx = s.pos.x - cx, ry = s.pos.y - cy, d = hyp(rx, ry) || 1e-9, nx = -rx / d, ny = -ry / d;
    let help = 0, aN = g;
    if (surface) {
      const G = surface.gradient(s.pos), N = Math.sqrt(1 + G.x * G.x + G.y * G.y);
      help = (-g * G.x / N) * nx + (-g * G.y / N) * ny;
      const sp = hyp(s.vel.x, s.vel.y), dir = sp > 1e-6 ? { x: s.vel.x / sp, y: s.vel.y / sp } : s.heading;
      aN = g / N + speed * speed * surface.normalCurvature(s.pos, dir);
    }
    return Math.atan2(speed * speed / radius - help, Math.max(aN, 0.1));
  };
  const s = createState(p, v, 0);
  s.lean = s.tiltCmd = sense * Math.min(ff(s, v), p.maxLean * 0.9);   // initial condition only
  const ticksMax = Math.ceil((2 * ARC * R / v + 1.5) / SIM_DT);
  let turned = 0, errSum = 0, worst = 0, n = 0, skid = 0, pushes = 0;
  let tiltSum = 0, maxFoot = 0, why = "time", t = 0, spSum = 0, aLat = 0;
  let prevVel = { ...s.vel }, vS = { ...s.vel }, turnH = 0, turnT = 0;
  let prevH = Math.atan2(s.heading.y, s.heading.x), prevT = Math.atan2(vS.y, vS.x);
  const wrap = (a: number) => a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a;
  const carveMin = p.rocker / Math.sin(p.maxTilt);
  for (let k = 0; k < ticksMax; k++) {
    const sp = hyp(s.vel.x, s.vel.y);
    const rx = s.pos.x - cx, ry = s.pos.y - cy, d = hyp(rx, ry) || 1e-9;
    // Tangent for this sense; "out" is the travel's angle away from the centre.
    const tx = sense > 0 ? -ry / d : ry / d, ty = sense > 0 ? rx / d : -rx / d;
    const dx = sp > 1e-6 ? s.vel.x / sp : s.heading.x, dy = sp > 1e-6 ? s.vel.y / sp : s.heading.y;
    const out = Math.atan2(dx * rx / d + dy * ry / d, dx * tx + dy * ty);
    const errR = (d - R) / R;
    const fb = Math.max(-0.15, Math.min(0.15, 0.5 * errR + 0.4 * out));
    const spF = Math.max(sp, 0.3);
    // The lean the turn being made balances: measured inward acceleration less gravity's help, over the normal load.
    let help = 0, aN = g;
    if (surface) {
      const G = surface.gradient(s.pos), N = Math.sqrt(1 + G.x * G.x + G.y * G.y);
      help = (-g * G.x / N) * (-sense * dy) + (-g * G.y / N) * (sense * dx);
      aN = g / N + sp * sp * surface.normalCurvature(s.pos, { x: dx, y: dy });
    }
    const leanMade = Math.atan2(aLat - help, Math.max(aN, 0.1));
    const cap = R >= carveMin ? ff(s, spF) + 0.15 : Math.min(ff(s, spF), Math.max(ff(s, spF, carveMin), leanMade)) + 0.05;
    const phi = Math.max(-p.maxLean * 0.98, Math.min(p.maxLean * 0.98, cap, ff(s, spF) + fb));
    const input: SkatingInput = { ...NEUTRAL_INPUT, lean: sense * phi / p.maxLean, knee: 0.6, weight: 0.5 };
    if (strategy !== "lean") {
      const u = Math.max(0, Math.min(1, 0.3 + 1.5 * errR + 0.8 * out));
      input.toeOutSplit = -sense * u;              // both blades turned toward the turn
      if (strategy === "step") input.weight = sense > 0 ? 0 : 1;   // on the inside foot
      if (u > maxFoot) maxFoot = u;
    }
    const tapNow = strategy !== "carve" && sp < v * 0.97 && (k % 72) < 6;   // a fresh press every 0.6 s while under speed
    input.push = tapNow;
    if (tapNow && k % 72 === 0) pushes++;
    step(s, input, p, SIM_DT, [], undefined, surface);
    t += SIM_DT;
    if (s.fallen) { why = `fall: ${FALL_NAME[s.fallReason]}`; break; }
    const h = Math.atan2(s.heading.y, s.heading.x);
    turnH += sense * wrap(h - prevH); prevH = h;
    vS = { x: 0.95 * vS.x + 0.05 * s.vel.x, y: 0.95 * vS.y + 0.05 * s.vel.y };
    const tr = Math.atan2(vS.y, vS.x);
    turnT += sense * wrap(tr - prevT); prevT = tr;
    turned = Math.min(turnH, turnT);
    // Inward (toward the turn) acceleration of the body, smoothed over ~0.25 s.
    const ax = (s.vel.x - prevVel.x) / SIM_DT, ay = (s.vel.y - prevVel.y) / SIM_DT;
    prevVel = { ...s.vel };
    aLat = 0.97 * aLat + 0.03 * (ax * (-sense * dy) + ay * (sense * dx));
    const e = Math.abs(hyp(s.pos.x - cx, s.pos.y - cy) - R) / R;
    errSum += e; n++; if (e > worst) worst = e;
    if (s.blade.some((b) => b.regime === REGIME.Skid)) skid++;
    tiltSum += Math.abs(s.blade[s.supportFoot].tilt);
    spSum += hyp(s.vel.x, s.vel.y);
    if (turned >= ARC) { why = "done"; break; }
  }
  const meanErr = n ? errSum / n : 1;
  const pass = why === "done" && meanErr <= 0.10 && worst <= 0.25;
  if (why === "done" && !pass) why = meanErr > 0.10 ? "off the line (mean)" : "off the line (worst)";
  return {
    setup, surface: kind, strategy, speed: v, radius: R, pass, why,
    yawRate: why === "time" || why.startsWith("fall") ? 0 : ARC / t, seconds: t,
    meanErr, worstErr: worst, skidShare: n ? skid / n : 0, pushes,
    entrySpeed: v, meanSpeed: n ? spSum / n : 0, exitSpeed: hyp(s.vel.x, s.vel.y), meanTilt: n ? tiltSum / n / DEG : 0, maxFootTurn: maxFoot,
  };
}

export interface EnvelopeRow {
  setup: string; surface: SurfaceKind; speed: number;
  minRadius: number | null; yawRate: number; strategy: string | null; regime: string;
  skidShare: number; pushes: number; meanTilt: number; meanSpeed: number; exitSpeed: number;
  /** The tightest radius each kind of steering held on its own (null: none in the grid). */
  carveMin: number | null; crossMin: number | null; feetMin: number | null;
}

/**
 * The regime of the tightest passing turn, by what made it: the slope sliding
 * a flat blade downhill (not steering), feet turned with the blades skidding
 * (bounded skid-steer) or gripping (step turns), an edge skidding, or an edge
 * carving, with or without crossovers.
 */
export function regimeOf(best: ArcResult): string {
  if (best.surface !== "flat" && best.meanTilt < 2 && best.skidShare >= 0.9) return "slope slide";
  if (best.strategy === "step" || best.strategy === "step2") return best.skidShare >= 0.3 ? "skid-steer (feet)" : "step";
  if (best.skidShare >= 0.05) return "skid-steer (edge)";
  return best.pushes > 0 ? "carve+crossover" : "carve";
}

export function envelope(): { rows: EnvelopeRow[]; arcs: ArcResult[] } {
  const rows: EnvelopeRow[] = [], arcs: ArcResult[] = [];
  for (const setup of SETUP_IDS) for (const kind of SURFACES) for (const v of SPEEDS) {
    let best: ArcResult | undefined;
    const first: Record<string, number | null> = {};
    for (const strategy of STRATEGIES) {
      first[strategy] = null;
      for (const R of RADII) {
        const r = arc(setup, kind, strategy, v, R);
        arcs.push(r);
        if (r.pass) {
          first[strategy] = R;
          if (!best || r.radius < best.radius || (r.radius === best.radius && r.yawRate > best.yawRate)) best = r;
          break;   // the smallest radius this strategy holds at this speed
        }
      }
    }
    const minOf = (...xs: (number | null)[]) => { const ok = xs.filter((x): x is number => x !== null); return ok.length ? Math.min(...ok) : null; };
    const per = { carveMin: first.carve, crossMin: first.lean, feetMin: minOf(first.step, first.step2) };
    rows.push(best ? {
      setup, surface: kind, speed: v, minRadius: best.radius, yawRate: best.yawRate, strategy: best.strategy,
      regime: regimeOf(best), skidShare: best.skidShare, pushes: best.pushes, meanTilt: best.meanTilt,
      meanSpeed: best.meanSpeed, exitSpeed: best.exitSpeed, ...per,
    } : {
      setup, surface: kind, speed: v, minRadius: null, yawRate: 0, strategy: null, regime: "none",
      skidShare: 0, pushes: 0, meanTilt: 0, meanSpeed: 0, exitSpeed: 0, ...per,
    });
  }
  return { rows, arcs };
}

export interface LaunchResult {
  setup: string; grade: number; heading: string; push: boolean; v1: number; v3: number; moved3: number; fall: string;
}

/**
 * Rest on a slope (owner condition on D2b approximation 3): down the fall line
 * at Act I's 5° and 7°, and across a 7.4° bank, from exact rest, with no input
 * and with an explicit push (one fresh press, held 0.1 s).
 */
export function launch(): LaunchResult[] {
  const out: LaunchResult[] = [];
  for (const setup of SETUP_IDS) {
    const p = downhillParams(setupParams(setup as never));
    const cases: [number, string, Surface][] = [
      [5, "down the fall line", planeSurface(-Math.tan(5 * DEG), 0)],
      [7, "down the fall line", planeSurface(-Math.tan(7 * DEG), 0)],
      [7.4, "across the slope", planeSurface(0, Math.tan(7.4 * DEG))],
    ];
    for (const [grade, heading, surface] of cases) for (const push of [false, true]) {
      const s = createState(p, 0, 0);
      let v1 = 0, fall = "";
      for (let k = 0; k < 3 * 120; k++) {
        step(s, { ...NEUTRAL_INPUT, knee: 0.6, weight: 0.5, push: push && k < 12 }, p, SIM_DT, [], undefined, surface);
        if (k === 119) v1 = hyp(s.vel.x, s.vel.y);
        if (s.fallen && !fall) fall = FALL_NAME[s.fallReason];
      }
      out.push({ setup, grade, heading, push, v1, v3: hyp(s.vel.x, s.vel.y), moved3: hyp(s.pos.x, s.pos.y), fall: fall || "none" });
    }
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { rows, arcs } = envelope();
  const launches = launch();
  const f = (x: number, d = 2) => x.toFixed(d);
  for (const setup of SETUP_IDS) {
    console.log(`\n## ${setup}+race (rocker ${downhillParams(setupParams(setup)).rocker} m)`);
    console.log("surface    v m/s  mean v  R_min m  yaw °/s  regime              via    skid  push  tilt°   carve  +cross   feet");
    for (const r of rows.filter((x) => x.setup === setup)) {
      console.log(`${r.surface.padEnd(10)} ${String(r.speed).padStart(5)}  ${f(r.meanSpeed, 1).padStart(6)}  ${String(r.minRadius ?? "—").padStart(7)}  ${f(r.yawRate / DEG, 1).padStart(7)}  ${r.regime.padEnd(18)}  ${String(r.strategy ?? "—").padEnd(5)}  ${f(r.skidShare).padStart(4)}  ${String(r.pushes).padStart(4)}  ${f(r.meanTilt, 1).padStart(5)}  ${String(r.carveMin ?? "—").padStart(6)}  ${String(r.crossMin ?? "—").padStart(6)}  ${String(r.feetMin ?? "—").padStart(5)}`);
    }
  }
  console.log("\n## Rest on a slope");
  for (const l of launches) console.log(`${l.setup.padEnd(10)} ${String(l.grade).padStart(4)}° ${l.heading.padEnd(20)} push ${String(l.push).padEnd(5)} v@1s ${f(l.v1)} v@3s ${f(l.v3)} moved ${f(l.moved3)} m fall ${l.fall}`);
  const j = process.argv.indexOf("--json");
  if (j > 0) writeFileSync(process.argv[j + 1], JSON.stringify({ rows, launches, arcs }, null, 1));
}

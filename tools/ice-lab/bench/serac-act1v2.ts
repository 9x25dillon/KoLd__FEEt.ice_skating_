// tools/ice-lab/bench/serac-act1v2.ts — Act I v2: generate, run the pre-lock turning audit, print the lock request.
//
//   node bench/serac-act1v2.ts                 turn list, audits, gates (a), (b), (d)
//   node bench/serac-act1v2.ts --diagnostics   also the pump-through and quiet-window sweeps
//   node bench/serac-act1v2.ts --write         write game/tracks/serac-act1-v2.json (refused if
//                                              a different file is already there: regenerate, never edit)
//
// Every number is measured in the sim or computed from named, sourced limits;
// the provenance of each limit is printed beside it.

import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { asin, atan2, sin } from "../sim/math.ts";
import { setupParams } from "../game/setups.ts";
import { downhillParams } from "../game/serac.ts";
import { ACT1V2, act1Surface, balancedBank, generateAct1v2 } from "../game/serac-act1v2.ts";
import type { Generated2 } from "../game/serac-act1v2.ts";
import { pilotRun } from "../game/serac-pilot.ts";
import type { PilotLine, PilotMode, PilotRun } from "../game/serac-pilot.ts";

export const ACT1V2_SEED = 1;
export const PILOT_SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
export const ACT1V2_FILE = join(dirname(fileURLToPath(import.meta.url)), "..", "game", "tracks", "serac-act1-v2.json");
const DEG = Math.PI / 180;

export const pilotLine = (gen: Generated2): PilotLine => ({
  samples: gen.dense.filter((_, i) => i % 5 === 0), spacing: 0.05, turns: gen.track.turns, length: ACT1V2.approved.length,
});

export interface TurnAudit {
  index: number;
  entryMin: number; entryMedian: number; minSpeed: number;
  skidTicks: number; maxLineError: number; maxDemand: number; maxTilt: number; overValidatedShare: number;
}

export interface Act1V2Audit {
  gen: Generated2; json: string; fileSha256: string;
  runs: PilotRun[];
  turns: TurnAudit[];
  /** Owner v2 requirements and the locked envelope; empty means met. */
  problems: string[];
  gateD: { limit: number; rows: Array<{ index: number; radius: number; radiusH: number; margin: number }> };
  gateB: Array<{ index: number; bank: number; phiEntry: number; bankBalancedEntry: number; tauFlat: number; maxTilt: number; overValidatedShare: number }>;
  gateA: Array<{ index: number; maxDemand: number; margin: number }>;
}

/** The owner's v2 entry floor for a turn, and the problem if the slowest measured entry misses it. */
export function entryProblem(index: number, slowest: number): string | null {
  const need = index === 0 ? ACT1V2.ownerV2.turn0Entry : ACT1V2.ownerV2.laterEntry;
  return slowest >= need ? null : `turn ${index}: measured turning entry ${slowest.toFixed(2)} m/s < ${need}`;
}

const median = (xs: number[]) => { const a = [...xs].sort((p, q) => p - q), m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };

export function act1v2Audit(seed = ACT1V2_SEED, pilotSeeds = PILOT_SEEDS): Act1V2Audit {
  const gen = generateAct1v2(seed);
  const { track } = gen;
  const json = JSON.stringify(track);
  const fileSha256 = createHash("sha256").update(json + "\n").digest("hex");
  const line = pilotLine(gen), surface = act1Surface();
  const runs: PilotRun[] = [];
  for (const setup of ["simulation", "explorer"] as const) for (const mode of ["glide", "pump"] as PilotMode[]) for (const ps of pilotSeeds) {
    runs.push(pilotRun(line, surface, setup, mode, ps, ACT1V2.approved.cap));
  }
  const turns: TurnAudit[] = track.turns.map((t) => {
    const st = runs.map((r) => r.turns[t.index]);
    return {
      index: t.index,
      entryMin: Math.min(...st.map((x) => x.entrySpeed)), entryMedian: median(st.map((x) => x.entrySpeed)),
      minSpeed: Math.min(...st.map((x) => x.minSpeed)),
      skidTicks: st.reduce((a, x) => a + x.skidTicks, 0),
      maxLineError: Math.max(...st.map((x) => x.maxLineError)),
      maxDemand: Math.max(...st.map((x) => x.maxDemand)),
      maxTilt: Math.max(...st.map((x) => x.maxTilt)),
      overValidatedShare: Math.max(...st.map((x) => x.overValidatedShare)),
    };
  });
  const A = ACT1V2.approved, P = ACT1V2.ownerProvisional, V2 = ACT1V2.ownerV2;
  const problems: string[] = [];
  for (const r of runs) if (!r.finished) problems.push(`${r.setup} ${r.mode} seed ${r.seed}: ${r.why}`);
  for (const t of turns) {
    const entry = entryProblem(t.index, t.entryMin);
    if (entry) problems.push(entry);
    if (t.skidTicks > 0) problems.push(`turn ${t.index}: ${t.skidTicks} skid ticks (no skid feature is tagged)`);
  }
  const t0 = track.turns[0];
  if (!t0 || !(t0.radius > A.rMin && t0.radius >= V2.turn0Radius[0] && t0.radius <= V2.turn0Radius[1])) problems.push(`turn 0 radius ${t0?.radius} outside 32–35 m`);
  if (track.turn0At > P.launchStraightMax) problems.push(`launch straight ${track.turn0At} m > ${P.launchStraightMax}`);
  for (const t of track.turns) {
    if (t.radius < A.rMin || t.radius > A.rMax || t.radiusH < A.rMin || t.radiusH > A.rMax) problems.push(`turn ${t.index}: radius ${t.radius} (horizontal ${t.radiusH.toFixed(2)}) outside [30, 43]`);
    if (t.bank < 0 || t.bank > A.bankMax) problems.push(`turn ${t.index}: bank ${t.bank}°`);
    if (t.from < track.launchAt) problems.push(`turn ${t.index} before the launch point`);
  }
  for (const smp of track.lut) {
    if (smp.s < track.turn0At && smp.kappa !== 0) problems.push(`curvature at s ${smp.s} inside the launch straight`);
    if (Math.abs(Math.atan2(smp.hy, smp.hx)) > P.headingMax * DEG + 1e-9) problems.push(`heading past 30° at s ${smp.s}`);
  }
  // Gate (d): ρ / sin(48°), the race rocker (D0) over the rig-validated tilt ceiling (D3); every bank is 0°, so no unrolling.
  const limit = A.rocker / sin(V2.validatedTilt * DEG);
  const gateD = { limit, rows: track.turns.map((t) => ({ index: t.index, radius: t.radius, radiusH: t.radiusH, margin: Math.min(t.radius, t.radiusH) - limit })) };
  for (const r of gateD.rows) if (r.margin < 0) problems.push(`gate (d): turn ${r.index} under the validated carve limit`);
  const g = downhillParams(setupParams("simulation")).gravity;
  const gateB = track.turns.map((t, i) => {
    const v = turns[i].entryMin;
    return {
      index: t.index, bank: t.bank,
      phiEntry: atan2(v * v, g * t.radius) / DEG,
      bankBalancedEntry: balancedBank(v, t.radius, A.rocker, g) / DEG,
      tauFlat: asin(A.rocker / t.radius) / DEG,
      maxTilt: turns[i].maxTilt, overValidatedShare: turns[i].overValidatedShare,
    };
  });
  const gateA = turns.map((t) => ({ index: t.index, maxDemand: t.maxDemand, margin: 1 - t.maxDemand }));
  for (const a of gateA) if (a.margin <= 0) problems.push(`gate (a): turn ${a.index} demand ${a.maxDemand.toFixed(2)} ≥ 1`);
  return { gen, json, fileSha256, runs, turns, problems, gateD, gateB, gateA };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const au = act1v2Audit();
  const { track } = au.gen;
  const f = (x: number, d = 1) => x.toFixed(d);
  console.log(`Act I ${track.version}: seed ${track.seed}, ${track.generator}, ${track.schema}, locked:${track.locked}`);
  console.log(`constraint hash ${track.constraintHash}`);
  console.log(`file sha256     ${au.fileSha256}`);
  console.log(`launch point ${track.launchAt} m; turn 0 starts ${track.turn0At} m (straight glide ≥ ${ACT1V2.generator.turn0EntryTarget} m/s there); ${track.turns.length} turns`);
  console.log(`end: s ${f(track.end.s, 2)} m, fall line ${f(track.end.x, 2)} m, lateral ${f(track.end.y, 2)} m, drop ${f(track.end.drop, 2)} m, heading ${f(track.end.heading, 1)}°, grade ${f(track.end.grade, 2)}°`);
  console.log(`\nturning audit: ${au.runs.length} runs (Simulation, Explorer × glide, pump × pilot seeds ${PILOT_SEEDS.join(",")}); finished ${au.runs.filter((r) => r.finished).length}`);
  console.log("#  side   radius (horiz)  turn°  from → to m      length  entry min/med m/s  min m/s  skid  line err m  demand  tilt max°  >48°   bank°");
  for (const t of track.turns) {
    const a = au.turns[t.index];
    console.log(`${t.index}  ${t.side.padEnd(5)}  ${f(t.radius).padStart(5)} (${f(t.radiusH, 2)})  ${String(t.degrees).padStart(5)}  ${f(t.from, 2).padStart(6)} → ${f(t.to, 2).padStart(6)}  ${f(t.arcLength, 2).padStart(6)}  ${f(a.entryMin, 2).padStart(6)} / ${f(a.entryMedian, 2).padStart(5)}  ${f(a.minSpeed, 2).padStart(7)}  ${String(a.skidTicks).padStart(4)}  ${f(a.maxLineError, 2).padStart(10)}  ${f(a.maxDemand, 2).padStart(6)}  ${f(a.maxTilt).padStart(9)}  ${f(100 * a.overValidatedShare, 0).padStart(3)}%  ${f(t.bank, 2).padStart(6)}`);
  }
  const out = au.runs.reduce((a, r) => a + r.skidOutside, 0), outPump = au.runs.filter((r) => r.mode === "pump").reduce((a, r) => a + r.skidOutside, 0);
  console.log(`skid ticks on straights: ${out} in all (${outPump} in pumping runs, the stroke-recovery scrape; ${out - outPump} gliding)`);
  console.log(`\ngate (d): limit ρ / sin(48°) = ${f(au.gateD.limit, 2)} m  [ρ = ${ACT1V2.approved.rocker} m race rocker, D0; 48° rig-validated tilt ceiling, D3 §6.9; banks 0°, no unrolling]`);
  for (const r of au.gateD.rows) console.log(`  turn ${r.index}: ${f(r.radius)} m (horizontal ${f(r.radiusH, 2)}), margin ${f(r.margin, 2)} m`);
  console.log(`gate (b): built bank vs local speed  [D2b balance; τ = asin(ρ / r) the flat-ice carve tilt; measured tilt from the audit]`);
  for (const b of au.gateB) console.log(`  turn ${b.index}: built ${f(b.bank, 2)}°, at the slowest measured entry φ ${f(b.phiEntry)}° balanced bank ${f(b.bankBalancedEntry)}°, τ ${f(b.tauFlat)}°, measured tilt max ${f(b.maxTilt)}° (${f(100 * b.overValidatedShare, 0)}% of the turn past 48° at worst)`);
  console.log(`gate (a): grip margin = 1 − max demandRatio over all runs  [sim BladeState.demandRatio, needed / capacity; analytic onset at the cap, flat r 30–44: 27.9–28.1 m/s, 1.55×, §6.8]`);
  for (const a of au.gateA) console.log(`  turn ${a.index}: max demand ${f(a.maxDemand, 3)}, margin ${f(100 * a.margin, 0)}%`);
  console.log(`\nrequirements (owner v2 + locked envelope): ${au.problems.length ? au.problems.length + " problem(s)\n  " + au.problems.slice(0, 30).join("\n  ") : "met"}`);
  if (process.argv.includes("--diagnostics")) {
    const line = pilotLine(au.gen), surface = act1Surface();
    for (const q of [0, 1, 2, 3, 4]) for (const setup of ["simulation", "explorer"] as const) {
      const rs = [1, 2, 3, 4, 5].map((ps) => pilotRun(line, surface, setup, "pump", ps, ACT1V2.approved.cap, q));
      console.log(`diag quiet ${q} s ${setup} pump: finished ${rs.filter((r) => r.finished).length}/5, turn skid ${rs.reduce((a, r) => a + r.turns.reduce((b, t) => b + t.skidTicks, 0), 0)}`);
    }
    for (const setup of ["simulation", "explorer"] as const) {
      const rs = [1, 2, 3, 4, 5].map((ps) => pilotRun(line, surface, setup, "pump-through", ps, ACT1V2.approved.cap));
      console.log(`diag pump-through ${setup}: finished ${rs.filter((r) => r.finished).length}/5, turn skid ${rs.reduce((a, r) => a + r.turns.reduce((b, t) => b + t.skidTicks, 0), 0)}; ${rs.filter((r) => !r.finished).map((r) => r.why).join("; ")}`);
    }
  }
  if (process.argv.includes("--write")) {
    if (existsSync(ACT1V2_FILE) && readFileSync(ACT1V2_FILE, "utf8") !== au.json + "\n") {
      console.error(`refused: ${ACT1V2_FILE} exists and differs; regenerate under a new version, never overwrite`);
      process.exitCode = 2;
    } else {
      writeFileSync(ACT1V2_FILE, au.json + "\n");
      console.log(`wrote ${ACT1V2_FILE}`);
    }
  }
}

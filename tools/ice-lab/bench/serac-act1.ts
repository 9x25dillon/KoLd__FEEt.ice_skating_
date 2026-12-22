// tools/ice-lab/bench/serac-act1.ts — generate Act I v1 and audit it (D1).
//
//   node bench/serac-act1.ts            print the turn list and the audits
//
// --write is withdrawn (containment, 2026-12-22): game/tracks/serac-act1-v1.json
// is quarantined evidence, listed with its hash in game/serac-tracks.ts, and
// nothing rewrites it.
//
// The seed is recorded in the output and below; the same seed gives the same
// bytes (the speed profile is the deterministic sim). The audits:
//   envelope  the owner's locked D3/D1 band: every turn's radius in [30, 43] m,
//             no curvature before the launch point (≥ 10 m and the slowest
//             glide ≥ 5 m/s), every turn entered at ≥ 5 m/s gliding, no
//             radius anywhere under 30 m, bank in [0°, 10°];
//   gate (d)  every turn ≥ ρ / sin(tilt_max) or a tagged skid feature
//             (auditRadii, the T3 machinery, over the exact LUT);
//   gate (b)  the D2b balanced bank at the cap and at the glide entry, beside
//             the bank built.

import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ACT1, generateAct1 } from "../game/serac-act1.ts";
import { auditRadii } from "../game/serac-corridor.ts";
import { setupParams } from "../game/setups.ts";
import { downhillParams, RACE_ROCKER } from "../game/serac.ts";

export const ACT1_SEED = 1;
export const ACT1_FILE = join(dirname(fileURLToPath(import.meta.url)), "..", "game", "tracks", "serac-act1-v1.json");

export function act1Audit() {
  const gen = generateAct1(ACT1_SEED);
  const { track } = gen;
  const p = downhillParams(setupParams("simulation"));
  const json = JSON.stringify(track);
  const digest = createHash("sha256").update(json).digest("hex");
  const problems: string[] = [];
  for (const t of track.turns) {
    if (t.radius < ACT1.rMin || t.radius > ACT1.rMax) problems.push(`turn ${t.index}: radius ${t.radius} outside [30, 43]`);
    if (t.from < track.launchAt) problems.push(`turn ${t.index}: starts at ${t.from.toFixed(2)} m, before the launch point ${track.launchAt}`);
    if (t.entryGlide < ACT1.launchSpeed) problems.push(`turn ${t.index}: glide entry ${t.entryGlide.toFixed(2)} m/s < 5`);
    if (t.bank < 0 || t.bank > 10) problems.push(`turn ${t.index}: bank ${t.bank}° outside [0, 10]`);
  }
  for (const smp of track.lut) {
    const r = Math.abs(smp.kappa) > 1e-12 ? 1 / Math.abs(smp.kappa) : Infinity;
    if (r < ACT1.rMin - 1e-9) problems.push(`s ${smp.s}: radius ${r.toFixed(3)} under 30 m`);
    if (smp.s < track.launchAt && smp.kappa !== 0) problems.push(`s ${smp.s}: curvature inside the launch stretch`);
  }
  const gateD = auditRadii(gen.corridor, [{ name: "Act I", from: 0, to: ACT1.length }], RACE_ROCKER, p.maxTilt);
  return { gen, track, json, digest, problems, gateD };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { gen, track, json, digest, problems, gateD } = act1Audit();
  const f = (x: number, d = 1) => x.toFixed(d);
  console.log(`Act I ${track.version}: seed ${track.seed}, ${track.generator}, sha256 ${digest.slice(0, 16)}…, ${track.lut.length} LUT samples`);
  console.log(`launch point ${track.launchAt} m (≥ 10 m and the slowest glide ≥ 5 m/s); ${track.turns.length} turns; spirals ≤ ${track.params.spiral} m`);
  console.log(`Catmull-Rom at ${track.splineCheck.controlSpacing} m, worst radius deviation: line-and-arc ${f(track.splineCheck.lineArcWorst * 100, 2)}%, clothoid ${f(track.splineCheck.clothoidWorst * 100, 2)}% (rule ≤ 0.5%) → ${track.representation}, exact LUT`);
  console.log("\n#  side   radius  turn°  from m   to m  length m  entry glide/pump m/s  bank built°  balanced @cap° @glide°  lean°");
  for (const t of track.turns) {
    console.log(`${t.index}  ${t.side.padEnd(5)}  ${f(t.radius).padStart(6)}  ${String(t.degrees).padStart(5)}  ${f(t.from, 2).padStart(6)}  ${f(t.to, 2).padStart(6)}  ${f(t.arcLength, 2).padStart(8)}  ${f(t.entryGlide, 2).padStart(9)} / ${f(t.entryPump, 2).padStart(5)}  ${f(t.bank, 2).padStart(11)}  ${f(t.bankAtCap, 2).padStart(13)} ${f(t.bankAtGlide, 2).padStart(7)}  ${f(t.lean).padStart(5)}`);
  }
  for (const a of gateD) console.log(`\ngate (d) ${a.act}: tightest ${f(a.minRadius, 2)} m at s ${a.at} m, carve limit ρ/sin(tilt_max) ${f(a.carveLimit, 2)} m, violations ${a.violations.length}`);
  console.log(`envelope audit: ${problems.length ? problems.length + " problem(s)\n  " + problems.slice(0, 20).join("\n  ") : "pass"}`);
  const last = track.lut[track.lut.length - 1];
  console.log(`end: s ${f(last.s, 2)} m, drop ${f(-last.z, 2)} m, lateral ${f(last.y, 2)} m, heading ${f(Math.atan2(last.hy, last.hx) * 180 / Math.PI, 2)}°`);
  if (process.argv.includes("--write")) {
    console.error(`refused: ${ACT1_FILE} is quarantined evidence (game/serac-tracks.ts); v1 is never rewritten`);
    process.exitCode = 2;
  }
  void gen;
}

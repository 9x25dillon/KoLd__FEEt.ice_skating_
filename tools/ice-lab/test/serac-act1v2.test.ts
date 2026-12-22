// Act I v2 (owner response 2026-12-22): regenerated, not edited; deterministic
// on every Node build; inside the locked envelope and the owner's v2 margins
// as the closed-loop turning audit measures them; gates (a), (b), (d) from
// sourced limits. Unlocked until the owner locks it.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ACT1V2, act1Surface, balancedBank, centreline, constraintHash, design, generateAct1v2 } from "../game/serac-act1v2.ts";
import { validateSurface } from "../sim/surface.ts";
import { asin, atan2, cos, sin, tan } from "../sim/math.ts";
import { raceTrack, TRACKS } from "../game/serac-tracks.ts";
import { createHash } from "node:crypto";
import { act1v2Audit, ACT1V2_FILE, ACT1V2_SEED, entryProblem, pilotLine } from "../bench/serac-act1v2.ts";
import { PILOT, pilotRun, REFERENCE_BOT } from "../game/serac-pilot.ts";

const DEG = Math.PI / 180;
const audit = act1v2Audit(ACT1V2_SEED, [1, 2, 3, 4, 5]);
const { track } = audit.gen;

test("the committed v2 is exactly what seed 1 generates, and the registry locks those bytes", () => {
  assert.equal(readFileSync(ACT1V2_FILE, "utf8"), audit.json + "\n");
  assert.equal(TRACKS["serac-act1-v2"].sha256, audit.fileSha256);
  assert.equal(audit.fileSha256, "187ecf4f197bc6546f061151afc6bc9573e70864ecefbd2e13952e504bf4be1b", "the owner locked this hash");
  assert.equal(track.locked, false, "generated before the lock; the registry carries it");
  assert.equal(TRACKS["serac-act1-v2"].locked, true);
  assert.equal(JSON.stringify(raceTrack("serac-act1-v2")), audit.json);
  assert.equal(track.constraintHash, constraintHash());
  assert.equal(track.seed, ACT1V2_SEED);
});

test("the generator and the pilot call no libm: v2 must regenerate on every Node build", () => {
  for (const f of ["../game/serac-act1v2.ts", "../game/serac-pilot.ts"]) {
    const src = readFileSync(new URL(f, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    assert.deepEqual(src.match(/Math\.(sin|cos|tan|asin|acos|atan2?|exp|expm1|log1p|log2|log10|log|pow|hypot|cbrt|sinh|cosh|tanh)\b/g) ?? [], [], f);
    assert.ok(!/\*\*/.test(src), `${f}: ** is pow`);
  }
});

test("the pre-lock turning audit meets the owner's v2 margins: turn 0 ≥ 6 m/s, later ≥ 5.5, no skid, no fall", () => {
  assert.deepEqual(audit.problems, []);
  assert.equal(audit.runs.length, 2 * 2 * 5);
  assert.ok(audit.runs.every((r) => r.finished));
  assert.ok(audit.turns[0].entryMin >= 6, `turn 0 ${audit.turns[0].entryMin}`);
  for (const t of audit.turns.slice(1)) assert.ok(t.entryMin >= 5.5, `turn ${t.index} ${t.entryMin}`);
  for (const t of audit.turns) assert.equal(t.skidTicks, 0, `turn ${t.index}`);
  const t0 = track.turns[0];
  assert.ok(t0.radius >= 32 && t0.radius <= 35, `turn 0 radius ${t0.radius}`);
  assert.ok(track.turn0At > track.launchAt && track.turn0At <= 40);
});

test("the locked envelope holds on the ice and in plan: radii 30–43 m, banks 0–10°, line within 30° of the fall line", () => {
  for (const t of track.turns) {
    for (const r of [t.radius, t.radiusH]) assert.ok(r >= 30 && r <= 43, `turn ${t.index}: ${r}`);
    assert.ok(t.bank >= 0 && t.bank <= 10);
  }
  for (const smp of track.lut) {
    if (smp.s < track.turn0At) assert.equal(smp.kappa, 0, `curved at ${smp.s}`);
    assert.ok(Math.abs(smp.kappa) <= 1 / 30 + 1e-12);
    assert.ok(Math.abs(atan2(smp.hy, smp.hx)) <= 30 * DEG + 1e-9, `heading at ${smp.s}`);
  }
  assert.equal(track.lut[track.lut.length - 1].s, 250);
});

test("gate (d) uses the validated carve limit ρ / sin 48° = 29.6 m, not the 24.3 m of maxTilt", () => {
  assert.ok(Math.abs(audit.gateD.limit - 22 / Math.sin(48 * DEG)) < 1e-12);
  assert.ok(audit.gateD.limit > 29.5 && audit.gateD.limit < 29.7);
  for (const r of audit.gateD.rows) {
    assert.ok(r.margin > 0, `turn ${r.index}`);
    // The owner's conservative convention: the gate reads the smaller of the plan (horizontal) and surface radii.
    assert.equal(r.margin, Math.min(r.radius, r.radiusH) - audit.gateD.limit);
    assert.ok(r.radiusH < r.radius, `turn ${r.index}: on a slope the plan radius is the smaller`);
  }
});

test("gate (a): every turn keeps grip margin (the sim's demand ratio under 1 in every run)", () => {
  for (const a of audit.gateA) assert.ok(a.maxDemand < 1 && a.margin > 0, `turn ${a.index}: ${a.maxDemand}`);
});

test("banks solve the D2b balance with the sim's own trigonometry", () => {
  const g = 9.81, rho = 22;
  for (const [v, r] of [[18, 30], [18, 43], [24, 40], [12, 35]] as const) {
    const b = balancedBank(v, r, rho, g), tau = asin(rho * cos(b) / r);
    assert.ok(Math.abs(b - (atan2(v * v, g * r) - tau)) < 1e-12);
    const v2 = g * r * (tan(b) + tan(tau)) / (1 - tan(tau) * tan(b));
    assert.ok(Math.abs(v2 - v * v) < 1e-9 * v * v);
  }
});

test("the horizontal curvature beside each sample is the plan view's own: three plan points agree", () => {
  const d = design(1, 30.5), dense = centreline(d);
  // Plan x of fall-line position x, grade linear θ0 + θ' x: ∫ cos θ dx = (sin θ(x) − sin θ0) / θ'.
  const th0 = ACT1V2.approved.gradeFrom * DEG, thP = (ACT1V2.approved.gradeTo - ACT1V2.approved.gradeFrom) * DEG / 250;
  const plan = (k: number) => ({ x: (sin(th0 + thP * dense[k].x) - sin(th0)) / thP, y: dense[k].y });
  let checked = 0;
  for (const s of [36, 41, 95, 140, 195, 228]) {
    const i = Math.round(s / 0.01), h = 50;
    const a = plan(i - h), b = plan(i), c = plan(i + h);
    const ax = a.x - b.x, ay = a.y - b.y, cx = c.x - b.x, cy = c.y - b.y;
    const cross = ax * cy - ay * cx;
    const la = Math.sqrt(ax * ax + ay * ay), lc = Math.sqrt(cx * cx + cy * cy), lac = Math.sqrt((c.x - a.x) * (c.x - a.x) + (c.y - a.y) * (c.y - a.y));
    const k3 = -2 * cross / (la * lc * lac);
    if (dense[i - h].kappa !== dense[i + h].kappa) continue;      // inside a spiral the curvature itself moves over ±0.5 m
    checked++;
    assert.ok(Math.abs(k3 - dense[i].kappaH) < 1e-6, `s ${s}: three-point ${k3} vs ${dense[i].kappaH}`);
    if (dense[i].kappa !== 0) assert.ok(Math.abs(dense[i].kappaH) > Math.abs(dense[i].kappa), "the plan view tightens a turn on a slope");
  }
  assert.ok(checked >= 4, `${checked} points checked`);
});

test("the surface the audit skates is valid and its grade runs 5° → 7° down the fall line", () => {
  validateSurface(act1Surface(), [{ x: 20, y: 0 }, { x: 125, y: 30 }, { x: 230, y: -60 }]);
  assert.ok(Math.abs(Math.atan(-act1Surface().gradient({ x: 0, y: 0 }).x) - 5 * DEG) < 1e-12);
  assert.ok(Math.abs(-act1Surface().gradient({ x: 250, y: 0 }).x - tan(7 * DEG)) < 1e-15);
  void sin;
});

test("the constraint set is the owner's numbers, as given (2026-12-22)", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(ACT1V2.approved)), {
    length: 250, gradeFrom: 5, gradeTo: 7, fallLine: 250, widthFrom: 28, widthTo: 22,
    rMin: 30, rMax: 43, bankMax: 10, launchMin: 10, launchSpeed: 5, rocker: 22, cap: 18,
  });
  assert.deepEqual(JSON.parse(JSON.stringify(ACT1V2.ownerProvisional)), { turnDeg: [15, 35], straight: [12, 30], spiralMax: 8, headingMax: 30, launchStraightMax: 40 });
  assert.deepEqual(JSON.parse(JSON.stringify(ACT1V2.ownerV2)), { turn0Radius: [32, 35], turn0Entry: 6, laterEntry: 5.5, validatedTilt: 48 });
  for (const t of track.turns) {
    assert.ok(t.spiral <= 8 && t.spiral <= 0.5 * t.radius * t.degrees * DEG + 1e-12, `turn ${t.index} spiral ${t.spiral}`);
    assert.ok(t.degrees >= 15 && t.degrees <= 35);
  }
});

test("over ten seeds the generator never points the line more than 30° off the fall line", () => {
  for (let seed = 1; seed <= 10; seed++) {
    let psi = 0, worst = 0;
    for (const pc of design(seed, 30.5).pieces) { psi += (pc.k0 + pc.k1) / 2 * (pc.to - pc.from); worst = Math.max(worst, Math.abs(psi)); }
    assert.ok(worst <= 30 * DEG + 1e-9, `seed ${seed}: ${worst / DEG}°`);
  }
});

test("the entry floors are the owner's: 6 m/s into turn 0, 5.5 m/s into every other", () => {
  assert.equal(entryProblem(0, 6), null);
  assert.match(entryProblem(0, 5.99) ?? "", /turn 0/);
  assert.equal(entryProblem(3, 5.5), null);
  assert.match(entryProblem(3, 5.49) ?? "", /turn 3/);
});

test("the audit can see a skid and a fall: stroking through the turns (the diagnostic policy) shows both", () => {
  const line = pilotLine(audit.gen);
  const runs = [1, 2, 3].map((ps) => pilotRun(line, act1Surface(), "simulation", "pump-through", ps));
  assert.ok(runs.some((r) => r.turns.some((t) => t.skidTicks > 0)), "no turn skid seen");
  assert.ok(runs.some((r) => !r.finished && r.why.startsWith("fall")), "no fall seen");
});

test("reference bot v1 is frozen (owner ruling 4, 2026-12-22): its source is the locked instrument", () => {
  const src = readFileSync(new URL("../game/serac-pilot.ts", import.meta.url));
  assert.equal(createHash("sha256").update(src).digest("hex"), "aa37de49430ee0db2c7809b79a328120d0f4cfc51305041600d2e670b128656c",
    "game/serac-pilot.ts changed: reference bot v1 is frozen; a change is serac-reference-bot/2 and needs the owner's word");
  assert.equal(REFERENCE_BOT.id, "serac-reference-bot/1");
  assert.deepEqual({ ...PILOT }, { quietBefore: 3, lookahead: 0.4 });
  assert.equal(REFERENCE_BOT.quietBefore, 3);
  assert.equal(REFERENCE_BOT.lookahead, 0.4);
  assert.ok(Object.isFrozen(REFERENCE_BOT) && Object.isFrozen(PILOT));
});

test("a different seed is a different line: the seed is the whole of the randomness", () => {
  const other = generateAct1v2(2, audit.gen.profiles).track;
  assert.notEqual(JSON.stringify(other.pieces), JSON.stringify(track.pieces));
});

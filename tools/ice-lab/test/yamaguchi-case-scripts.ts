// The input scripts of the Yamaguchi & Sakurai 2025 validation cases, derived, not hand-tuned.
//
//   node test/yamaguchi-case-scripts.ts           check every case's script is what this derives
//   node test/yamaguchi-case-scripts.ts --write   write them into data/validation/cases/
//
// One entry per case: test/entries.test.ts's six jump entries (written before these
// cases existed, so no input was chosen for them). Only the takeoff's whip (carriage)
// differs, to turn the number of revolutions the case names: two for the five
// backward/forward double jumps, two and a half for the double axel. Air time is fixed
// by the lift at the release (sim/jump.ts), so the whip cannot move the observable
// these cases test. The whips were measured on the case body (46.9 kg, 1.55 m):
// loop 0.53 -> 2.005 rev, toeloop 0.55 -> 2.009, salchow 0.48 -> 1.999,
// flip 0.53 -> 2.015, lutz 0.71 -> 2.003 (the ! edge call the entry test expects),
// axel 0.63 -> 2.503; all clean, standing.
//
// That test mirrors the stick at every frame flip, as app/schemes.ts does for a
// player. A case script is fixed input, so the mirror is baked in: the entry is
// skated once, on the case's own preset and body, and its per-tick input
// run-length encoded into segments. The validator replays the segments and
// checks the result is the same run (fidelity-gate §3, determinism).

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { BOOT_PRESET, PRESETS, SIM_DT, SIM_HZ } from "../sim/params.ts";
import { createState, step } from "../sim/solver.ts";
import { NEUTRAL_INPUT } from "../sim/types.ts";
import type { SkatingInput } from "../sim/types.ts";
import { applyProfile, makeProfile } from "../sim/profile.ts";
import { JUMP_PHASE } from "../sim/jump.ts";

const CASES = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "data", "validation", "cases");

type Phase = { ticks: number; input: (k: number) => Partial<SkatingInput> };

// test/entries.test.ts's phases, copied unchanged.
const backXovers = (sec: number, lean = -0.3): Phase => ({ ticks: Math.round(sec * 120), input: () => ({ lean, weight: 0.5, knee: 0.9, push: true }) });
const settle = (sec: number, lean: number, weight: number): Phase => ({ ticks: Math.round(sec * 120), input: () => ({ lean, weight, knee: 0.45 }) });
const jump = (lean: number, weight: number, whip: number, opt: { toeAt?: number; turn?: boolean; mohawk?: boolean } = {}): Phase => ({
  ticks: 260,
  input: (k) => ({
    lean: k < 36 ? lean : 0,
    weight: opt.mohawk ? (k < 3 ? weight : k < 40 ? 1 - weight : 1) : k < 40 ? weight : 1,
    knee: k < 36 ? 0.95 : k < 39 ? 0 : 0.8,
    carriage: k <= 36 ? whip : 0,
    toe: opt.toeAt !== undefined && k === opt.toeAt,
    turn: (opt.turn ?? false) && k < 6,
  }),
});
const fwdXovers: Phase = { ticks: 300, input: () => ({ lean: 0.3, weight: 0.5, knee: 0.9, push: true }) };

// The entries as test/entries.test.ts skates them: initial speed and phases.
const ENTRIES = {
  loop:    { v0: -5, phases: (w: number) => [backXovers(3), settle(0.6, -0.3, 1), jump(-0.3, 1, w)] },
  toeloop: { v0: -5, phases: (w: number) => [backXovers(3), settle(0.6, -0.3, 1), jump(-0.3, 1, w, { toeAt: 34 })] },
  salchow: { v0: 5,  phases: (w: number) => [fwdXovers, settle(0.5, 0.3, 0), jump(0.3, 0, w, { turn: true })] },
  flip:    { v0: 5,  phases: (w: number) => [fwdXovers, settle(0.5, 0.3, 0), jump(0.3, 0, w, { turn: true, toeAt: 34 })] },
  lutz:    { v0: -5, phases: (w: number) => [backXovers(3, 0.3), settle(1, 0.15, 0), jump(0.15, 0, w, { toeAt: 34 })] },
  axel:    { v0: -5, phases: (w: number) => [backXovers(3), settle(0.5, -0.3, 1), jump(-0.3, 1, w, { mohawk: true, turn: true })] },
} as const;

type EntryName = keyof typeof ENTRIES;

/** The cases this file writes: the entry each skates and the whip that turns its revolutions. */
export const YAMAGUCHI_CASES: Record<string, { entry: EntryName; whip: number }> = {
  "air-time-double-axel-yamaguchi2025":    { entry: "axel",    whip: 0.63 },
  "air-time-double-loop-yamaguchi2025":    { entry: "loop",    whip: 0.53 },
  "air-time-double-salchow-yamaguchi2025": { entry: "salchow", whip: 0.48 },
  "air-time-double-lutz-yamaguchi2025":    { entry: "lutz",    whip: 0.71 },
  "air-time-double-flip-yamaguchi2025":    { entry: "flip",    whip: 0.53 },
  "air-time-double-toeloop-yamaguchi2025": { entry: "toeloop", whip: 0.55 },
};

type Segment = { seconds: number; input: Partial<SkatingInput> };

/** Skate the entry on one body, the stick mirrored at each flip; the input per tick, as applied. */
function skated(body: { massKg?: number; heightM?: number }, entry: EntryName, whip: number): SkatingInput[] {
  const p = applyProfile(PRESETS[BOOT_PRESET], makeProfile("case", body));
  p.movesMode = 1; p.jumpMode = 2;
  const e = ENTRIES[entry];
  const s = createState(p, e.v0, 0);
  const phases = e.phases(whip);
  const applied: SkatingInput[] = [];
  let flips = 0, sign = 1;
  for (const ph of phases) for (let k = 0; k < ph.ticks; k++) {
    if (s.flips !== flips) { flips = s.flips; sign = -sign; }
    const inp = ph.input(k);
    const air = s.jump.phase === JUMP_PHASE.Air;
    const full = { ...NEUTRAL_INPUT, ...inp, lean: air ? 0 : sign * (inp.lean ?? 0) };
    applied.push(full);
    step(s, full, p, SIM_DT, []);
  }
  return applied;
}

/** Run-length encode, keeping only the fields that differ from NEUTRAL_INPUT. */
function segments(applied: SkatingInput[]): Segment[] {
  const out: Segment[] = [];
  const key = (i: SkatingInput) => JSON.stringify(i);
  let from = 0;
  for (let k = 1; k <= applied.length; k++) {
    if (k < applied.length && key(applied[k]) === key(applied[from])) continue;
    const input: Record<string, unknown> = {};
    for (const [f, v] of Object.entries(applied[from])) {
      if ((NEUTRAL_INPUT as unknown as Record<string, unknown>)[f] !== v) input[f] = v === 0 ? 0 : v; // no -0 in JSON
    }
    const seconds = Number(((k - from) / SIM_HZ).toFixed(6));
    // The validator rounds seconds to whole ticks (validate.mjs expand): it must get these ticks back.
    if (Math.round(seconds * SIM_HZ) !== k - from) throw new Error(`a segment of ${k - from} ticks does not round-trip`);
    out.push({ seconds, input: input as Partial<SkatingInput> });
    from = k;
  }
  return out;
}

/** Each case against what this file derives; with `write`, a stale one is rewritten. */
export function checkCases(write = false): Array<{ id: string; state: "current" | "stale" | "written" }> {
  const out: Array<{ id: string; state: "current" | "stale" | "written" }> = [];
  for (const [id, { entry, whip }] of Object.entries(YAMAGUCHI_CASES)) {
    const file = join(CASES, `${id}.json`);
    const c = JSON.parse(readFileSync(file, "utf8"));
    const body = c.skater ? { massKg: c.skater.mass_kg, heightM: c.skater.height_m } : {};
    const script = segments(skated(body, entry, whip));
    const same = JSON.stringify(c.inputs?.script) === JSON.stringify(script) && c.inputs?.initial?.speed_ms === ENTRIES[entry].v0;
    if (same) { out.push({ id, state: "current" }); continue; }
    if (!write) { out.push({ id, state: "stale" }); continue; }
    c.inputs = { initial: { speed_ms: ENTRIES[entry].v0, lean_rad: 0 }, modes: { jumpMode: 2, movesMode: 1 }, script, clip: null };
    writeFileSync(file, JSON.stringify(c, null, 2) + "\n");
    out.push({ id, state: "written" });
  }
  return out;
}

if (import.meta.main) {
  const r = checkCases(process.argv.includes("--write"));
  for (const { id, state } of r) console.log(`${id}: ${state}`);
  if (r.some((x) => x.state === "stale")) process.exit(1);
}

// The libm guard (owner standing rule, 2026-12-22): "Test inputs must never be
// generated from Math.sin/cos/tan or any platform-approximated function. Exact
// arithmetic or sim/math.ts only. Extend the determinism guard to test input
// generation."
//
// Two halves. This file is the fast, static half: the wobble preload does
// what it says, the guard's TAP reading is right, the debt list names real
// tests, and no input is written with libm where a scan can see it. The slow,
// dynamic half is `node libm-guard.mjs` (CI, Node 26 job): the whole suite
// under a one-ulp libm shift either way, against test/libm-debt.json. It
// catches what a scan cannot: libm reaching an input through a variable.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
// @ts-expect-error: a plain .mjs script, no declarations
import { compareWithDebt, failingTests } from "../libm-guard.mjs";

const ROOT = new URL("../", import.meta.url);
const read = (rel: string) => readFileSync(new URL(rel, ROOT), "utf8");
const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
const LIBM = /\bMath\.(sin|cos|tan|asin|acos|atan2?|sinh|cosh|tanh|asinh|acosh|atanh|exp|expm1|log1p|log2|log10|log|pow|hypot|cbrt)\b/;

test("the wobble preload moves every libm result exactly one ulp, either way, and leaves sqrt alone", () => {
  const probe = "console.log(JSON.stringify([Math.sin(0.48), Math.atan2(1, 3), Math.hypot(3, 4), Math.sqrt(2), Math.sin(0)]))";
  const run = (dir: string | null) => {
    const r = spawnSync(process.execPath, dir === null ? ["-e", probe] : ["--import", "./test/libm-wobble.mjs", "-e", probe],
      { cwd: ROOT, env: { ...process.env, LIBM_WOBBLE: dir ?? "" }, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout) as number[];
  };
  const base = run(null), up = run("1"), down = run("-1");
  const bits = (x: number) => { const b = new DataView(new ArrayBuffer(8)); b.setFloat64(0, x); return b.getBigInt64(0); };
  for (const i of [0, 1, 2]) {
    assert.equal(bits(up[i]) - bits(base[i]), 1n, `index ${i} up`);
    assert.equal(bits(down[i]) - bits(base[i]), -1n, `index ${i} down`);
  }
  assert.equal(up[3], base[3], "sqrt is IEEE-exact everywhere and stays");
  assert.ok(Object.is(up[4], 0), "zero stays zero");
});

test("the guard reads TAP failures at any depth and skips todo and skip", () => {
  const tap = [
    "TAP version 13",
    "not ok 1 - a real failure",
    "    not ok 2 - a nested failure",
    "ok 3 - a pass",
    "not ok 4 - a known gap # TODO not yet",
    "not ok 5 - not run here # SKIP no godot",
    "not ok 6 - a name with \\# in it",
  ].join("\n");
  assert.deepEqual(failingTests(tap), ["a name with # in it", "a nested failure", "a real failure"]);
  assert.deepEqual(compareWithDebt(["a", "b"], { tests: [{ name: "b" }, { name: "c" }] }), { fresh: ["a"], cleared: ["c"] });
});

test("the debt list names real tests in real files, each with a recorded source", () => {
  const debt = JSON.parse(read("test/libm-debt.json")) as { sources: Record<string, unknown>; tests: Array<{ name: string; file: string; source: string }> };
  assert.equal(new Set(debt.tests.map((t) => t.name)).size, debt.tests.length, "duplicates");
  for (const t of debt.tests) {
    assert.ok(debt.sources[t.source], `${t.name}: source ${t.source} is not described`);
    const src = read(t.file);
    // Templated names (`${id}: …`) are found by the part after the template.
    const literal = src.includes(t.name), templated = /^[\w-]+: /.test(t.name) && src.includes("}: " + t.name.replace(/^[\w-]+: /, ""));
    assert.ok(literal || templated, `${t.file} has no test "${t.name}"`);
  }
  // Ratchet: the debt only shrinks. Raising this number needs the owner's word.
  assert.ok(debt.tests.length <= 24, `${debt.tests.length} entries: the debt list grew`);
});

test("no skater input field is written with libm anywhere in the tests, benches or JPSE", () => {
  const FIELDS = "lean|knee|weight|pitch|leanSplit|pitchSplit|kneeSplit|toeOut|toeOutSplit|pushFoot|pushPower|pushKnee|pushBack|freeLeg|freeLegRaise|push|brake|carriage|windup|toe|turn|bracket|twizzle|spin|inaBauer";
  const onInput = new RegExp(`\\b(${FIELDS})\\s*[:=][^,;]*(${LIBM.source}|\\*\\*)`);
  const offenders: string[] = [];
  for (const dir of ["test", "bench", "jpse"]) {
    for (const f of readdirSync(new URL(`${dir}/`, ROOT)).filter((x) => x.endsWith(".ts"))) {
      code(read(`${dir}/${f}`)).split("\n").forEach((line, i) => { if (onInput.test(line)) offenders.push(`${dir}/${f}:${i + 1}: ${line.trim()}`); });
    }
  }
  assert.deepEqual(offenders, []);
});

test("the input drivers and the converted scenario files call no libm at all", () => {
  // Closed-loop bots and scenario builders compute inputs through variables,
  // where a line scan cannot follow; they are held whole.
  const files = [
    "test/figurebot.ts", "test/takeoff-budget.ts", "test/surface-scenarios.ts", "game/serac-pilot.ts", "game/serac-act1v2.ts",
    "test/balance.test.ts", "test/determinism.test.ts", "test/flow.test.ts", "test/replay.test.ts", "test/session.test.ts",
    "test/stance.test.ts", "test/surface.test.ts",
  ];
  for (const f of files) {
    const src = code(read(f));
    assert.equal(src.match(new RegExp(LIBM.source, "g"))?.join(", ") ?? null, null, f);
    assert.ok(!/\*\*/.test(src), `${f}: ** is pow`);
  }
});

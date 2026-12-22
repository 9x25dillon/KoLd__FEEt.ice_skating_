#!/usr/bin/env node
// The libm guard (owner standing rule, 2026-12-22): no test outcome may depend
// on the platform's libm. Runs the whole suite twice with every platform-
// approximated Math function shifted one ulp (up, then down), as another
// platform's libm may round, and fails if a test outside the recorded debt
// (test/libm-debt.json) fails. The 2026-12-22 CI incident was exactly this: a
// test input made with Math.sin gave CachyOS Node and official Node different
// digests.
//
//   node libm-guard.mjs            run both directions, compare with the debt
//   node libm-guard.mjs --list     print the failing tests as JSON

import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

/** Names of the failing tests in a TAP stream (any depth; files and suites excluded by the caller's debt match). */
export function failingTests(tap) {
  const out = new Set();
  for (const line of tap.split("\n")) {
    const m = /^\s*not ok \d+ - (.*?)(?:\s+#\s+(\w+).*)?$/.exec(line);
    if (m && !/^(todo|skip)$/i.test(m[2] ?? "")) out.add(m[1].replace(/\\#/g, "#"));
  }
  return [...out].sort();
}

/** Failures not covered by the debt, and debt entries that no longer fail. */
export function compareWithDebt(failing, debt) {
  const names = debt.tests.map((t) => t.name);
  return { fresh: failing.filter((f) => !names.includes(f)), cleared: names.filter((n) => !failing.includes(n)) };
}

function run(dir) {
  const files = readdirSync(join(HERE, "test")).filter((f) => f.endsWith(".test.ts")).sort().map((f) => join("test", f));
  const tapFile = join(mkdtempSync(join(tmpdir(), "libm-guard-")), "out.tap");
  const r = spawnSync(process.execPath, ["--import", "./test/libm-wobble.mjs", "--test", "--test-reporter=tap",
    `--test-reporter-destination=${tapFile}`, ...files], { cwd: HERE, env: { ...process.env, LIBM_WOBBLE: String(dir) }, encoding: "utf8", maxBuffer: 1 << 28 });
  if (r.error) throw r.error;
  return failingTests(readFileSync(tapFile, "utf8"));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const failing = [...new Set([...run(1), ...run(-1)])].sort();
  if (process.argv.includes("--list")) { console.log(JSON.stringify(failing, null, 2)); process.exit(0); }
  const debt = JSON.parse(readFileSync(join(HERE, "test", "libm-debt.json"), "utf8"));
  const { fresh, cleared } = compareWithDebt(failing, debt);
  console.log(`libm guard: ${failing.length} tests move with a one-ulp libm shift; ${debt.tests.length} recorded as debt.`);
  for (const n of cleared) console.log(`  cleared (remove from test/libm-debt.json): ${n}`);
  for (const n of fresh) console.log(`  NEW libm dependence: ${n}`);
  if (fresh.length) {
    console.log("A test outcome now depends on the platform's libm. Make its inputs with sim/math.ts or exact arithmetic (docs/owner-lock.md).");
    process.exit(1);
  }
}

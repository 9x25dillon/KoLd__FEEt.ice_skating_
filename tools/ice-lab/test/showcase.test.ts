// tools/ice-lab/test/showcase.test.ts — verifies the one-click presentation
// showcase runs real 120 Hz physics, emits real telemetry & ISU scores, and
// ships every asset it fetches in app/build.mjs.

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { loadTables } from "../sim/score.ts";
import { loadSpinFeatureThresholds } from "../sim/spinLevel.ts";
import { ShowcaseRunner, SCENARIOS } from "../showcase/scenarios.ts";

const root = new URL("..", import.meta.url).pathname;
const dataDir = join(root, "..", "..", "data");

const tables = loadTables(
  readFileSync(join(dataDir, "scale-of-values.csv"), "utf8"),
  readFileSync(join(dataDir, "calls-and-deductions.csv"), "utf8"),
);
const spinThresholds = loadSpinFeatureThresholds(
  readFileSync(join(dataDir, "spin-features.json"), "utf8"),
);

test("carve scenario runs cleanly and records both outside-edge arcs", () => {
  const runner = new ShowcaseRunner("carve");
  const { ticks } = runner.runDemoToEnd();
  assert.ok(ticks > 1000, "carve demo should run across all segments");
  assert.equal(runner.state.fallen, false, "carve demo should never fall");
  assert.ok(runner.trails[0].length > 100 && runner.trails[1].length > 100, "both blades should record ice traces");
});

test("triple toe loop scenario lands a verified 3T with real broadcast card and ISU score", () => {
  const runner = new ShowcaseRunner("jump");
  runner.setScoring(tables, spinThresholds);
  const { cards } = runner.runDemoToEnd();
  assert.equal(runner.state.fallen, false, "3T demo should land cleanly");
  assert.equal(runner.state.landed.revolutions, 3, "should land a triple jump");
  const jumpCard = cards.find((c) => c.kind === "jump");
  assert.ok(jumpCard, "ElementRecorder should emit a jump broadcast card");
  assert.match(jumpCard.name, /TRIPLE TOE LOOP/i);
  assert.ok(runner.latestJumpScore && runner.latestJumpScore.baseValue > 0, "should score against data/scale-of-values.csv");
  assert.match(runner.latestScoreBadge, /BV/);
});

test("spin scenario demonstrates inertia-driven rotation acceleration and emits a spin card", () => {
  const runner = new ShowcaseRunner("spin");
  runner.setScoring(tables, spinThresholds);
  let openRps = 0;
  let tuckedRps = 0;
  let ticks = 0;
  while (!runner.demoDone && ticks < 2000) {
    runner.stepTick();
    ticks++;
    const t = runner.telemetry();
    if (ticks === 360) openRps = t.spinRps;
    if (ticks === 620) tuckedRps = t.spinRps;
  }
  assert.ok(tuckedRps > openRps * 1.4, `pulling arms in should raise spin rate (open ${openRps.toFixed(2)}, tucked ${tuckedRps.toFixed(2)})`);
  const spinCard = runner.recorder.cards.find((c) => c.kind === "spin");
  assert.ok(spinCard, "ElementRecorder should emit a spin card on checkout");
});

test("every scenario defined in SCENARIOS initializes and produces finite telemetry", () => {
  for (const sc of SCENARIOS) {
    const runner = new ShowcaseRunner(sc.id);
    runner.stepTick();
    const t = runner.telemetry();
    assert.equal(t.scenario, sc.id);
    assert.ok(Number.isFinite(t.speedMs) && Number.isFinite(t.leanDeg));
  }
});

test("every data/ file showcase/main.ts fetches is shipped by app/build.mjs and build emits game/motion and showcase", () => {
  const main = readFileSync(join(root, "showcase", "main.ts"), "utf8");
  const fetched = [...main.matchAll(/fetch\([`"]\.\.\/data\/([\w.-]+)/g)].map((m) => m[1]);
  assert.ok(fetched.length >= 3, "showcase/main.ts should fetch scoring and spin-feature data");
  const build = readFileSync(join(root, "app", "build.mjs"), "utf8");
  const shipped = new Set([...build.matchAll(/"([\w.-]+\.(?:csv|json))"/g)].map((m) => m[1]));
  for (const f of fetched) {
    assert.ok(shipped.has(f), `showcase/main.ts fetches "${f}" but app/build.mjs never copies it`);
  }
  assert.match(build, /emit\("showcase"\)/, "build.mjs should emit showcase/");
  assert.match(build, /withFileTypes:\s*true/, "build.mjs emit() should recurse so game/motion/ is shipped");
});

// Solver-only performance probe.
// This is not a renderer or Godot frame-rate benchmark. It measures the
// deterministic 120 Hz reference step with the same state and params that the
// replay validator uses, so a future native port has a reproducible baseline.
// Inputs are exact arithmetic (wave), as docs/owner-lock.md asks.
//
//   node tools/ice-lab/bench.mjs

import { PRESETS, SIM_DT } from "./sim/params.ts";
import { createState, step } from "./sim/solver.ts";
import { NEUTRAL_INPUT } from "./sim/types.ts";
import { wave } from "./test/surface-scenarios.ts";

const WARMUP_TICKS = 12_000;
const MEASURE_TICKS = 36_000;

function run(ticks, state, params) {
  const events = [];
  for (let i = 0; i < ticks; i++) {
    const input = {
      ...NEUTRAL_INPUT,
      lean: 0.28 * wave(i, 370),
      leanSplit: 0.12 * wave(i, 571),
      knee: 0.45 + 0.2 * wave(i, 1571),
      weight: 0.5 + 0.4 * wave(i, 483),
      pitch: 0.25 * wave(i, 698),
      push: i % 90 === 0,
    };
    events.length = 0;
    step(state, input, params, SIM_DT, events);
  }
}

const params = { ...PRESETS.responsive };
const state = createState(params, 4);
run(WARMUP_TICKS, state, params);

const started = process.hrtime.bigint();
run(MEASURE_TICKS, state, params);
const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
const simulatedSeconds = MEASURE_TICKS * SIM_DT;
const ticksPerSecond = MEASURE_TICKS / (elapsedMs / 1000);

process.stdout.write(JSON.stringify({
  preset: "responsive",
  warmup_ticks: WARMUP_TICKS,
  measured_ticks: MEASURE_TICKS,
  simulated_seconds: simulatedSeconds,
  elapsed_ms: Number(elapsedMs.toFixed(3)),
  microseconds_per_tick: Number((elapsedMs * 1000 / MEASURE_TICKS).toFixed(3)),
  solver_ticks_per_second: Number(ticksPerSecond.toFixed(1)),
  realtime_multiple_at_120hz: Number((ticksPerSecond / 120).toFixed(2)),
}, null, 2) + "\n");

// The twistConserveMode JPSE re-search (2026-12-18, docs/jpse/twistconserve-search-2026-12-18.md).
// The mode stays 0 everywhere (owner's call); these pin what a search found with it on.

import { test } from "node:test";
import { strict as assert } from "node:assert";

import { DEFAULT_PARAMS } from "../sim/params.ts";
import { SETUPS, setupParams } from "../game/setups.ts";
import { baselineParams, BASELINE_KNOBS } from "../jpse/baseline.ts";
import type { EntranceKnobs } from "../jpse/baseline.ts";
import { runSearch, TWIST_CONSERVE_GRID, TWIST_CONSERVE_KNOBS } from "../jpse/search.ts";
import type { Params } from "../sim/params.ts";

/** One entrance through the search's own evaluation, twice (repeat 1). */
function one(k: EntranceKnobs, p: Params) {
  const r = runSearch({ schema: "jpse-search/1", axes: { speed: [k.speed], load: [k.load], swingAt: [k.swingAt], checkAt: [k.checkAt], depth: [k.depth] }, repeat: 1 }, p);
  assert.equal(r.repeatability.identical, 1, "replayed identically");
  return r.points[0];
}
const on = (): Params => ({ ...baselineParams(), twistConserveMode: 1 });

test("the mode is still off in every setup: the search found an entrance, it turned nothing on", () => {
  assert.equal(DEFAULT_PARAMS.twistConserveMode, 0);
  for (const s of SETUPS) assert.equal(setupParams(s.id, 0.75).twistConserveMode, 0, s.id);
});

test("measured: with the mode on, the canonical double loop never leaves the ice; off, it is still clean", () => {
  const off = one(BASELINE_KNOBS, baselineParams());
  assert.ok(off.accepted && Math.round(off.turned) === 2, `${off.firstReason} ${off.turned}`);
  const conserved = one(BASELINE_KNOBS, on());
  assert.ok(!conserved.accepted);
  assert.equal(conserved.firstReason.split(" ")[0], "takeoff:none");
});

test("measured: with the mode on, 6.5 m/s and a 0.45 s load land a clean double loop", () => {
  const p = one(TWIST_CONSERVE_KNOBS, on());
  assert.ok(p.accepted, p.firstReason);
  assert.equal(Math.round(p.turned), 2);
  assert.equal(p.takeoff, "RBO");
  assert.ok(Math.abs(p.turned - 2.025) < 0.01 && Math.abs((p.angMomentum ?? 0) - 25.28) < 0.1, `${p.turned} rev, L ${p.angMomentum}`);
});

test("the twist-conserve grid walks the swing's timing and stays below the canonical speed", () => {
  assert.deepEqual(Object.keys(TWIST_CONSERVE_GRID.axes), ["speed", "load", "swingAt", "checkAt"]);
  assert.ok(TWIST_CONSERVE_GRID.axes.speed!.includes(TWIST_CONSERVE_KNOBS.speed) && TWIST_CONSERVE_GRID.axes.load!.includes(TWIST_CONSERVE_KNOBS.load));
  assert.ok(Math.max(...TWIST_CONSERVE_GRID.axes.speed!) > BASELINE_KNOBS.speed, "reaches slower than the canonical 7 m/s");
});

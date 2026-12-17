import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { Controls, ControllerHardware } from "../app/pad.ts";
import { newSchemeState } from "../app/schemes.ts";
import { defaultControllerProfile } from "../game/full-controls.ts";
import { CarveFeelDrill, carveDrillResult } from "../game/carvefeel-drill.ts";
import { figureEightDeviation, sensoryFeedback } from "../game/carvefeel.ts";
import { setupInput, setupParams } from "../game/setups.ts";
import { SteadyHand, steadyDefault, steadyStrength } from "../game/steady.ts";
import { resolveRinkCollision } from "../game/rink.ts";
import { SIM_DT } from "../sim/params.ts";
import { applyProfile, SAMPLE_PROFILES } from "../sim/profile.ts";
import { createState, step } from "../sim/solver.ts";
import { IceGrid } from "../sim/ice.ts";
import type { EdgeEvent, SkaterState } from "../sim/types.ts";

test("carving drill: a scripted Explorer pad starts, scores real blade contacts and ends at 30 s", () => {
  const p = applyProfile(setupParams("explorer", 0.75), SAMPLE_PROFILES[0]);
  const s = createState(p, 4.5), drill = new CarveFeelDrill(s);
  const st = newSchemeState(), profile = defaultControllerProfile();
  const hand = new SteadyHand(steadyStrength(steadyDefault("explorer")));
  const ice = new IceGrid(p.rinkHalfLength, p.rinkHalfWidth);
  const h: ControllerHardware = { axes: [0.5, 0, 0, 0], buttons: Array(22).fill(0), keys: [], connected: true };
  h.buttons[4] = 1; // Authored pad script: hold the left foot and a gentle left lean.
  assert.equal(drill.done, false);
  assert.equal(drill.snapshot().seconds, 30);
  assert.equal(drill.snapshot().stage, 0);
  let sq = 0, samples = 0, ticks = 0;
  while (!drill.done && ticks < 3602) {
    const events: EdgeEvent[] = [];
    const input = setupInput({ hardware: h } as Controls, s, "explorer", st, p, profile).input;
    step(s, hand.apply(input, s, p), p, SIM_DT, events, ice);
    resolveRinkCollision(s, events, p);
    const before = structuredClone(s);
    drill.sample(s, SIM_DT);
    sensoryFeedback(s, p);
    assert.deepEqual(s, before, "drill and sensory hooks must not move the sim");
    const b = s.blade[s.supportFoot];
    if (b.inContact && !s.fallen) { sq += figureEightDeviation(b.contact.x, b.contact.y) ** 2; samples++; }
    ticks++;
    if (ticks === 360) {
      const live = drill.snapshot(s);
      assert.ok(live.score > 0, "a real carve earns drill points");
      assert.ok(live.progress > 0, "the scripted pad advances along the first arc");
      assert.ok(live.edgeShare > 0.5, "the left-foot script holds LFO");
      assert.equal(live.done, false);
    }
  }
  const result = drill.snapshot();
  assert.equal(drill.done, true);
  assert.equal(result.completed, false, "one held edge times out rather than completing both lobes");
  assert.equal(result.seconds, 0);
  assert.ok(Math.abs(result.elapsed - 30) < 1e-9);
  assert.ok(samples > 0);
  assert.ok(Math.abs(result.rms - Math.sqrt(sq / samples)) < 1e-12, "RMS comes from actual blade contacts");
  assert.ok(result.stage >= 1, "the script reaches the second stage before timing out");
  assert.equal("recommendation" in result, false);
  const card = carveDrillResult(result);
  assert.match(card, /Time 30\.0 s · RMS deviation \d+\.\d{2} m · Stage reached [123]\/3/);
  assert.match(card, /Time up/);
  assert.doesNotMatch(card, /Senior|Novice|Club/);
  drill.sample(createState(p, 0), 1);
  assert.deepEqual(drill.snapshot(), result, "the end card is frozen after timeout");
  const retry = new CarveFeelDrill(createState(p, 4.5)).snapshot();
  assert.equal(retry.elapsed, 0); assert.equal(retry.seconds, 30); assert.equal(retry.stage, 0);
});

test("carving drill: ignores invalid time and caps the last tick at the deadline", () => {
  const s = createState(setupParams("explorer"), 4.5), drill = new CarveFeelDrill(s);
  const initial = drill.snapshot();
  for (const dt of [0, -1, Infinity, NaN]) drill.sample(s, dt);
  assert.deepEqual(drill.snapshot(), initial);
  drill.sample(s, 29.9); drill.sample(s, 0.2);
  assert.equal(drill.done, true);
  assert.equal(drill.snapshot().elapsed, 30);
  assert.equal(drill.snapshot().seconds, 0);
});

test("carving drill: completed tracing ends early and reports the closing LFO stage", () => {
  const p = setupParams("explorer");
  // Authored ideal tracing fixtures test the completion branch; they are not a physics measurement.
  const s = createState(p, 4.5), drill = new CarveFeelDrill(s);
  const arc = (cy: number, start: number, sweep: number) => {
    for (let i = 1; i <= 100 && !drill.done; i++) {
      const a = start + sweep * i / 100, pos = { x: 6 * Math.cos(a), y: cy + 6 * Math.sin(a) };
      const fixture: SkaterState = { ...s, pos, blade: s.blade.map(b => ({ ...b, contact: { ...pos }, inContact: true })) as SkaterState["blade"] };
      drill.sample(fixture, SIM_DT);
    }
  };
  arc(6, -Math.PI / 2, Math.PI);
  arc(18, -Math.PI / 2, -Math.PI * 2);
  arc(6, Math.PI / 2, Math.PI);
  const result = drill.snapshot();
  assert.equal(result.completed, true);
  assert.equal(result.done, true);
  assert.ok(result.elapsed < 30);
  assert.equal(result.stage, 2);
  assert.match(carveDrillResult(result), /Stage reached 3\/3 \(LFO\) · Figure eight complete/);
  // A finished clean figure is a router attempt; on the line, drift and RMS are both ~0.
  const attempt = drill.attempt();
  assert.ok(attempt, "a finished figure without a fall counts for the router");
  assert.ok(Math.abs(attempt.rms - result.rms) < 1e-12);
  assert.equal(attempt.edgeShare, result.edgeShare);
  assert.ok(Math.abs(attempt.drift) < 0.01 && attempt.rms < 0.01, `drift ${attempt.drift} rms ${attempt.rms}`);
});

test("carving drill: a figure traced wide reports a + drift, and a fall or a timeout is no router attempt", () => {
  const p = setupParams("explorer");
  const run = (r: number, fallAt: number) => {
    const s = createState(p, 4.5), drill = new CarveFeelDrill(s);
    let n = 0;
    const arc = (cy: number, start: number, sweep: number) => {
      for (let i = 1; i <= 100 && !drill.done; i++, n++) {
        const a = start + sweep * i / 100, pos = { x: r * Math.cos(a), y: cy + r * Math.sin(a) };
        const fixture: SkaterState = { ...s, pos, fallen: n === fallAt, blade: s.blade.map(b => ({ ...b, contact: { ...pos }, inContact: true })) as SkaterState["blade"] };
        drill.sample(fixture, SIM_DT);
      }
    };
    arc(6, -Math.PI / 2, Math.PI); arc(18, -Math.PI / 2, -Math.PI * 2); arc(6, Math.PI / 2, Math.PI);
    return drill;
  };
  // Lobes 0.3 m wide of the figure (authored fixture): the circles still meet where the lobes do.
  const wide = run(6.3, -1);
  assert.equal(wide.snapshot().completed, true);
  assert.ok(wide.drift > 0.2, `drift ${wide.drift}`);
  assert.ok(Math.abs(wide.attempt()!.drift - wide.drift) < 1e-12);
  const fell = run(6, 50);
  assert.equal(fell.snapshot().falls, 1);
  assert.equal(fell.attempt(), null, "a fall is not graded");
  const timedOut = new CarveFeelDrill(createState(p, 4.5));
  timedOut.sample(createState(p, 4.5), 30);
  assert.equal(timedOut.done, true);
  assert.equal(timedOut.attempt(), null, "an unfinished figure is no attempt");
});

// The breath reserve (game/breath.ts): what the boost spends and the vapour shows.
//
// The owner's rules, 2026-12-24, are the spec, so each is a test here:
//   - most breath comes back skating forward, taking in the most air for the least effort;
//   - second, a stationary spin gives a little back for 4.687 s, and only then starts to
//     cost breath, at the slowest rate of anything that costs any.
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { SIM_DT } from "../sim/params.ts";
import { createState, step } from "../sim/solver.ts";
import { NEUTRAL_INPUT, MOVE } from "../sim/types.ts";
import { JUMP_PHASE } from "../sim/jump.ts";
import { GAME_PARAMS } from "../game/controls.ts";
import { Breath, BREATH, SPIN_GRACE_SECONDS, breathWork } from "../game/breath.ts";
import type { BreathWork } from "../game/breath.ts";

const work = (over: Partial<BreathWork> = {}): BreathWork =>
  ({ forward: 0, speed: 0, effort: 0, spinning: false, airborne: false, fallen: false, boost: 0, ...over });
/** The reserve's change over `seconds` of the same work, from `from`. */
const over = (w: BreathWork, seconds: number, from = 0.5): number => {
  const b = new Breath(from);
  const before = b.reserve;
  for (let i = 0; i < Math.round(seconds / SIM_DT); i++) b.tick(w, SIM_DT);
  return b.reserve - before;
};

test("the most breath comes back gliding forward fast and easy; a spin's little comes second", () => {
  const glide = over(work({ forward: 6.5, speed: 6.5 }), 1);
  const spin = over(work({ spinning: true }), 1);
  const back = over(work({ forward: -6.5, speed: 6.5 }), 1);
  const rest = over(work(), 1);
  assert.ok(glide > spin && spin > back && back > rest && rest > 0, `glide ${glide} spin ${spin} back ${back} rest ${rest}`);
  assert.ok(glide > 3 * spin, "forward skating is the way to breathe, by a long way");
});

test("more air is more breath: regen rises with forward speed, to a full intake", () => {
  const at = (v: number) => over(work({ forward: v, speed: v }), 1);
  assert.ok(at(2) < at(4) && at(4) < at(6.5));
  assert.ok(Math.abs(at(6.5) - at(12)) < 1e-9, "past a full intake there is no more to take in");
  assert.ok(Math.abs(at(BREATH.fullIntakeSpeed) - BREATH.glideRegen) < 1e-9);
});

test("effort takes the breath back: harder work regains less, and flat out costs some", () => {
  const at = (effort: number) => over(work({ forward: 5, speed: 5, effort }), 1);
  assert.ok(at(0) > at(0.3) && at(0.3) > at(0.6) && at(0.6) > at(1));
  assert.ok(at(1) < 0, "all-out work is paid for in breath");
});

test("a spin gives breath for 4.687 s, then costs it at the slowest rate of all", () => {
  assert.equal(SPIN_GRACE_SECONDS, 4.687);
  const b = new Breath(0.5);
  const spin = work({ spinning: true });
  let was = b.reserve, turned = -1;
  for (let t = 1; t <= 900; t++) {
    b.tick(spin, SIM_DT);
    if (turned < 0 && b.reserve < was) turned = t;
    else if (turned >= 0) assert.ok(b.reserve < was, `tick ${t}: still draining`);
    else assert.ok(b.reserve > was, `tick ${t}: still regaining`);
    was = b.reserve;
  }
  // 4.687 s is 562.44 ticks: the 562nd is inside it, the 563rd is past it.
  assert.equal(turned, 563);
  assert.ok(BREATH.spinDrain > 0 && BREATH.spinDrain < BREATH.workDrain && BREATH.spinDrain < BREATH.boostDrain);
});

test("stepping out and straight back into a spin does not buy the 4.687 s again", () => {
  const b = new Breath(0.5);
  for (let i = 0; i < 600; i++) b.tick(work({ spinning: true }), SIM_DT);
  for (let i = 0; i < 12; i++) b.tick(work({ forward: 1, speed: 1 }), SIM_DT);
  const before = b.reserve;
  // A tenth of a second out gives back a little of the grace, not the whole of it.
  for (let i = 0; i < 120; i++) b.tick(work({ spinning: true }), SIM_DT);
  assert.ok(b.reserve < before, "still paying");
  for (let i = 0; i < 1200; i++) b.tick(work({ forward: 1, speed: 1 }), SIM_DT);
  assert.ok(b.spinTime === 0, "ten seconds of skating and the spin is fresh again");
});

test("a held boost empties a full breath, and an empty skater has to catch it first", () => {
  const b = new Breath(1);
  let t = 0;
  while (b.reserve > 0 && t < 3000) { b.tick(work({ forward: 6, speed: 6, boost: 1 }), SIM_DT); t++; }
  assert.ok(Math.abs(t * SIM_DT - 1 / BREATH.boostDrain) < 0.05, `emptied in ${t * SIM_DT} s`);
  assert.ok(b.spent && !b.canBoost, "winded");
  b.tick(work({ forward: 6, speed: 6 }), SIM_DT);
  assert.ok(!b.canBoost, "one tick of air is not a breath");
  while (b.reserve < BREATH.restartAt && t < 9000) { b.tick(work({ forward: 6, speed: 6 }), SIM_DT); t++; }
  assert.ok(b.canBoost && !b.spent);
});

test("in the air she holds her breath; down on the ice it comes back slower than standing", () => {
  assert.equal(over(work({ airborne: true, forward: 6, speed: 6 }), 1), 0);
  const down = over(work({ fallen: true }), 1), rest = over(work(), 1);
  assert.ok(down > 0 && down < rest);
});

test("the breathing itself: slow and deep when full, quick and short when spent", () => {
  const breaths = (from: number) => {
    const b = new Breath(from);
    let deepest = 0;
    for (let i = 0; i < 10 / SIM_DT; i++) {
      b.reserve = from; // held there: this is about the breathing, not the reserve
      b.tick(work(), SIM_DT);
      assert.ok(b.exhale >= 0 && b.exhale <= 1 && b.phase >= 0 && b.phase < 1);
      deepest = Math.max(deepest, b.exhale);
    }
    return { n: b.breaths, deepest };
  };
  const full = breaths(1), low = breaths(0.05);
  assert.ok(full.n >= 2 && full.n <= 3, `about one breath every four seconds: ${full.n} in ten`);
  assert.ok(low.n >= 7, `gasping: ${low.n} in ten seconds`);
  assert.ok(full.deepest > low.deepest, "a full breath is a deeper one");
});

test("whatever it is given it stays a share, and the same work always breathes the same", () => {
  const go = () => {
    const b = new Breath(1);
    let a = 7;
    const rnd = () => { a = (a * 1103515245 + 12345) % 2147483648; return a / 2147483648; };
    for (let i = 0; i < 6000; i++) {
      b.tick(work({ forward: rnd() * 24 - 12, speed: rnd() * 12, effort: rnd() * 3 - 1, spinning: rnd() < 0.3, airborne: rnd() < 0.1, fallen: rnd() < 0.05, boost: rnd() * 2 - 0.5 }), SIM_DT);
      assert.ok(b.reserve >= 0 && b.reserve <= 1 && Number.isFinite(b.reserve));
      assert.ok(b.exhale >= 0 && b.exhale <= 1);
    }
    return [b.reserve, b.phase, b.breaths, b.spinTime];
  };
  assert.deepEqual(go(), go());
});

test("read off the real solver: an easy forward glide out-breathes stroking, and nothing is written back", () => {
  const p = { ...GAME_PARAMS };
  const skate = (push: boolean) => {
    const s = createState(p, 6), b = new Breath(0.2), ev: never[] = [];
    let worked = 0;
    for (let i = 0; i < 360; i++) {
      step(s, { ...NEUTRAL_INPUT, push: push && i % 45 === 0 }, p, SIM_DT, ev);
      const before = JSON.stringify(s), w = breathWork(s, p);
      assert.equal(JSON.stringify(s), before, "the breath only reads the skater");
      worked = Math.max(worked, w.effort);
      b.tick(w, SIM_DT);
    }
    return { got: b.reserve - 0.2, worked };
  };
  const glide = skate(false), stroke = skate(true);
  assert.ok(glide.got > stroke.got && stroke.got > 0, `glide +${glide.got.toFixed(3)}, stroking +${stroke.got.toFixed(3)} in 3 s`);
  assert.ok(glide.worked < 0.1 && stroke.worked > 0.9, "the drive of a push is close to flat out");
});

test("breathWork reads the state's own facts: the spin, the air, the fall and the way she faces", () => {
  const p = { ...GAME_PARAMS };
  const s = createState(p, -4);
  assert.ok(Math.abs(breathWork(s, p).forward + 4) < 1e-9, "backward is negative");
  s.move = MOVE.Spin;
  assert.ok(breathWork(s, p).spinning);
  s.move = MOVE.None; s.jump.phase = JUMP_PHASE.Air;
  assert.ok(breathWork(s, p).airborne);
  s.jump.phase = JUMP_PHASE.Load;
  assert.equal(breathWork(s, p).effort, 1, "loading a jump is work");
  s.jump.phase = JUMP_PHASE.None; s.move = MOVE.Spiral;
  assert.ok(breathWork(s, p).effort < 0.2, "a spiral is a breathing bar (bible 2.8)");
  s.fallen = true;
  assert.ok(breathWork(s, p).fallen);
});

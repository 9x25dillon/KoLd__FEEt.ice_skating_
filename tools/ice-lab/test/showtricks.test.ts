import { test } from "node:test";
import assert from "node:assert/strict";
import { SHOW_TRICKS, ShowTricks, trickSetFor } from "../game/motion/showtricks.ts";
import { CLIP_BY_ID } from "../game/motion/library.ts";
import { DEFAULT_RIG, hipsWith, joints, sample, SEGMENTS } from "../game/motion/types.ts";
import { defaultControllerProfile, trickHeld, trickPickerBindings, trickPickerHeld } from "../game/full-controls.ts";
import { createState } from "../sim/solver.ts";
import { PRESETS, SIM_DT } from "../sim/params.ts";
import { JUMP_PHASE } from "../sim/jump.ts";
import { MOVE } from "../sim/types.ts";
import type { SkaterState } from "../sim/types.ts";

const skating = (speed: number): SkaterState => { const s = createState(Object.values(PRESETS)[0]); s.vel.x = speed; s.vel.y = 0; return s; };
/** Ticks for `seconds`, the button held or not. */
const run = (t: ShowTricks, s: SkaterState, held: boolean, seconds: number) => { for (let i = 0; i < Math.round(seconds / SIM_DT); i++) t.tick(s, held, SIM_DT); };
/** A flight: held from the takeoff, or not until `press` seconds in. Returns the frame of every tick. */
function fly(t: ShowTricks, s: SkaterState, vz: number, press: number) {
  const frames = [];
  s.jump.phase = JUMP_PHASE.Air; s.jump.z = 0; s.jump.vz = vz;
  for (let at = 0; s.jump.z >= 0; at += SIM_DT) {
    t.tick(s, at >= press, SIM_DT); frames.push(t.frame());
    s.jump.z += s.jump.vz * SIM_DT; s.jump.vz -= 9.81 * SIM_DT;
  }
  s.jump.phase = JUMP_PHASE.None; s.jump.z = s.jump.vz = 0;
  t.tick(s, false, SIM_DT);
  return frames;
}

test("every trick is a clip in the library with a body to draw", () => {
  for (const [set, list] of Object.entries(SHOW_TRICKS)) for (const t of list) {
    const clip = CLIP_BY_ID.get(t.clip);
    assert.ok(clip, t.clip);
    if (set !== "air") assert.ok(clip.keys.every(k => k.pose.pelvis !== undefined), `${t.clip} says where the pelvis is`);
    else assert.ok(!clip.loop, `${t.clip} has an end`);
  }
});
test("each press takes the next one, by what she is doing", () => {
  const t = new ShowTricks(), fast = skating(5), slow = skating(1);
  for (const [s, list] of [[fast, SHOW_TRICKS.skating], [slow, SHOW_TRICKS.slow]] as const)
    for (const want of [...list, list[0]]) {
      assert.equal(t.frame(), null);
      t.tick(s, true, SIM_DT);
      assert.equal(t.frame()?.name, want.name);
      run(t, s, false, 2);
    }
});
test("held, a pose is held; pressed again, the next follows without a gap", () => {
  const t = new ShowTricks(), s = skating(5);
  for (let i = 0; i < 2; i++) { t.tick(s, true, SIM_DT); run(t, s, false, 2); }
  run(t, s, true, 4);
  assert.equal(t.frame()?.name, "Shoot the duck");
  t.tick(s, false, SIM_DT);
  assert.equal(t.frame(), null);
  t.tick(s, true, SIM_DT); t.tick(s, false, SIM_DT); t.tick(s, true, SIM_DT); t.tick(s, false, SIM_DT);
  assert.equal(t.frame()?.name, "Superman slide");
  const seen = new Set<string | undefined>();
  for (let i = 0; i < 1.5 / SIM_DT; i++) { t.tick(s, false, SIM_DT); seen.add(t.frame()?.name); }
  assert.deepEqual([...seen], ["Superman slide", "Charlotte"]);
});
test("in the air it fills the flight and is over before she lands", () => {
  for (const press of [0, 0.15]) {
    const t = new ShowTricks(), frames = fly(t, skating(5), 2.6, press);
    const on = frames.filter(f => f !== null), clip = CLIP_BY_ID.get("jump.split")!;
    assert.equal(on[0].name, "Split jump");
    assert.ok(on.at(-1)!.t > clip.duration * 0.95, "it plays to its end");
    assert.equal(frames.at(-1), null, "her legs are her own at the landing");
    for (const f of on) assert.equal(Object.keys(f.pose.seg!).length, SEGMENTS.length, "nothing is left undrawn");
    assert.equal(t.frame(), null);
  }
});
test("pressed as the knee goes down, it waits for the takeoff", () => {
  const t = new ShowTricks(), s = skating(5);
  s.jump.phase = JUMP_PHASE.Load;
  t.tick(s, true, SIM_DT); run(t, s, false, 0.3);
  assert.equal(t.frame(), null);
  assert.equal(fly(t, s, 2.6, Infinity)[0]?.name, "Split jump");
});
test("a fall, a spin or a jump's load ends it, and no button counts where it is not allowed", () => {
  for (const end of [(s: SkaterState) => { s.fallen = true; }, (s: SkaterState) => { s.move = MOVE.Spin; }, (s: SkaterState) => { s.jump.phase = JUMP_PHASE.Load; }]) {
    const t = new ShowTricks(), s = skating(5);
    t.tick(s, true, SIM_DT); assert.ok(t.frame());
    end(s); t.tick(s, true, SIM_DT); assert.equal(t.frame(), null);
  }
  const t = new ShowTricks();
  t.tick(skating(5), true, SIM_DT, false);
  assert.equal(t.frame(), null);
});
test("it never writes the state, and asking twice changes nothing", () => {
  const t = new ShowTricks(), s = skating(5), before = JSON.stringify(s);
  run(t, s, true, 0.5);
  assert.equal(JSON.stringify(s), before);
  assert.deepEqual(t.frame(), t.frame());
});
test("the button is where each setup leaves one idle", () => {
  const profile = defaultControllerProfile();
  const pad = (...on: number[]) => ({ axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, (_, i) => on.includes(i) ? 1 : 0), keys: [] as string[], connected: true });
  for (const [setup, on] of [["simulation", [10, 1]], ["explorer", [10, 1]], ["experimental", [13]], ["diggate", [13]], ["repertoire", [10, 13]]] as const) {
    assert.ok(trickHeld(pad(...on), profile, setup), setup);
    for (const b of on) if (on.length > 1) assert.ok(!trickHeld(pad(b), profile, setup), `${setup}: ${b} alone`);
    assert.ok(trickHeld({ ...pad(), keys: ["m"], connected: false }, profile, setup), `${setup}: M`);
  }
  assert.ok(!trickHeld(undefined, profile));
});

test("round 2 tricks are on the button with blades marked off where they leave the ice", () => {
  const byClip = (set: keyof typeof SHOW_TRICKS) => new Map(SHOW_TRICKS[set].map(t => [t.clip, t]));
  const skating = byClip("skating"), slow = byClip("slow"), air = byClip("air");
  for (const id of ["move.slide.split", "move.slide.hip", "move.slide.spiral", "move.knee-spin"]) {
    assert.equal(skating.get(id)?.off, true, `${id} leaves the ice`);
  }
  for (const id of ["move.eagle.arch", "move.bauer.low", "move.spiral.arabesque-cross", "move.slide.figure-four"]) {
    assert.equal(skating.get(id)?.off, undefined, `${id} stays on the ice`);
  }
  for (const id of ["step.moonwalk", "step.drop-and-pop", "step.disco-point", "step.kick-ball-change", "step.heel-spin-tap"]) {
    assert.ok(slow.has(id), id);
    assert.equal(slow.get(id)?.off, undefined, `${id} stays on the ice`);
  }
  for (const id of ["jump.grand-jete", "jump.star-jump", "jump.arabian", "jump.delayed-stag", "jump.heel-click"]) {
    assert.ok(air.has(id), id);
  }
});
test("step.moonwalk alternates a popped toe pick and a flat blade sliding back", () => {
  const mw = CLIP_BY_ID.get("step.moonwalk")!;
  const zL: number[] = [], zR: number[] = [];
  let maxAnkleDiff = 0, steepestL = 0, steepestR = 0;
  for (let i = 0; i <= 20; i++) {
    const p = sample(mw, (mw.duration * i) / 20, DEFAULT_RIG);
    const j = joints(p, DEFAULT_RIG);
    zL.push(j.ankleL[2]); zR.push(j.ankleR[2]);
    maxAnkleDiff = Math.max(maxAnkleDiff, Math.abs(j.ankleL[1] - j.ankleR[1]));
    steepestL = Math.min(steepestL, Math.asin(p.seg!.footL![1]) * 180 / Math.PI);
    steepestR = Math.min(steepestR, Math.asin(p.seg!.footR![1]) * 180 / Math.PI);
    const minBlade = Math.min(j.ankleL[1], j.ankleR[1]) - DEFAULT_RIG.ankleHeight;
    assert.ok(minBlade > -0.05 && minBlade < 0.05, `blade ${minBlade.toFixed(3)} m at ${i}/20`);
  }
  assert.ok(Math.max(...zL) - Math.min(...zL) > 0.35, "left ankle travels fore-aft");
  assert.ok(Math.max(...zR) - Math.min(...zR) > 0.35, "right ankle travels fore-aft");
  assert.ok(maxAnkleDiff > 0.08, `popped toe lifts clear: ${maxAnkleDiff.toFixed(3)} m`);
  assert.ok(steepestL < -40 && steepestR < -40, `toe pick stays pointed: ${steepestL.toFixed(1)}, ${steepestR.toFixed(1)} deg`);
});

test("chosen tricks lock each set independently and null restores the exact original cycle", () => {
  const t = new ShowTricks(), fast = skating(5), slow = skating(1);
  assert.equal(trickSetFor(fast), "skating");
  assert.equal(trickSetFor(slow), "slow");
  const air = skating(5); air.jump.phase = JUMP_PHASE.Air;
  assert.equal(trickSetFor(air), "air");
  // Choose one trick per set.
  t.choose("skating", 5);
  t.choose("slow", 6);
  t.choose("air", 2);
  assert.equal(t.upcoming("skating").name, SHOW_TRICKS.skating[5].name);
  assert.equal(t.upcoming("skating").chosen, true);
  assert.equal(t.upcoming("slow").name, SHOW_TRICKS.slow[6].name);
  assert.equal(t.upcoming("air").name, SHOW_TRICKS.air[2].name);
  // Repeating the press always runs the chosen trick without advancing auto-cycle.
  for (let rep = 0; rep < 2; rep++) {
    t.tick(fast, true, SIM_DT);
    assert.equal(t.frame()?.name, SHOW_TRICKS.skating[5].name);
    assert.equal(t.trickSeq, rep + 1);
    run(t, fast, false, 2.5);
  }
  t.tick(slow, true, SIM_DT);
  assert.equal(t.frame()?.name, SHOW_TRICKS.slow[6].name);
  run(t, slow, false, 2.5);
  assert.equal(fly(t, skating(5), 2.6, 0).find(f => f !== null)?.name, SHOW_TRICKS.air[2].name);
  // Returning to null resumes auto-cycle from index 0, matching an untouched ShowTricks.
  t.choose("skating", null);
  t.choose("slow", null);
  t.choose("air", null);
  assert.equal(t.upcoming("skating").chosen, false);
  assert.equal(t.upcoming("skating").name, SHOW_TRICKS.skating[0].name);
  t.tick(fast, true, SIM_DT);
  assert.equal(t.frame()?.name, SHOW_TRICKS.skating[0].name);
  // Negative or oversized integer wraps cleanly.
  t.choose("slow", -1);
  assert.equal(t.upcoming("slow").index, SHOW_TRICKS.slow.length - 1);
});

test("trickPickerBindings avoid every bound action and trick button across all five setups", () => {
  const profile = defaultControllerProfile();
  const pad = (keys: string[], ...on: number[]) => ({ axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, (_, i) => on.includes(i) ? 1 : 0), keys, connected: true });
  for (const setup of ["simulation", "explorer", "experimental", "diggate", "repertoire"] as const) {
    const b = trickPickerBindings(profile, setup);
    assert.ok(b.next, `${setup} next binding`);
    assert.ok(b.set, `${setup} set binding`);
    assert.ok(trickPickerHeld(pad(["1"]), profile, setup).cycleSkating);
    assert.ok(trickPickerHeld(pad(["2"]), profile, setup).cycleSlow);
    assert.ok(trickPickerHeld(pad(["3"]), profile, setup).cycleAir);
    assert.ok(trickPickerHeld(pad(["0"]), profile, setup).clear);
  }
  // Simulation: L3+down next (bracket owns plain 13), L3+up set (masked so feet never straighten).
  assert.equal(trickPickerHeld(pad([], 10, 13), profile, "simulation").cycleNext, true);
  assert.equal(trickPickerHeld(pad([], 10, 13), profile, "simulation").maskButton12, false);
  assert.equal(trickPickerHeld(pad([], 10, 12), profile, "simulation").cycleSet, true);
  assert.equal(trickPickerHeld(pad([], 10, 12), profile, "simulation").maskButton12, true);
  assert.equal(trickPickerHeld(pad([], 13), profile, "simulation").cycleNext, false);
  assert.equal(trickHeld(pad([], 10, 13), profile, "simulation"), false);
  assert.equal(trickHeld(pad([], 10, 12), profile, "simulation"), false);
  // Explorer: L3+down next, L3+left set (neither needs masking, neither fires trickHeld or bracket).
  assert.equal(trickPickerHeld(pad([], 10, 13), profile, "explorer").cycleNext, true);
  assert.equal(trickPickerHeld(pad([], 10, 14), profile, "explorer").cycleSet, true);
  assert.equal(trickPickerHeld(pad([], 10, 14), profile, "explorer").maskButton12, false);
  assert.equal(trickHeld(pad([], 10, 13), profile, "explorer"), false);
  assert.equal(trickHeld(pad([], 10, 14), profile, "explorer"), false);
  // Experimental & Dig Gate: LB+up next, RB+up set; LB+RB does neither; button 12 masked when LB!==RB.
  for (const setup of ["experimental", "diggate"] as const) {
    assert.equal(trickPickerHeld(pad([], 4, 12), profile, setup).cycleNext, true);
    assert.equal(trickPickerHeld(pad([], 4, 12), profile, setup).maskButton12, true);
    assert.equal(trickHeld(pad([], 4, 12), profile, setup), false);
    assert.equal(trickPickerHeld(pad([], 5, 12), profile, setup).cycleSet, true);
    assert.equal(trickPickerHeld(pad([], 5, 12), profile, setup).maskButton12, true);
    assert.equal(trickPickerHeld(pad([], 4, 5, 12), profile, setup).cycleNext, false);
    assert.equal(trickPickerHeld(pad([], 4, 5, 12), profile, setup).cycleSet, false);
  }
  // Repertoire: L3+left next, L3+up set (masked); custom binding colliding with L3+left disables pad chord.
  assert.equal(trickPickerHeld(pad([], 10, 14), profile, "repertoire").cycleNext, true);
  assert.equal(trickPickerHeld(pad([], 10, 14), profile, "repertoire").maskButton12, false);
  assert.equal(trickHeld(pad([], 10, 14), profile, "repertoire"), false);
  assert.equal(trickPickerHeld(pad([], 10, 12), profile, "repertoire").cycleSet, true);
  assert.equal(trickPickerHeld(pad([], 10, 12), profile, "repertoire").maskButton12, true);
  assert.equal(trickHeld(pad([], 10, 12), profile, "repertoire"), false);
  const custom = defaultControllerProfile();
  custom.bindings.choctaw = { button: 14, modified: true };
  assert.equal(trickPickerBindings(custom, "repertoire").next, null);
});

test("her legs start where her pelvis is: the hips tilt with the trunk all through every trick, either side", () => {
  // Measured before this test: the hydroblade 75 degrees out, the hip slide 49, the cartwheel 130.
  for (const id of [...Object.values(SHOW_TRICKS).flat().map(t => t.clip), "spin.exit.hydroblade"]) for (const c of [CLIP_BY_ID.get(id)!, CLIP_BY_ID.get(`${id}.mirror`)]) {
    if (!c) continue;
    for (let i = 0; i <= 40; i++) {
      const p = sample(c, c.duration * i / 40);
      if (p.pelvis === undefined || !p.seg?.trunk) continue;
      const mesh = hipsWith(p.seg.trunk), hips = p.pelvisRight ?? [1, 0, 0];
      const dot = mesh[0] * hips[0] + mesh[1] * hips[1] + mesh[2] * hips[2];
      assert.ok(dot > Math.cos(15 * Math.PI / 180), `${c.id} at ${i}/40: hips ${(Math.acos(Math.max(-1, Math.min(1, dot))) * 180 / Math.PI).toFixed(0)} degrees from the pelvis`);
    }
  }
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { SHOW_TRICKS, ShowTricks } from "../game/motion/showtricks.ts";
import { CLIP_BY_ID } from "../game/motion/library.ts";
import { SEGMENTS } from "../game/motion/types.ts";
import { defaultControllerProfile, trickHeld } from "../game/full-controls.ts";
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

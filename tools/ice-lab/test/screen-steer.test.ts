// A stick to the right curves her right ON SCREEN (app/schemes.ts screenTurns).
// The owner, playing on 2026-12-31: "left and right felt like they were backwards or
// something". They were: the sim's lean is positive toward her left, and the stick was
// read straight into it, so right went left — and changed sides again skating backward
// once the stick had been let go. Measured through every setup's own mapping.
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { SIM_DT } from "../sim/params.ts";
import { createState, step } from "../sim/solver.ts";
import { IceGrid } from "../sim/ice.ts";
import { MOVE } from "../sim/types.ts";
import { setupParams, setupInput } from "../game/setups.ts";
import type { Setup } from "../game/setups.ts";
import { gameInput, GAME_PARAMS } from "../game/controls.ts";
import type { GameScheme } from "../game/controls.ts";
import { defaultControllerProfile } from "../game/full-controls.ts";
import { newSchemeState } from "../app/schemes.ts";
import { Ghost, TRICKS } from "../game/ghost.ts";
import { howContext } from "../game/padcourse.ts";
import { STEPS } from "../game/tutorial.ts";
import type { Controls } from "../app/pad.ts";

const SETUPS: Setup[] = ["simulation", "experimental", "diggate", "explorer", "repertoire"];
const exp = (s: Setup) => s === "experimental" || s === "diggate";
const two = (s: Setup) => s === "simulation" || exp(s);
type How = "forward" | "backward" | "held through a three-turn" | "let go after a three-turn";

/** Degrees her travel turned over the last seconds of the run, + to the screen's right (clockwise from above). */
function curve(setup: Setup, x: number, how: How, keys: string[] = [], screen = true) {
  const p = setupParams(setup, 1), s = createState(p, 4), st = newSchemeState(), ice = new IceGrid(400, 400), prof = defaultControllerProfile();
  if (how === "backward") s.vel = { x: -4, y: 0 };
  const turn = how.includes("three-turn");
  let last: number | null = null, deg = 0, back = false;
  for (let k = 0; k < 5 / SIM_DT; k++) {
    const t = k * SIM_DT, off = how.startsWith("let go") && t > 2 && t < 2.4;
    const b = Array(16).fill(0), held = off ? 0 : x;
    if (k < 3 && exp(setup)) b[1] = b[2] = 1;                          // both feet
    if (turn && t >= 1 && t < 1.05) b[exp(setup) ? 0 : 1] = 1;
    const c = { hardware: { axes: [held, 0, two(setup) ? held : 0, 0], buttons: b, keys: off ? [] : keys, connected: !keys.length }, steer: screen ? "screen" : undefined } as Controls;
    step(s, setupInput(c, s, setup, st, p, prof).input, p, SIM_DT, [], ice);
    assert.equal(s.fallen, false, `${setup} ${how} fell at ${t}`);
    const a = Math.atan2(s.vel.y, s.vel.x);
    if (last !== null && t > 3) deg -= Math.atan2(Math.sin(a - last), Math.cos(a - last)) * 180 / Math.PI;
    last = a; back = s.vel.x * s.heading.x + s.vel.y * s.heading.y < 0;
  }
  return { deg, back };
}

for (const how of ["forward", "backward", "held through a three-turn", "let go after a three-turn"] as How[])
  test(`stick right goes right on screen, left goes left: ${how}, every setup`, () => {
    for (const setup of SETUPS) for (const x of [-0.5, 0.5]) {
      const r = curve(setup, x, how);
      assert.equal(r.back, how !== "forward", `${setup}: travelling ${how}`);
      assert.ok(r.deg * Math.sign(x) > 15, `${setup} stick ${x}: ${r.deg.toFixed(0)} degrees right`);
    }
  });

test("the keyboard too: D right, A left", () => {
  for (const setup of SETUPS) for (const how of ["forward", "backward"] as How[]) {
    assert.ok(curve(setup, 0, how, two(setup) ? ["d", "arrowright"] : ["d"]).deg > 15, `${setup} ${how} D`);
    assert.ok(curve(setup, 0, how, two(setup) ? ["a", "arrowleft"] : ["a"]).deg < -15, `${setup} ${how} A`);
  }
});

test("without the flag the sim's own side stands: pilots, ghosts, recordings and the lab are untouched", () => {
  for (const setup of SETUPS) assert.ok(curve(setup, 0.5, "forward", [], false).deg < -15, setup);
});

test("the older schemes: lean and two-foot follow the screen, steering already did", () => {
  const s = createState(GAME_PARAMS, 4);
  const c = { lx: 0, ly: 0, rx: 0, ry: 0, lean: 0.5, pitch: 0, kx: 0, ky: 0, kPrimaryX: 0, kAltX: 0, knee: 0.35, weight: 0.5, carriage: 0, windup: 0 } as Controls;
  const lean = (scheme: GameScheme, over: Partial<Controls>) => gameInput({ ...c, ...over }, s, scheme, newSchemeState()).input.lean;
  assert.ok(lean(0, { steer: "screen" }) < 0 && lean(0, {}) > 0);
  assert.ok(lean(2, { steer: "screen", lx: 0.5, rx: 0.5 }) < 0 && lean(2, { lx: 0.5, rx: 0.5 }) > 0);
  assert.equal(lean(1, { steer: "screen", kx: 1 }), lean(1, { kx: 1 }));
});

test("the lessons' words match: arms the other way from the lean, inside edges the sticks toward each other", () => {
  // The pad the jump lesson describes, said each way, asks the solver for the same thing.
  for (const [setup, sim, screen] of [["repertoire", [0.5, 0, 0.5, 0], [-0.5, 0, 0.5, 0]], ["simulation", [-0.6, 0, 0.6, 0], [0.6, 0, -0.6, 0]]] as const) {
    const p = setupParams(setup), s = createState(p, 4), prof = defaultControllerProfile();
    const ask = (axes: readonly number[], steer?: "screen") =>
      setupInput({ hardware: { axes: [...axes], buttons: Array(16).fill(0), keys: [], connected: true }, steer } as Controls, s, setup, newSchemeState(), p, prof).input;
    assert.deepEqual(ask(screen, "screen"), ask(sim));
  }
  const say = (id: string, setup: Setup, screen: boolean) => STEPS.find(x => x.id === id)!.how(howContext(setup, defaultControllerProfile(), screen));
  assert.match(say("plow", "simulation", false), /sticks apart/);
  assert.match(say("plow", "simulation", true), /sticks toward each other/);
  for (const x of STEPS) for (const setup of SETUPS) assert.doesNotMatch(x.how(howContext(setup, defaultControllerProfile(), true)), /\$\{|the same way \(the arms/, `${x.id} ${setup}`);
});

test("a ghost skates the same either way; only the pad it shows is turned", () => {
  const p = setupParams("experimental"), player = createState(p, 4);
  for (const trick of TRICKS) {
    const a = new Ghost(player, 0, [trick]), b = new Ghost(player, 0, [trick]); b.screen = true;
    let shown = 0;
    for (let i = 0; i < 240; i++) { a.tick(player); b.tick(player); if (a.pressing !== b.pressing) shown++; }
    assert.deepEqual(a.s, b.s, trick.id);
    if (trick.id === "spin") assert.ok(shown > 0, "the spin's entry edge is shown on the other side");
  }
});

test("at a standstill and through a spin the side holds still", () => {
  const p = setupParams("repertoire"), s = createState(p, 0), st = newSchemeState(), prof = defaultControllerProfile();
  const lean = () => setupInput({ hardware: { axes: [0.6, 0, 0, 0], buttons: Array(16).fill(0), keys: [], connected: true }, steer: "screen" } as Controls, s, "repertoire", st, p, prof).input.lean;
  const first = Math.sign(lean());
  for (const v of [0.05, -0.05, 0.1, -0.14]) { s.vel = { x: v, y: 0 }; assert.equal(Math.sign(lean()) || first, first, String(v)); }
  s.move = MOVE.Spin; s.vel = { x: 1, y: 0 };
  for (let a = 0; a < 7; a += 0.3) { s.heading = { x: Math.cos(a), y: Math.sin(a) }; assert.equal(Math.sign(lean()), first, `heading ${a.toFixed(1)}`); }
});

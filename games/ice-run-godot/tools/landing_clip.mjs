// Records one jump landed five ways from the real engine, every tick, for tools/takeoff_atlas.gd:
// clean, under-rotated (a rotation correction), two-footed, stepped out and fallen.
//   node games/ice-run-godot/tools/landing_clip.mjs <out.json>
//
// The same backward toe loop each time (the engine's default params), the outcome made only by
// what the skater does in the air and at touchdown: the arms' pull, the weight between the feet,
// the knee. Each case reports the sim's own landed result, so the atlas shows what it really was.
// Presentation tooling only: nothing here changes the sim.
import {writeFileSync} from 'node:fs';
import {IceEngine} from '../bridge/engine.mjs';
import {createState} from '../runtime/sim/solver.js';
import {NEUTRAL_INPUT} from '../runtime/sim/types.js';
import {supportSignal} from '../runtime/sim/support.js';
import {footPrep} from '../runtime/game/footprep.js';
import {SKINS} from '../runtime/game/appearance.js';

const NAMES = ['T', 'S', 'Lo', 'F', 'Lz', 'A'];
const CALLS = ['clean', 'q', '<', '<<'];
// {name, air input, touchdown input}; a JSON list in argv[3] replaces them, for sweeps.
const CASES = JSON.parse(process.argv[3] ?? 'null') ?? [
  // Found by sweeping (2026-12-13): the arms' pull in the air sets the rotation, the knee
  // and the weight at touchdown the landing. A landing knee of .7 or more starts another load.
  {name: 'clean', air: {carriage: .4}, land: {knee: .65}},
  {name: 'short', air: {carriage: .5}, land: {knee: .65}},
  {name: 'two-foot', air: {carriage: .4}, land: {knee: .65, weight: .5}},
  {name: 'step-out', air: {carriage: .4}, land: {knee: 0}},
  {name: 'fall', air: {carriage: .2}, land: {knee: .65}},
];
const LOAD = 36;
const skin = SKINS.find(k => k.name === 'Northlight') ?? SKINS[0];
const jumps = [];
for (const c of CASES) {
  const e = new IceEngine();
  e.start({mode: 'free'});
  e.state = createState(e.params, 6);
  e.state.pos = {x: 10, y: 18};
  e.state.vel = {x: -e.state.vel.x, y: 0};
  const frames = [];
  let loadAt = -1, takeoffAt = -1, landAt = -1;
  const first = e.state.landed.tick;
  const record = () => {
    const s = e.state, support = supportSignal(s);
    frames.push({low: false, motion: null, support, footPrep: footPrep(s, support), state: JSON.parse(JSON.stringify(s))});
    const at = frames.length - 1;
    if (s.jump.phase === 1 && loadAt < 0) loadAt = at;
    if (s.jump.phase === 2 && takeoffAt < 0) takeoffAt = at;
    if (landAt < 0 && s.landed.tick !== first) landAt = at;
  };
  const run = (ticks, input) => { for (let i = 0; i < ticks; i++) { e.tick({...NEUTRAL_INPUT, ...input(i)}); record(); } };
  run(120, () => ({lean: 0, weight: .5, knee: .35}));
  run(120, () => ({lean: -.25, weight: 1, knee: .6}));
  run(260, i => {
    const s = e.state, air = s.jump.phase === 2, landing = !air && takeoffAt >= 0;
    // Back on the ice the knee stays under the sim's jumpLoadKnee (.7), or it reads as the next jump's load.
    const base = {lean: -.25, weight: 1, knee: i < LOAD ? .95 : i < LOAD + 3 ? 0 : landing ? .5 : .8,
      carriage: i <= LOAD ? 1 : 0, toe: i === LOAD - 2};
    // Touchdown is judged on the tick the blade meets the ice, from that tick's input: the case's
    // landing input starts in the last few centimetres of the fall and holds after.
    const touching = air && s.jump.vz < 0 && s.jump.z < .06;
    if (air && !touching) return {...base, ...c.air, knee: .8};
    // Held half a second, then back to skating on the landing foot.
    const since = landAt >= 0 ? frames.length - 1 - landAt : 0;
    if (touching || (landing && since < 30)) return {...base, ...c.air, ...c.land, carriage: 0};
    return base;
  });
  const s = e.state, landed = s.landed.tick !== first ? s.landed : null;
  jumps.push({name: c.name, landed: landed ? (NAMES[landed.kind] ?? 'Hop') : 'none',
    fall: landed?.fall ?? null, twoFoot: landed?.twoFoot ?? null, stepOut: landed?.stepOut ?? null,
    call: landed ? CALLS[landed.rotationCall] : null, shortBy: landed ? +landed.shortBy.toFixed(3) : null,
    quality: landed ? +landed.landingQuality.toFixed(3) : null, calls: [], loadAt, takeoffAt, landAt, frames});
}
writeFileSync(process.argv[2], JSON.stringify({skin, setup: 'default', jumps,
  // tools/takeoff_atlas.gd: [label, anchor, sim ticks from it]
  moments: [['touchdown', 'land', 1], ['+0.15 s', 'land', 18], ['+0.4 s', 'land', 48], ['+0.8 s', 'land', 96]]}));
console.log(JSON.stringify(jumps.map(({frames, calls, ...j}) => j)));

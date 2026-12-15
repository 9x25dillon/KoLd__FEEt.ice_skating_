// Records the six jumps from the real engine, every tick, for tools/takeoff_atlas.gd:
// toe loop, Salchow, loop, flip, Lutz and Axel, each from its own entry edge.
//   node games/ice-run-godot/tools/takeoff_clip.mjs <out.json>
//
// The engine's default params (jumpDirMode 0: every jump counter-clockwise), so each entry
// makes the jump it is named for; a setup can be tried with --setup=<id>. Backward entries
// start already gliding backward (the velocity reversed), so no turn is needed to reach them.
// Each jump reports the sim's own call (landed.kind) next to what scripts/takeoff_profile.gd
// would have called during the load, so the atlas shows whether the two agree.
// Presentation tooling only: nothing here changes the sim.
import {writeFileSync} from 'node:fs';
import {IceEngine} from '../bridge/engine.mjs';
import {createState} from '../runtime/sim/solver.js';
import {NEUTRAL_INPUT} from '../runtime/sim/types.js';
import {supportSignal} from '../runtime/sim/support.js';
import {footPrep} from '../runtime/game/footprep.js';
import {SKINS} from '../runtime/game/appearance.js';

const NAMES = ['T', 'S', 'Lo', 'F', 'Lz', 'A'];
// scripts/takeoff_profile.gd's call, mirrored for the report (counter-clockwise habit).
const DEFS = [[1, 2, 2, true], [0, 1, 2, false], [1, 2, 2, false], [0, 1, 2, true], [0, 2, 2, true], [0, 2, 1, false]];
const identify = (f, d, s, t) => DEFS.findIndex(x => x[0] === f && x[1] === s && x[2] === d && x[3] === t);
function candidate(st) {
  const J = st.jump; if (J.phase !== 1) return -1;
  const foot = st.supportFoot, b = st.blade[foot]; if (!b || b.code === 255) return -1;
  const dir = (b.code >> 1) & 3, mean = J.setup / Math.max(J.t, 1 / 120);
  const side = (Math.abs(mean) >= .15 ? mean : (foot === 0 ? b.tilt : -b.tilt)) >= 0 ? 2 : 1, toe = !!J.toeInLoad;
  let k = identify(foot, dir, side, toe); if (k < 0 && !toe && Math.abs(mean) >= .15) k = identify(foot, dir, side, true);
  return k;
}
// [name, backward entry, weight (0 left .. 1 right), lean, toe pick]
const ENTRIES = [
  ['T', true, 1, -.25, true], ['S', true, 0, -.25, false], ['Lo', true, 1, -.25, false],
  ['F', true, 0, -.25, true], ['Lz', true, 0, .25, true], ['A', false, 0, .3, false],
];
const LOAD = 36;
const setupArg = process.argv.find(a => a.startsWith('--setup='))?.slice(8);
const skin = SKINS.find(k => k.name === 'Northlight') ?? SKINS[0];
const jumps = [];
for (const [name, backward, weight, lean, toe] of ENTRIES) {
  const e = new IceEngine();
  if (setupArg) e.configure({setup: setupArg});
  e.start({mode: 'free'});
  e.state = createState(e.params, 6);
  e.state.pos = {x: backward ? 10 : -10, y: 18};
  if (backward) e.state.vel = {x: -e.state.vel.x, y: 0};
  const frames = [], calls = [];
  let loadAt = -1, takeoffAt = -1;
  const record = () => {
    const s = e.state, support = supportSignal(s);
    frames.push({low: false, motion: null, support, footPrep: footPrep(s, support), state: JSON.parse(JSON.stringify(s))});
    if (s.jump.phase === 1 && loadAt < 0) loadAt = frames.length - 1;
    if (s.jump.phase === 2 && takeoffAt < 0) takeoffAt = frames.length - 1;
    if (s.jump.phase === 1) {
      const now = candidate(s), held = calls.at(-1) ?? -1;   // scripts/takeoff_profile.gd may_become()
      calls.push(now < 0 || held < 0 || held === now || (held === 2 && now === 0) || (held === 1 && now === 3) ? now : held);
    }
  };
  const run = (ticks, input) => { for (let i = 0; i < ticks; i++) { e.tick({...NEUTRAL_INPUT, ...input(i)}); record(); } };
  run(120, () => ({lean: 0, weight: .5, knee: .35}));
  run(120, () => ({lean, weight, knee: .6}));
  const first = e.state.landed.tick;
  run(200, i => {
    const air = e.state.jump.phase === 2, loading = i < LOAD;
    return {lean, weight, knee: loading ? .95 : i < LOAD + 3 ? 0 : .8,
      carriage: !air && (loading || i === LOAD) ? 1 : 0, toe: toe && i === LOAD - 2};
  });
  const s = e.state, landed = s.landed.tick !== first ? s.landed : null;
  const seen = [...new Set(calls.filter(k => k >= 0))].map(k => NAMES[k]);
  jumps.push({name, landed: landed ? (NAMES[landed.kind] ?? 'Hop') : 'none', fall: landed?.fall ?? null,
    calls: seen, loadAt, takeoffAt, frames});
}
writeFileSync(process.argv[2], JSON.stringify({skin, setup: setupArg ?? 'default', jumps}));
console.log(JSON.stringify(jumps.map(j => ({name: j.name, landed: j.landed, fall: j.fall, calls: j.calls.join('>'), loadAt: j.loadAt, takeoffAt: j.takeoffAt, frames: j.frames.length}))));

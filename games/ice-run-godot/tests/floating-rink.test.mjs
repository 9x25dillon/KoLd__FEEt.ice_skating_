import './own-saves.mjs';
import {test} from 'node:test';
import {QUIET_PADS} from './quiet-pads.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {IceEngine,emptyControls} from '../bridge/engine.mjs';
import {verifyReplay,parseReplay} from '../runtime/sim/replay.js';
import {FLOATING_TILT,BEACONS,FLOATING_UPHILL_STALL} from '../runtime/game/floating.js';

// The floating rink natively (game/floating.ts, sim rinkTilt): the bridge skates the drill,
// and the Godot client draws its beacons and tilts the sheet it is told about.

test('floating mode tilts the sim, samples the beacon drill and sends its view', () => {
 const e = new IceEngine();
 assert.equal(e.catalog().floatingBeacons.length, BEACONS.length);
 assert.ok(e.catalog().floatingBeacons.every(b => b.r > 0 && Number.isFinite(b.x) && Number.isFinite(b.y)));
 let f = e.start({mode: 'floating'});
 assert.equal(e.params.rinkTilt, FLOATING_TILT.rinkTilt);
 assert.equal(e.params.rinkTiltPeriod, FLOATING_TILT.rinkTiltPeriod);
 assert.ok(f.floating, 'the frame carries the drill');
 assert.equal(f.floating.index, 0);
 assert.equal(f.floating.total, BEACONS.length);
 assert.equal(f.floating.best, null);
 for (let i = 0; i < 12; i++) f = e.advance(emptyControls(), 12);
 assert.ok(f.floating.elapsed > 0.5, 'the clock runs');
 assert.ok(f.floating.angle > 0 && f.floating.angle <= FLOATING_TILT.rinkTilt * (1 + FLOATING_TILT.rinkTiltNod) + 1e-12, `angle ${f.floating.angle}`);
 assert.ok(Number.isFinite(f.floating.downhill));
 assert.ok(['downhill', 'uphill', 'across'].includes(f.floating.slope));
 assert.match(f.floating.title, /^Beacon 1 of 8$/);
 // The tilt is in Params, so the run's replay skates the same slope.
 const clip = parseReplay(e.exportReplay());
 assert.equal(clip.initial.params.rinkTilt, FLOATING_TILT.rinkTilt);
 assert.equal(verifyReplay(clip).divergence, null, 'the tilted run replays tick for tick');
});

test('every other mode stays level, and a saved best reaches the drill only if it is a real time', () => {
 const e = new IceEngine();
 let f = e.start({mode: 'free'});
 assert.equal(e.params.rinkTilt, 0);
 assert.equal(f.floating, null);
 f = e.start({mode: 'floating', floatingBest: 41.5});
 assert.equal(f.floating.best, 41.5);
 for (const bad of [-3, 0, NaN, 'fast', null]) assert.equal(e.start({mode: 'floating', floatingBest: bad}).floating.best, null);
 f = e.start({mode: 'circuit'});
 assert.equal(e.params.rinkTilt, 0, 'leaving the floating rink levels the sheet again');
 assert.equal(f.floating, null);
});

test('the Godot client offers the floating rink, draws its beacons, tilts the deck and keeps the best', () => {
 const main = readFileSync(new URL('../scripts/main.gd', import.meta.url), 'utf8');
 const arena = readFileSync(new URL('../scripts/arena.gd', import.meta.url), 'utf8');
 assert.match(main, /start_game\("floating"/);
 assert.match(main, /frame\.mode == "floating"/);
 assert.match(main, /"floatingBest"/);
 assert.match(main, /floating_best/);
 assert.match(main, /deck\.transform/);
 assert.match(arena, /floatingBeacons/);
});

// Headless Godot: the real main.gd and arena.gd against a bridge frame (tests/review_controller.gd, REVIEW_MODE=floating).
import {spawn, spawnSync} from 'node:child_process';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const godot = process.env.GODOT_BIN || 'godot4';
const needsGodot = spawnSync(godot, ['--version'], {encoding: 'utf8'}).status === 0 ? false : `no Godot (${godot})`;

test('headless Godot tilts the deck the sim\'s way, reads the drill and lights the next beacon', {skip: needsGodot, timeout: 180000}, async () => {
  const e = new IceEngine();
  e.start({mode: 'floating'});
  let frame;
  for (let i = 0; i < 40; i++) frame = e.advance(emptyControls(), 12);
  const path = join(mkdtempSync(join(tmpdir(), 'floating-')), 'fixture.json');
  writeFileSync(path, JSON.stringify({catalog: e.catalog(), frame}));
  const out = await new Promise((resolve, reject) => {
    const child = spawn(godot, ['--headless', '--path', root, '--script', 'res://tests/review_controller.gd'], {
      env: {...process.env, ...QUIET_PADS, REVIEW_MODE: 'floating', REVIEW_FLOATING: path}, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let text = '';
    child.stdout.on('data', d => { text += d; });
    child.stderr.on('data', d => { text += d; });
    child.on('error', reject);
    child.on('close', () => resolve(text));
  });
  for (const name of ['floating_fixture_loaded', 'floating_deck_angle', 'floating_low_side_downhill', 'floating_camera_follows_deck', 'floating_hud', 'floating_best_kept', 'floating_level_elsewhere', 'floating_beacons']) {
    const m = out.match(new RegExp(`^CHECK ${name} (PASS|FAIL) (.*)$`, 'm'));
    assert.ok(m, `${name} ran\n${out.slice(-3000)}`);
    assert.equal(m[1], 'PASS', `${name}: ${m[2]}`);
  }
});

// The owner, 2026-12-18: visible, but never so steep that skating uphill is impossible. Measured through the
// bridge in Simulation (the weakest pusher of the setups a tapped A drives), from 0.5 m/s, A every other 0.1 s,
// on a held slope (no precession, no nod) with +x uphill: the drill's peak is climbable, the recorded stall is not.
function simulationClimb(angle) {
  const pad = on => { const b = Array(16).fill(0); if (on) b[0] = 1; return {connected: true, axes: [0, 0, 0, 0], buttons: b, keys: []}; };
  const e = new IceEngine(); e.configure({setup: 'simulation', cruise: false}); e.start({mode: 'floating'});
  e.params = {...e.params, rinkTilt: -angle, rinkTiltPeriod: 1e9, rinkTiltNod: 0}; e.state.vel = {x: 0.5, y: 0};
  for (let i = 0; i < 400; i++) { e.advance({hardware: pad(i % 2 === 0)}, 12); if (e.state.pos.x >= 20) return (i + 1) / 10; }
  return null;
}
test('measured: Simulation still climbs the drill\'s steepest moment, and stalls at the recorded limit', () => {
  const peak = FLOATING_TILT.rinkTilt * (1 + FLOATING_TILT.rinkTiltNod);
  const t = simulationClimb(peak);
  assert.ok(t !== null && t < 20, `20 m up ${(peak * 180 / Math.PI).toFixed(2)}° took ${t}`);
  assert.equal(simulationClimb(FLOATING_UPHILL_STALL), null, 'FLOATING_UPHILL_STALL is where uphill stops');
});

// Experimental and Dig Gate push with the legs (2026-12-21): the same held slope, from 0.5 m/s, a closed-loop
// pilot pumping LT then RT full for 8 ticks, 0.3 s apart, both sticks holding the uphill line (heading error
// and drift off it). Measured: the drill's peak in 7.7 s, Simulation's stall in 9.3 s, 14° in 19.7 s; 17° stalls.
function legPumpClimb(setup, angle) {
  const e = new IceEngine(); e.configure({setup, cruise: false}); e.start({mode: 'floating'});
  e.params = {...e.params, rinkTilt: -angle, rinkTiltPeriod: 1e9, rinkTiltNod: 0}; e.state.vel = {x: 0.5, y: 0};
  for (let k = 0; k < 40 * 120; k++) {
    const s = e.state, b = Array(16).fill(0), j = k % 72;
    if (j < 8) b[6] = 1; else if (j >= 36 && j < 44) b[7] = 1;
    const v = Math.hypot(s.vel.x, s.vel.y), forward = s.vel.x * s.heading.x + s.vel.y * s.heading.y >= 0;
    const line = v > 0.4 && forward ? Math.atan2(s.vel.y, s.vel.x) : Math.atan2(s.heading.y, s.heading.x);
    const stick = Math.max(-0.6, Math.min(0.6, -line - 0.05 * s.pos.y));
    e.advance({hardware: {connected: true, axes: [stick, 0, stick, 0], buttons: b, keys: []}}, 1);
    if (e.state.fallen) return 'fell';
    if (e.state.pos.x >= 20) return (k + 1) / 120;
  }
  return null;
}
test('measured: Experimental and Dig Gate pump up the drill\'s peak and past Simulation\'s stall, and stop by 17°', () => {
  const peak = FLOATING_TILT.rinkTilt * (1 + FLOATING_TILT.rinkTiltNod);
  for (const setup of ['experimental', 'diggate']) {
    const t = legPumpClimb(setup, peak), past = legPumpClimb(setup, FLOATING_UPHILL_STALL);
    assert.ok(typeof t === 'number' && t < 12, `${setup}: 20 m up ${(peak * 180 / Math.PI).toFixed(2)}° took ${t}`);
    assert.ok(typeof past === 'number', `${setup}: legs climb Simulation's ${(FLOATING_UPHILL_STALL * 180 / Math.PI).toFixed(1)}° stall (${past}), so Simulation binds`);
    assert.equal(legPumpClimb(setup, 17 * Math.PI / 180), null, `${setup}: 17° is where pumping uphill stops`);
  }
});

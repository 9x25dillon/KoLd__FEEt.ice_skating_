// The router's tiers natively (game/tiers.ts; the owner, 2026-12-16: Club / Novice / Senior as their own
// assist choice). The bridge takes a tier and lets it set the steadying hand and the boards assist inside
// what the setup allows; main.gd's settings page cycles it and moves the balance assist to the tier's.
import './own-saves.mjs';
import {QUIET_PADS} from './quiet-pads.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn, spawnSync} from 'node:child_process';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {IceEngine} from '../bridge/engine.mjs';

test('the bridge lists the tiers and lets a chosen one set the hand and the boards, inside the setup', () => {
  const e = new IceEngine();
  const tiers = e.catalog().tiers;
  assert.deepEqual(tiers.map(t => [t.id, t.balanceAssist, t.steadyingHand, t.boardsAssist]),
    [['club', 1, 'light', 1], ['novice', 0.75, 'light', 0], ['senior', 0.5, 'off', 0]]);
  assert.equal(tiers[0].within.simulation.steadyingHand, 'off', 'Simulation promises minimal assistance');
  e.configure({setup: 'explorer'});
  let f = e.start({mode: 'free'});
  assert.equal(f.tier, null);
  assert.equal(e.params.boardsAssistMode, 0, 'no tier: today\'s game');
  assert.equal(e.steadyLevel(), 'light');
  e.configure({tier: 'senior'});
  assert.equal(e.steadyLevel(), 'off');
  e.configure({tier: 'club'});
  f = e.start({mode: 'free'});
  assert.equal(f.tier, 'club');
  assert.equal(e.params.boardsAssistMode, 1, 'Club adds the boards assist');
  assert.equal(f.steady.level, 'light');
  e.configure({steady: 'firm'});
  assert.equal(e.steadyLevel(), 'firm', 'a hand set by hand wins over the tier');
  e.configure({steady: null, setup: 'simulation'});
  f = e.start({mode: 'free'});
  assert.equal(e.steadyLevel(), 'off');
  assert.equal(e.params.boardsAssistMode, 0, 'no tier turns them back on in Simulation');
  e.configure({setup: 'explorer'});
  e.start({mode: 'showcase', character: 'career', program: ['glide']});
  assert.equal(e.params.boardsAssistMode, 0, 'never for the computer\'s showcase');
  e.configure({tier: null});
  assert.equal(e.start({mode: 'free'}).tier, null);
  assert.throws(() => e.configure({tier: 'show'}), /Unknown assist tier/);
  assert.throws(() => e.configure({tier: 'patch'}), /Unknown assist tier/);
});

const root = fileURLToPath(new URL('..', import.meta.url));
const godot = process.env.GODOT_BIN || 'godot4';
const needsGodot = spawnSync(godot, ['--version'], {encoding: 'utf8'}).status === 0 ? false : `no Godot (${godot})`;

test('headless Godot: the settings page cycles the tiers, moves the assist and keeps the choice', {skip: needsGodot, timeout: 180000}, async () => {
  const path = join(mkdtempSync(join(tmpdir(), 'tiers-')), 'fixture.json');
  writeFileSync(path, JSON.stringify({catalog: new IceEngine().catalog()}));
  const out = await new Promise((resolve, reject) => {
    const child = spawn(godot, ['--headless', '--path', root, '--script', 'res://tests/review_controller.gd'], {
      env: {...process.env, ...QUIET_PADS, REVIEW_MODE: 'tiers', REVIEW_TIERS: path}, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let text = '';
    child.stdout.on('data', d => { text += d; });
    child.stderr.on('data', d => { text += d; });
    child.on('error', reject);
    child.on('close', () => resolve(text));
  });
  for (const name of ['tiers_fixture_loaded', 'tiers_button', 'tiers_cycle_explorer', 'tiers_back_to_none', 'tiers_minimal_setup_keeps_hand_off', 'tiers_saved']) {
    const m = out.match(new RegExp(`^CHECK ${name} (PASS|FAIL) (.*)$`, 'm'));
    assert.ok(m, `${name} ran\n${out.slice(-3000)}`);
    assert.equal(m[1], 'PASS', `${name}: ${m[2]}`);
  }
});

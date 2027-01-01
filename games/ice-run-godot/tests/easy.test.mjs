// Easy mode in the bridge (game/easy.ts; the owner, 2026-12-17): configure({easy}) lays the easy
// params over whatever the setup, tier and mode chose, sets the firm hand unless the player picked
// one, and Blade Explorer's lean assist at its top. Never the computer's showcase.
import './own-saves.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {IceEngine,emptyControls} from '../bridge/engine.mjs';
import {QUIET_PADS} from './quiet-pads.mjs';
import {spawn, spawnSync} from 'node:child_process';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

test('off by default: nobody who never turns it on sees a change', () => {
  const e = new IceEngine();
  assert.equal(e.easy, false);
  e.configure({setup: 'simulation'});
  e.start({mode: 'free'});
  assert.equal(e.params.slipMode, 1);
  assert.equal(e.params.boardsAssistMode, 0);
  assert.equal(e.steadyLevel(), 'off');
});

test('on: the run skates with the assisted balance, no blade catches, the boards assist and the firm hand', () => {
  const e = new IceEngine();
  e.configure({setup: 'simulation', easy: true});
  e.start({mode: 'free'});
  assert.equal(e.params.slipMode, 0);
  assert.equal(e.params.torqueMode, 0);
  assert.equal(e.params.fallAuthorityCredit, 1);
  assert.equal(e.params.jumpAssist, 0.8);
  assert.equal(e.params.boardsAssistMode, 1);
  assert.equal(e.steadyLevel(), 'firm');
  assert.equal(e.hand.strength, 1);
  e.configure({steady: 'light'});
  assert.equal(e.steadyLevel(), 'light', 'a hand the player picks still wins');
  e.configure({steady: null, setup: 'explorer'});
  assert.equal(e.leanAssistance(), 1, "Explorer's lean assist at its top");
  e.configure({easy: false});
  assert.equal(e.leanAssistance(), 0.75, "the player's own assistance comes back");
});

test('never for the computer\'s showcase, and a bad value is refused', () => {
  const e = new IceEngine();
  e.configure({setup: 'explorer', easy: true});
  e.start({mode: 'showcase', character: 'career', program: ['glide']});
  assert.equal(e.params.slipMode, 1, 'the pilot skates Simulation as always');
  assert.throws(() => e.configure({easy: 'yes'}), /easy mode/);
});

// Easy runs are tagged (the owner, 2026-12-18): the run keeps the switch it started with, and the frame,
// the result and every record it sets say Easy. A replay is never tagged.
test('the run in progress is tagged with the switch it started with, never the showcase or a replay', () => {
  const e = new IceEngine();
  e.configure({setup: 'explorer', easy: true});
  let f = e.start({mode: 'free'});
  assert.equal(f.easy, true);
  assert.equal(f.easyOn, true);
  e.configure({easy: false});
  f = e.snapshot();
  assert.equal(f.easy, true, 'the run keeps the params it was laid with');
  assert.equal(f.easyOn, false);
  e.result = {title: 'x', detail: ''};
  assert.equal(e.snapshot().result.easy, true, 'its result says Easy');
  assert.equal(e.start({mode: 'free'}).easy, false);
  e.result = {title: 'x', detail: ''};
  assert.equal('easy' in e.snapshot().result, false);
  const rec = new IceEngine();
  rec.start({mode: 'free'});
  for (let i = 0; i < 4; i++) rec.advance(emptyControls(), 12);
  const replay = rec.exportReplay();
  e.configure({easy: true});
  e.start({mode: 'showcase', character: 'career', program: ['glide']});
  assert.equal(e.snapshot().easy, false, 'never the computer\'s showcase');
  assert.equal(e.replay(replay).easy, false, 'a replay is never tagged');
});

test('an arcade climb with a round on Easy goes on the board tagged', () => {
  const e = new IceEngine();
  e.configure({easy: true});
  e.arcadeStart('career');
  const target = e.arcade.current.target;
  let a = e.arcadeResult({segmentScore: target + 1, complete: true});
  assert.equal(a.won, true);
  while (!a.over) a = e.arcadeResult({segmentScore: 0, complete: false});
  assert.ok(a.place >= 1);
  assert.equal(e.snapshot().board[a.place - 1].easy, true);
});

test("the floating best's Easy tag reaches the course, so its hint says so", () => {
  const e = new IceEngine();
  e.start({mode: 'floating', floatingBest: 40, floatingBestEasy: true});
  assert.equal(e.floating.bestEasy, true);
  e.start({mode: 'floating', floatingBest: 40});
  assert.equal(e.floating.bestEasy, false);
});

const root = fileURLToPath(new URL('..', import.meta.url));
const godot = process.env.GODOT_BIN || 'godot4';
const needsGodot = spawnSync(godot, ['--version'], {encoding: 'utf8'}).status === 0 ? false : `no Godot (${godot})`;

test('headless Godot: Easy mode on Home and Settings, saved, and its tags on the board and the result', {skip: needsGodot, timeout: 180000}, async () => {
  const e = new IceEngine();
  e.configure({easy: true});
  e.arcadeStart('career');
  let a = e.arcadeResult({segmentScore: e.arcade.current.target + 1, complete: true});
  while (!a.over) a = e.arcadeResult({segmentScore: 0, complete: false});
  e.start({mode: 'free'});
  e.result = {title: 'Free skate', detail: '', complete: true};
  e.finished = true;
  const path = join(mkdtempSync(join(tmpdir(), 'easy-')), 'fixture.json');
  writeFileSync(path, JSON.stringify({catalog: e.catalog(), frame: e.snapshot()}));
  const out = await new Promise((resolve, reject) => {
    const child = spawn(godot, ['--headless', '--path', root, '--script', 'res://tests/review_controller.gd'], {
      env: {...process.env, ...QUIET_PADS, REVIEW_MODE: 'easy', REVIEW_EASY: path}, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let text = '';
    child.stdout.on('data', d => { text += d; });
    child.stderr.on('data', d => { text += d; });
    child.on('error', reject);
    child.on('close', () => resolve(text));
  });
  for (const name of ['easy_fixture_loaded', 'easy_settings_button', 'easy_toggles_and_saves', 'easy_home_button', 'easy_paused_free_restarts', 'easy_board_tag', 'easy_result_tag']) {
    const m = out.match(new RegExp(`^CHECK ${name} (PASS|FAIL) (.*)$`, 'm'));
    assert.ok(m, `${name} ran\n${out.slice(-3000)}`);
    assert.equal(m[1], 'PASS', `${name}: ${m[2]}`);
  }
});

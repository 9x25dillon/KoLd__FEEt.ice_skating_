// The figure-eight carving drill and the router's tier offer, natively (game/carvefeel.ts, app/router.ts,
// game/tieroffer.ts; the owner 2026-12-16: tiers the player accepts or overrides, so D4's router accuracy
// can be measured). The bridge skates the drill, keeps the router's records in router-v1.json, and the
// result carries the reading; Godot draws the figure, and its result page offers the tiers.
import './own-saves.mjs';
import {QUIET_PADS} from './quiet-pads.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, mkdtempSync, writeFileSync} from 'node:fs';
import {spawn, spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {IceEngine,emptyControls} from '../bridge/engine.mjs';
import {HISTORY_KEY} from '../runtime/app/router.js';
import {DECISIONS_KEY} from '../runtime/game/tiers.js';
import {PLAYED_KEY} from '../runtime/game/tieroffer.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const godot = process.env.GODOT_BIN || 'godot4';
const needsGodot = spawnSync(godot, ['--version'], {encoding: 'utf8'}).status === 0 ? false : `no Godot (${godot})`;

const skate = (e, seconds) => {
  let f;
  for (let i = 0; i < Math.ceil(seconds * 120 / 12) && !e.finished; i++) f = e.advance(emptyControls(), 12);
  return f ?? e.snapshot();
};

test('the drill runs its 30 s, an unfinished figure is not read, and the result says how many to go', () => {
  const e = new IceEngine();
  assert.deepEqual(e.catalog().carveCircles.map(c => [c.x, c.y, c.r]), [[0, 6, 6], [0, 18, 6]]);
  let f = e.start({mode: 'carvefeel'});
  assert.ok(f.carve, 'the frame carries the drill');
  assert.equal(f.carve.seconds, 30);
  // seconds is the time left: one second of ticks takes one second off it.
  for (let i = 0; i < 10; i++) f = e.advance(emptyControls(), 12);
  assert.ok(Math.abs(f.carve.seconds - 29) < 1e-9 && Math.abs(f.carve.elapsed - 1) < 1e-9, `${f.carve.seconds} left, ${f.carve.elapsed} gone`);
  f = skate(e, 31);
  assert.equal(f.finished, true);
  assert.equal(f.result.title, 'Carving feel — figure eight');
  assert.match(f.result.detail, /Time 30\.0 s · RMS deviation/);
  assert.equal(f.result.counted, false, 'standing still never finishes the figure');
  assert.equal(f.result.tierOffer.kind, 'reading');
  assert.equal(f.result.tierOffer.toGo, 5);
  assert.throws(() => e.tierDecision({chosen: 'club'}), /No tier offer is open/);
  assert.ok(JSON.parse(e.routerSerialize())[PLAYED_KEY] >= 30, 'seconds skated are kept');
});

test('with five clean figures kept, the drill offers every tier, and the answer is recorded and taken', () => {
  const figures = Array.from({length: 5}, () => ({rms: 1.4, edgeShare: 0.4, drift: 0.9}));
  const e = new IceEngine(null, null, null, null, JSON.stringify({[HISTORY_KEY]: JSON.stringify(figures)}));
  e.start({mode: 'carvefeel'});
  let f = skate(e, 31);
  const offer = f.result.tierOffer;
  assert.equal(offer.kind, 'offer');
  assert.equal(offer.recommended, 'club');
  assert.deepEqual(offer.choices.map(c => [c.id, c.name, c.recommended]), [['club', 'Club', true], ['novice', 'Novice', false], ['senior', 'Senior', false]]);
  assert.match(offer.text, /^Edges kept slipping.*Club looks like the right place to start — you can change this whenever you like\.$/);
  assert.throws(() => e.tierDecision({chosen: 'patch'}), /Unknown assist tier/);
  f = e.tierDecision({chosen: 'senior'});
  assert.equal(f.tier, 'senior', 'an override is taken');
  assert.equal(f.result.tierOffer.kind, 'chosen');
  assert.match(f.result.tierOffer.text, /^Skating as Senior\./);
  assert.throws(() => e.tierDecision({chosen: 'club'}), /No tier offer is open/, 'one answer per offer');
  const saved = JSON.parse(e.routerSerialize());
  assert.deepEqual(JSON.parse(saved[DECISIONS_KEY]), [{recommended: 'club', chosen: 'senior', withinFirstHour: true}]);
  // The records outlive the session: a new engine from router-v1.json reads the same history and answers.
  const again = new IceEngine(null, null, null, null, e.routerSerialize());
  assert.equal(again.routerHistory.length, 5);
  assert.equal(again.routerDecisions.length, 1);
  assert.ok(again.played >= 30);
});

test('a damaged router-v1.json is an empty record, never a crash', () => {
  for (const bad of ['not json', '[]', '{"edgework-figure8-router/1": "{"}', 'null']) {
    const e = new IceEngine(null, null, null, null, bad);
    assert.equal(e.routerHistory.length, 0);
    assert.equal(e.start({mode: 'carvefeel'}).carve.seconds, 30);
  }
});

test('the host keeps router-v1.json, Godot offers the drill, draws the figure and the tier buttons', () => {
  const host = readFileSync(new URL('../bridge/host.mjs', import.meta.url), 'utf8');
  assert.match(host, /router-v1\.json/);
  assert.match(host, /case 'tierDecision'/);
  const main = readFileSync(new URL('../scripts/main.gd', import.meta.url), 'utf8');
  const arena = readFileSync(new URL('../scripts/arena.gd', import.meta.url), 'utf8');
  assert.match(main, /start_game\("carvefeel"\)/);
  assert.match(main, /frame\.mode == "carvefeel"/);
  assert.match(main, /"tierDecision"/);
  assert.match(arena, /carveCircles/);
});

test('headless Godot: the HUD counts the figure down, the rings light the lobe, the result page offers the tiers', {skip: needsGodot, timeout: 180000}, async () => {
  const figures = Array.from({length: 5}, () => ({rms: 1.4, edgeShare: 0.4, drift: 0.9}));
  const e = new IceEngine(null, null, null, null, JSON.stringify({[HISTORY_KEY]: JSON.stringify(figures)}));
  const catalog = e.catalog();
  e.start({mode: 'carvefeel'});
  const running = e.advance(emptyControls(), 12);
  const offered = skate(e, 31);
  const path = join(mkdtempSync(join(tmpdir(), 'carve-')), 'fixture.json');
  writeFileSync(path, JSON.stringify({catalog, running, offered}));
  const out = await new Promise((resolve, reject) => {
    const child = spawn(godot, ['--headless', '--path', root, '--script', 'res://tests/review_controller.gd'], {
      env: {...process.env, ...QUIET_PADS, REVIEW_MODE: 'carvefeel', REVIEW_CARVE: path}, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let text = '';
    child.stdout.on('data', d => { text += d; });
    child.stderr.on('data', d => { text += d; });
    child.on('error', reject);
    child.on('close', () => resolve(text));
  });
  for (const name of ['carve_fixture_loaded', 'carve_hud', 'carve_circles', 'carve_offer_buttons', 'carve_answer_sent', 'carve_settings_follow']) {
    const m = out.match(new RegExp(`^CHECK ${name} (PASS|FAIL) (.*)$`, 'm'));
    assert.ok(m, `${name} ran\n${out.slice(-3000)}`);
    assert.equal(m[1], 'PASS', `${name}: ${m[2]}`);
  }
});

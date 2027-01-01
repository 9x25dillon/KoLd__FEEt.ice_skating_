// Hair that swings (fx/hair.gd): what a ponytail and a braid do when their skater stands, glides and spins.
import './own-saves.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const godot = process.env.GODOT_BIN || 'godot4';
const none = spawnSync(godot, ['--version'], {encoding: 'utf8'}).status !== 0 && `no Godot (${godot})`;

test('long hair hangs, trails a glide and stands out in a spin, at any frame rate; short hair and every other bone stay as they were', {skip: none, timeout: 90000}, () => {
  const run = spawnSync(godot, ['--headless', '--path', root, '--script', 'tools/hair_check.gd'], {encoding: 'utf8', timeout: 80000});
  const out = `${run.stdout}${run.stderr}`;
  assert.doesNotMatch(out, /SCRIPT ERROR|Parse Error/);
  const seen = Object.fromEntries([...out.matchAll(/^HAIR (.*)$/gm)].map(m => JSON.parse(m[1])).map(r => [r.model, r]));
  assert.deepEqual(Object.values(seen).filter(r => r.swings).map(r => r.model), ['skater-athlete', 'skater-rival-katya']);
  assert.deepEqual(Object.values(seen).filter(r => !r.swings).map(r => r.model), ['skater-rival-noor', 'coach-mara']);
  for (const r of Object.values(seen)) {
    assert.ok(r.others_still, `${r.model}: a bone that is not hair moved`);
    if (!r.swings) continue;
    assert.ok(r.hang.up < -70, `${r.model}: standing, the tail points ${r.hang.up} degrees up`);
    assert.ok(r.glide.up > r.hang.up + 15 && Math.abs(r.glide.round) < 10, `${r.model}: at 8 m/s it does not trail`);
    const spins = [r.spin30, r.spin60, r.spin144];
    for (const s of spins) assert.ok(s.up > -15 && Math.abs(s.round) < 45, `${r.model}: four turns a second, ${s.up} up and ${s.round} round`);
    assert.ok(Math.max(...spins.map(s => s.round)) - Math.min(...spins.map(s => s.round)) < 12, `${r.model}: it depends on the frame rate`);
    for (const s of [r.hang, r.glide, ...spins]) {
      assert.ok(s.inside < .024, `${r.model}: the middle of the tail goes ${s.inside} m past where the hair lies against her`);
      assert.ok(s.stretched < .2, `${r.model}: a link is ${s.stretched} longer or shorter than it is`);
    }
    assert.ok(r.held < 1e-4, `${r.model}: held, it moved`);
    for (const cut of ['bow', 'sit']) assert.ok(r[cut] < -15, `${r.model}: a new pose (${cut}) throws the tail to ${r[cut]} degrees up`);
    for (const moment of ['start', 'stall']) assert.ok(r[moment] < r.glide.up + 12, `${r.model}: gliding, a ${moment} throws the tail to ${r[moment]} degrees up, not ${r.glide.up}`);
  }
  // One each, on the bench and on the podium; it swings (true) if there is enough of it.
  assert.deepEqual(JSON.parse(out.match(/^GIVEN (.*)$/m)[1]), {'bench skater-athlete': [true], 'bench coach-mara': [false], 'podium skater-rival-noor': [false], 'podium skater-athlete': [true]});
});

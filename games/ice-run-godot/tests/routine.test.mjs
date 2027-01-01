// Routines measured from video (docs/video-routine.md): what the client is handed, and that the stage gives back
// what it borrowed.
import './own-saves.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {LAYOUT, ROUTINE_SCHEMA, SEGMENTS, toRoutine, write} from '../tools/routine.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const shelf = readdirSync(`${root}fx/routines`).filter(f => f.endsWith('.json'));
const at = name => LAYOUT.indexOf(name);
const segment = (row, name) => row.slice(at(`${name}.x`), at(`${name}.x`) + 3);

test('every routine on the shelf can be played: one full row a frame, bones of one length, no jump in the turning', () => {
  assert.ok(shelf.length > 0);
  for (const file of shelf) {
    const r = JSON.parse(readFileSync(`${root}fx/routines/${file}`, 'utf8'));
    assert.equal(r.schema, ROUTINE_SCHEMA);
    assert.equal(`${r.id}.json`, file);
    assert.deepEqual(r.layout, LAYOUT);
    assert.ok(r.fps > 0 && r.frames.length > r.fps);
    r.frames.forEach((row, i) => {
      assert.equal(row.length, LAYOUT.length, `${file} frame ${i}`);
      assert.ok(row.every(Number.isFinite), `${file} frame ${i}`);
      for (const s of SEGMENTS) assert.ok(Math.abs(Math.hypot(...segment(row, s)) - 1) < .01, `${file} frame ${i} ${s}`);
      if (i) assert.ok(Math.abs(row[at('yaw')] - r.frames[i - 1][at('yaw')]) < Math.PI / 3, `${file} frame ${i} turns too far at once`);
    });
  }
});

test('a routine names the video it came from: its author, its licence and where to find it', () => {
  for (const file of shelf) {
    const r = JSON.parse(readFileSync(`${root}fx/routines/${file}`, 'utf8'));
    assert.match(r.credit, /CC BY/, file);
    assert.match(r.source, /^https:\/\//, file);
    assert.match(r.license, /^https:\/\/creativecommons\.org\//, file);
  }
});

test('a jump is off the ice for as long as falling that far takes, and starts and ends on it', () => {
  for (const file of shelf) {
    const r = JSON.parse(readFileSync(`${root}fx/routines/${file}`, 'utf8'));
    if (r.lens.track) assert.ok(r.lens.track.length === r.frames.length && r.lens.track.flat().every(Number.isFinite), file);
    if (!r.air) continue;
    assert.equal(r.air.length, r.frames.length, file);
    assert.ok(r.air.every(h => h >= 0) && r.air[0] === 0 && r.air.at(-1) === 0, file);
    for (let i = 1, from = 0; i < r.air.length; i++) {
      if (r.air[i] > 0 && r.air[i - 1] === 0) from = i - 1;
      if (r.air[i] > 0 || r.air[i - 1] === 0) continue;
      const long = (i - from) / r.fps, high = Math.max(...r.air.slice(from, i)), fall = 9.81 * long * long / 8;
      assert.ok(high > fall * .6 && high < fall * 1.4, `${file} frames ${from} to ${i}: ${high} m up in ${long.toFixed(2)} s, where ${fall.toFixed(2)} is what falling gives`);
    }
  }
});

test('a held skate is never the one being stood on: the stage moves that leg to the hand', () => {
  for (const file of shelf) {
    const r = JSON.parse(readFileSync(`${root}fx/routines/${file}`, 'utf8'));
    r.frames.forEach((row, i) => {
      const drop = s => segment(row, `thigh${s}`)[1] + segment(row, `shin${s}`)[1];
      const holds = row[at('holds')];
      if (holds & 0b0101) assert.ok(drop('L') > drop('R'), `${file} frame ${i}`);
      if (holds & 0b1010) assert.ok(drop('R') > drop('L'), `${file} frame ${i}`);
    });
  }
});

/** A body standing with its arms out, turned by `th`, at (x, z). */
function standing(th, x, z) {
  const put = ([a, b, c]) => [a * Math.cos(th) - c * Math.sin(th) + x, b, a * Math.sin(th) + c * Math.cos(th) + z];
  const body = {pelvis: [0, .95, 0], chest: [0, 1.3, 0], neck: [0, 1.42, 0], crown: [0, 1.68, 0]};
  for (const [s, o] of [['L', -1], ['R', 1]]) Object.assign(body, {
    [`hip${s}`]: [o * .1, .95, 0], [`knee${s}`]: [o * .1, .52, 0], [`ankle${s}`]: [o * .1, .1, 0], [`toe${s}`]: [o * .1, .04, -.17],
    [`shoulder${s}`]: [o * .17, 1.4, 0], [`elbow${s}`]: [o * .43, 1.4, 0], [`wrist${s}`]: [o * .66, 1.4, 0]});
  return Object.fromEntries(Object.entries(body).map(([k, v]) => [k, put(v)]));
}

test('from a wireframe: a row a frame, where the body was, and a spin whose turns add up', () => {
  const frames = Array.from({length: 61}, (_, i) => {
    const joints = standing(-i * .4, i * .01, 2);
    return {t: i / 30, joints, confidence: Object.fromEntries(Object.keys(joints).map(j => [j, 1])),
      rootWorld: [i * .01, .95, 2], rootYawRad: -i * .4, ...(i === 7 && {ext: {holds: ['L>R', 'R>R']}})};
  });
  const seq = {schema: 'edgework-wireframe/1', id: 'turning', name: 'Turning', category: 'spin', tags: [],
    meta: {fps: 30, coordSpace: 'world-yup', extractor: 'test', cameraCompensated: true, provenance: 'made up'}, frames};
  const r = toRoutine(seq, {credit: 'nobody'});
  assert.equal(r.frames.length, 61);
  assert.equal(r.credit, 'nobody');
  assert.ok(Math.abs(r.frames[60][at('yaw')] - r.frames[0][at('yaw')] - 24) < 1e-3, 'four turns are not wound back to none');
  assert.deepEqual(r.frames[30].slice(0, 2), [.3, 2]);
  assert.equal(r.frames[7][at('holds')], 10);
  assert.equal(r.frames[8][at('holds')], 0);
  // Arms out stay arms out however far round: they are kept in the skater's own frame.
  assert.ok(r.frames.every(row => segment(row, 'upperArmR')[0] > .99 && segment(row, 'upperArmL')[0] < -.99));
  assert.deepEqual(JSON.parse(write(r)), r);
  assert.ok(!('air' in r) && !('track' in r.lens), 'one that stays on the ice says nothing of air');
  // A jump and a camera that followed it.
  const up = toRoutine({...seq, frames: frames.map((f, i) => ({...f, ext: {cameraDeg: [10, i / 10], ...(i > 20 && i < 24 && {air: .2})}}))}, {credit: 'nobody'});
  assert.deepEqual(up.air.flatMap((h, i) => h ? [[i, h]] : []), [[21, .2], [22, .2], [23, .2]]);
  assert.deepEqual(up.lens.track[30], [10, 3]);
  assert.deepEqual(up.frames, r.frames.map((row, i) => i === 7 ? [...row.slice(0, -1), 0] : row), 'the pose is the same in the air');
});

const godot = process.env.GODOT_BIN || 'godot4';
const none = spawnSync(godot, ['--version'], {encoding: 'utf8'}).status !== 0 && `no Godot (${godot})`;
test('the stage plays every routine through in each look: a held skate in the hand, blades on the ice or in the air, and the game gets everything back', {skip: none, timeout: 180000}, () => {
  const run = spawnSync(godot, ['--headless', '--path', root, '--script', 'tools/routine_check.gd', '--', '--capture', '--fx'], {encoding: 'utf8', timeout: 170000});
  const out = `${run.stdout}${run.stderr}`;
  assert.doesNotMatch(out, /SCRIPT ERROR|Parse Error|ROUTINE_FAIL/);
  const played = [...out.matchAll(/ROUTINE (\S+) frames (\d+) hand to skate ([\d.]+) off the ice ([\d.]+) into it ([\d.]+)/g)];
  assert.deepEqual(played.map(p => `${p[1]}.json`), shelf.slice().sort());
  for (const [, id, frames, reach, high, under] of played) {
    const r = JSON.parse(readFileSync(`${root}fx/routines/${id}.json`, 'utf8'));
    assert.equal(Number(frames), r.frames.length);
    assert.ok(Number(reach) < .2, `${id}: the wrist is ${reach} m from the steel: further than a hand is long`);
    assert.ok(Math.abs(Number(high) - Math.max(0, ...(r.air ?? []))) < .05, `${id}: ${high} m off the ice`);
    assert.ok(Number(under) < .05, `${id}: a blade goes ${under} m into the ice`);
  }
  assert.match(out, /ROUTINE left true/);
  assert.match(out, /ROUTINE given back true/);
});

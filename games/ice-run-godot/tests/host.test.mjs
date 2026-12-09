import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

function host(t, dir) {
  const child = spawn(process.execPath, [fileURLToPath(new URL('../bridge/host.mjs', import.meta.url)), dir], {stdio: ['pipe', 'pipe', 'pipe']});
  const lines = createInterface({input: child.stdout})[Symbol.asyncIterator]();
  let serial = 0;
  t.after(() => child.kill());
  return async (op, options = {}) => {
    child.stdin.write(JSON.stringify({id: ++serial, op, ...options}) + '\n');
    const line = await lines.next();
    assert.equal(line.done, false, 'host must respond');
    const reply = JSON.parse(line.value);
    assert.equal(reply.id, serial);
    return reply;
  };
}

test('real host saves a career, reloads training and replays without awarding XP', {timeout: 15000}, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ice-run-host-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const send = host(t, dir);
  const hello = await send('hello');
  assert.equal(hello.ok, true);
  assert.equal(hello.data.frame.career.xp, 0);
  let reply = await send('start', {options: {mode: 'career', event: 0}});
  // The full 75 s since 2026-11-02: 750 batches of 12 ticks, with room to spare.
  for (let i = 0; i < 800 && !reply.data.finished; i++) {
    const index = reply.data.routine.index;
    reply = await send('frame', {ticks: 12, controls: {kx: index === 1 ? -1 : 0}, low: index === 2});
    assert.equal(reply.ok, true);
    assert.equal(reply.saveError, null);
  }
  assert.equal(reply.data.result.complete, true);
  assert.deepEqual(reply.data.result.protocol.lines, []);
  assert.ok(reply.data.result.protocol.pcs > 0, 'structured scoring must survive the real JSON host boundary');
  assert.equal(reply.data.result.protocol.total, reply.data.result.protocol.pcs);
  assert.equal(reply.data.career.medals[0], 3);
  await send('train', {stat: 'balance'});
  const saved = readFileSync(join(dir, 'career-v1.json'), 'utf8');
  const restored = await host(t, dir)('hello');
  assert.equal(restored.data.frame.career.stats.balance, 51);
  assert.equal(restored.data.frame.career.unlocked, 0, 'a gold alone no longer opens Club debut (floors re-spaced 2026-11-02)');
  const exported = await send('export');
  assert.equal(exported.data.path, join(dir, 'ice-run-replay.json'));
  reply = await send('replay');
  for (let i = 0; i < 800 && !reply.data.finished; i++) reply = await send('frame', {ticks: 12});
  assert.equal(reply.data.result.title, 'Replay verified');
  assert.equal(readFileSync(join(dir, 'career-v1.json'), 'utf8'), saved);
});

test('a rejected host command leaves the live skating process usable', {timeout: 5000}, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ice-run-host-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const send = host(t, dir);
  assert.equal((await send('replay')).ok, false);
  assert.equal((await send('start', {options: {mode: 'career', event: 4}})).ok, false);
  const next = await send('frame', {ticks: 2});
  assert.equal(next.ok, true);
  assert.equal(next.data.state.tick, 2);
  assert.equal(next.data.career.xp, 0);
});

test('controller profile import is validated by the real host and D replay needs no hardware', {timeout: 10000}, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ice-controller-host-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const send = host(t, dir), hello = await send('hello');
  const profile = hello.data.catalog.controller.profile;
  profile.leanGain = .45;
  assert.equal((await send('controller', {profile})).data.profile.leanGain, .45);
  assert.equal((await send('controller', {profile: {...profile, curve: 100}})).ok, false);
  assert.equal((await send('configure', {options: {scheme: 3, beginner: false, cruise: false}})).ok, true);
  const hardware = {connected: true, axes: [-.5, 0, 0, 0], buttons: Array(16).fill(0), keys: []};
  for (let i = 0; i < 20; i++) assert.equal((await send('frame', {ticks: 12, controls: {hardware}})).ok, true);
  await send('export'); await send('replay');
  let reply;
  for (let i = 0; i < 20; i++) reply = await send('frame', {ticks: 12});
  assert.equal(reply.ok, true);
  assert.equal(reply.data.result.title, 'Replay verified');
});

test('rest goes through the real host: a saved injury costs a week to rest, and survives a reload', {timeout: 10000}, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ice-run-host-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  writeFileSync(join(dir, 'career-v1.json'), JSON.stringify({version: 1, medals: [0, 0, 0, 0, 0], xp: 0, stats: {strength: 50, spring: 50, edgeControl: 50, balance: 50, stamina: 50}, weeks: 3, wear: {hip: 1, knee: 0, shoulder: 0}, injured: {hip: true, knee: false, shoulder: false}}));
  const send = host(t, dir);
  const hello = await send('hello');
  assert.equal(hello.ok, true);
  assert.equal(hello.data.catalog.bodyRegions.length, 3);
  const rested = await send('rest', {region: 'hip'});
  assert.equal(rested.ok, true);
  assert.equal(rested.data.career.weeks, 2);
  assert.equal(rested.data.career.wear.hip, 0.8);
  assert.equal(rested.data.career.injured.hip, true, 'one week does not heal it');
  const refused = await send('rest', {region: 'elbow'});
  assert.equal(refused.ok, false);
  const again = await host(t, dir)('hello');
  assert.equal(again.data.frame.career.wear.hip, 0.8);
  assert.equal(again.data.frame.career.injured.hip, true);
  assert.equal(again.data.frame.career.weeks, 2);
});

test('poster RPC writes The Line SVG to disk and commentary toggle roundtrips cleanly', {timeout: 10000}, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ice-poster-host-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const send = host(t, dir);
  const hello = await send('hello');
  assert.equal(hello.ok, true);
  assert.ok(hello.data.catalog.booth && hello.data.catalog.acoustics);
  await send('start', {options: {mode: 'career', event: 0}});
  for (let i = 0; i < 15; i++) {
    const f = await send('frame', {ticks: 12, controls: {lean: 0.4, push: i % 5 === 0}});
    assert.equal(f.ok, true);
    assert.ok(f.data.soundscape && f.data.soundscape.acoustics);
  }
  const muted = await send('configure', {options: {commentary: false}});
  assert.equal(muted.ok, true);
  assert.equal(muted.data.commentaryEnabled, false);
  assert.equal(muted.data.commentary, null);
  const res = await send('poster', {options: {theme: 'blueprint'}});
  assert.equal(res.ok, true);
  assert.equal(res.data.path, join(dir, 'the-line-poster.svg'));
  assert.equal(res.data.theme, 'blueprint');
  const svg = readFileSync(res.data.path, 'utf8');
  assert.ok(svg.startsWith('<svg ') && svg.endsWith('</svg>'));
  assert.ok(svg.includes('The ice remembers every line.'));
});

// The playtest build: the feedback file the bridge writes, the graphics levels, and what each package says.
import './own-saves.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn, spawnSync} from 'node:child_process';
import {mkdtempSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = path => readFileSync(join(root, path), 'utf8');

function session(saveDir, requests) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--no-warnings', join(root, 'bridge/host.mjs'), saveDir]);
    let out = '';
    // Hang up only once every reply is in, as the game does: the bridge exits when its input closes, and that
    // can cut off what the pipe has not taken yet (GitHub's runners, both Nodes).
    let replies = 0;
    child.stdout.on('data', d => {
      out += d;
      replies += String(d).split('\n').length - 1;
      if (replies >= requests.length) child.stdin.end();
    });
    child.on('error', reject);
    child.on('close', () => resolve(out.trim().split('\n').map(l => JSON.parse(l))));
    child.stdin.write(requests.map((r, id) => JSON.stringify({id, ...r})).join('\n') + '\n');
  });
}

test('playtestReport writes the answers, the measurements and the last skate, and names no one', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'edgework-playtest-'));
  const report = {build: {version: 'x'}, answers: {fell: 'Me'}};
  const replies = await session(dir, [
    {op: 'hello'}, {op: 'start', options: {mode: 'free'}}, {op: 'frame', controls: {}, ticks: 12}, {op: 'playtestReport', report},
  ]);
  assert.ok(replies.every(r => r.ok), JSON.stringify(replies.find(r => !r.ok)));
  const files = readdirSync(join(dir, 'playtest-reports'));
  assert.equal(files.length, 1);
  const text = readFileSync(join(dir, 'playtest-reports', files[0]), 'utf8');
  const saved = JSON.parse(text);
  assert.equal(saved.format, 'edgework-playtest/1');
  assert.deepEqual(saved.answers, report.answers);
  assert.equal(saved.lastMode, 'free');
  assert.ok(saved.session && saved.replay, 'the session and its replay travel with the answers');
  assert.ok(!text.includes(dir), 'no path from the player\'s computer');
});

test('a report still saves before anything has been skated', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'edgework-playtest-'));
  const replies = await session(dir, [{op: 'hello'}, {op: 'playtestReport', report: {answers: {}}}]);
  assert.equal(replies[1].ok, true, replies[1].error);
});

test('Ultra is the project\'s own look, so choosing it changes nothing', () => {
  const quality = read('scripts/graphics_quality.gd'), project = read('project.godot'), arena = read('scripts/arena.gd');
  const ultra = quality.match(/"ultra": \{(.*)\}/)[1];
  assert.match(ultra, /"scale":1\.0,"msaa":Viewport\.MSAA_4X/);
  assert.match(project, /msaa_3d=2\b/);  // MSAA_4X
  assert.match(ultra, /"shadow":4096,"filter":4,"mirror":1280,"mirror_msaa":Viewport\.MSAA_2X/);
  assert.match(project, /directional_shadow\/size=4096/);
  assert.match(project, /positional_shadow\/atlas_size=4096/);
  assert.match(project, /directional_shadow\/soft_shadow_filter_quality=4/);
  for (const [key, field] of [['ssao', 'ssao'], ['ssil', 'ssil'], ['ssr', 'ssr'], ['fog', 'volumetric_fog']]) {
    assert.match(ultra, new RegExp(`"${key}":true`));
    assert.match(arena, new RegExp(`env\\.${field}_enabled = true`));
  }
});

test('the read-me names the menu buttons as the game writes them, and each platform gets its own steps', () => {
  const readme = read('tools/playtest-readme.txt'), main = read('scripts/main.gd');
  for (const words of ['New here? Learn to skate', 'Playtest feedback', 'Controls, graphics, music & assists']) {
    assert.ok(main.includes(words), `main.gd: ${words}`);
    assert.ok(readme.includes(words), `read-me: ${words}`);
  }
  const cut = target => readme.replace(/^\[(linux|windows)\]\n([\s\S]*?)^\[end\]\n/gm, (_, t, text) => (t === target ? text : ''));
  assert.ok(cut('windows').includes('Run anyway') && !cut('linux').includes('Run anyway'));
  for (const t of ['linux', 'windows']) assert.doesNotMatch(cut(t), /^\[/m);
});

test('Auto steps down only on slow play, one level at a time, and never below Low', t => {
  const godot = process.env.GODOT_BIN || 'godot4';
  if (spawnSync(godot, ['--version']).error) return t.skip('no Godot here');
  const dir = mkdtempSync(join(tmpdir(), 'edgework-quality-'));
  const script = join(dir, 'check.gd');
  writeFileSync(script, `extends SceneTree
func play(q, fps: float, secs: float) -> int:
	var drops := 0
	for i in int(fps*secs):
		if q.watch(1.0/fps): drops += 1
	return drops
func _init() -> void:
	var Q = load("res://scripts/graphics_quality.gd")
	var q = Q.new()
	q.choose("auto","high")
	var fast := play(q,60.0,30.0)
	var after_fast: String = q.level
	var slow := play(q,20.0,60.0)
	var after_slow: String = q.level
	q.choose("ultra")
	var fixed := play(q,20.0,60.0)
	q.choose("nonsense","nonsense")
	print("RESULT ",JSON.stringify([fast,after_fast,slow,after_slow,fixed,q.choice,Q.LEVELS.has(q.level)]))
	quit()
`);
  const run = spawnSync(godot, ['--headless', '--path', root, '--script', script], {encoding: 'utf8'});
  assert.deepEqual(JSON.parse(run.stdout.match(/RESULT (.*)/)?.[1] ?? 'null'), [0, 'high', 2, 'low', 0, 'auto', true], run.stderr);
});

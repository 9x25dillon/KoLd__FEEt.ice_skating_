// The story that remembers, on screen (owner, 2026-12-16; stage 2 of PR #225's history).
// The bridge's catalog and career snapshot, with a real history, drawn by scripts/main.gd's
// story page in headless Godot (tests/review_controller.gd, REVIEW_MODE=story); and main.gd's
// event briefing and result reading the bridge's memories, past, rolls and after-run lines.
import './own-saves.mjs';
import {QUIET_PADS} from './quiet-pads.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn, spawnSync} from 'node:child_process';
import {mkdtempSync, writeFileSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const godot = process.env.GODOT_BIN || 'godot4';
const needsGodot = spawnSync(godot, ['--version'], {encoding: 'utf8'}).status === 0 ? false : `no Godot (${godot})`;

async function storyFixture() {
  const {IceEngine} = await import(join(root, 'bridge/engine.mjs'));
  const {outing, addOuting} = await import(join(root, 'runtime/game/history.js'));
  const {standings} = await import(join(root, 'runtime/game/rivals.js'));
  const engine = new IceEngine();
  // Three season-one runs: second at the first event (two falls), then first twice.
  const top = i => standings(i, null).map(r => r.score).sort((a, b) => b - a);
  let h = [];
  const skate = (i, score, falls) => { h = addOuting(h, outing(h, i, {complete: true, score, medal: falls ? 2 : 3, falls})); };
  skate(0, (top(0)[0] + top(0)[1]) / 2, 2);
  skate(1, top(1)[0] + 5, 0);
  skate(2, top(2)[0] + 5, 0);
  engine.career.history = h;
  return {catalog: engine.catalog(), frame: engine.snapshot()};
}

test('the bridge gives the career screens their story: memories, rivalries, lives, record and rolls', async () => {
  const {catalog, frame} = await storyFixture();
  const c = frame.career;
  assert.match(c.memories[0][0], /^Last time here you finished second with [\d.]+\. You went down twice and finished anyway\.$/);
  assert.ok(c.rivalries.some(r => r.met > 0 && r.wins > 0), 'a rival you have beaten');
  assert.ok(c.rivalries.every(r => typeof r.says === 'string' && r.says.length > 0));
  assert.equal(c.lives[0].name, catalog.story.coachStory.name);
  assert.deepEqual(c.archive.map(a => [a.season, a.outings, a.finished, a.falls]), [[1, 3, 3, 2]]);
  assert.ok(c.rolls.nationals.length >= 3, 'the Nationals roll');
  assert.ok(catalog.story.past.nationals.history.includes('Coliseum'));
});

test('main.gd reads the story where the player meets it: career, briefing, result', () => {
  const gd = readFileSync(join(root, 'scripts/main.gd'), 'utf8');
  assert.match(gd, /show_page\("story"\)/, 'a way into the story page from the career');
  assert.match(gd, /frame\.career\.get\("memories",\[\]\)/, 'the briefing quotes your past');
  assert.match(gd, /get\("past",\{\}\)\.get\(str\(event\.id\)\)/, "the briefing tells the event's past");
  assert.match(gd, /frame\.career\.get\("rolls",\{\}\)/, 'and its roll of champions');
  assert.match(gd, /frame\.result\.get\("memory",\[\]\)/, 'the result says what the run means to the story');
  assert.ok(gd.includes('"story"') && /const MODE_PAGES := \[[^\]]*"story"/.test(gd));
});

test('headless Godot draws the story page from the bridge: coach, lives, rivals, your record', {timeout: 200000, skip: needsGodot}, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'story-page-'));
  const path = join(dir, 'story.json');
  writeFileSync(path, JSON.stringify(await storyFixture()));
  const out = await new Promise((resolve, reject) => {
    const child = spawn(godot, ['--headless', '--path', root, '--script', 'res://tests/review_controller.gd'], {
      env: {...process.env, ...QUIET_PADS, REVIEW_MODE: 'story', REVIEW_STORY: path}, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let text = '';
    child.stdout.on('data', d => { text += d; });
    child.stderr.on('data', d => { text += d; });
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('story harness timed out')); }, 180000);
    child.on('error', reject);
    child.on('close', () => { clearTimeout(timer); resolve(text); });
  });
  for (const name of ['story_fixture_loaded', 'story_coach', 'story_lives', 'story_rivals', 'story_record_with_rival', 'story_season_record', 'briefing_memory', 'briefing_past']) {
    const m = out.match(new RegExp(`^CHECK ${name} (PASS|FAIL) (.*)$`, 'm'));
    assert.ok(m, `harness must run ${name}; tail: ${out.slice(-600)}`);
    assert.equal(m[1], 'PASS', `${name}: ${m[2]}`);
  }
  assert.match(out, /^SUMMARY checks=8 failures=0$/m);
});

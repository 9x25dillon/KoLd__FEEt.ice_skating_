// Independent integration review — controller side (qwen-code-baf9).
// Behavioral regression coverage for the Milestone B controller-flow changes.
// Engine facts run against the real bridge/host.mjs; GDScript facts run the
// real scripts/main.gd and scripts/engine_link.gd headless via review_controller.gd.
// The tests below named defects (D2, D3, D4, diggate cruise parity) found in review; the fixes
// landed with the vertical slice (#134), so they now stand as regressions.
import {QUIET_PADS} from './quiet-pads.mjs';
import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn, spawnSync, execFileSync} from 'node:child_process';
import {createInterface} from 'node:readline';
import {mkdtempSync, rmSync, mkdirSync, writeFileSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const godot = process.env.GODOT_BIN || 'godot4';
// The GDScript half needs Godot; CI has none, so those tests skip there and the bridge facts still run.
const needsGodot = spawnSync(godot, ['--version'], {encoding: 'utf8'}).status === 0 ? false : `no Godot (${godot})`;

function host(t, dir) {
  const child = spawn(process.execPath, [join(root, 'bridge/host.mjs'), dir], {stdio: ['pipe', 'pipe', 'pipe']});
  const lines = createInterface({input: child.stdout})[Symbol.asyncIterator]();
  let serial = 0;
  t.after(() => child.kill());
  return async (op, options = {}) => {
    child.stdin.write(JSON.stringify({id: ++serial, op, ...options}) + '\n');
    const line = await lines.next();
    assert.equal(line.done, false, 'host must respond');
    const reply = JSON.parse(line.value);
    assert.equal(reply.id, serial);
    assert.equal(reply.ok, true, `op ${op} failed: ${reply.error}`);
    return reply;
  };
}

function tempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), 'edgework-review-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  return dir;
}

test('engine holds the sim at tick 0 for the whole 4 s program intro (D2 precondition)', {timeout: 30000}, async t => {
  const send = host(t, tempDir(t));
  await send('hello');
  let reply = await send('start', {options: {mode: 'career', event: 0, intro: true, warmup: false}});
  assert.ok(reply.data.intro, 'career program opens with an intro');
  assert.equal(reply.data.state.tick, 0);
  assert.equal(reply.data.finished, false);
  for (let i = 0; i < 20; i++) reply = await send('frame', {ticks: 12, controls: {}});
  assert.equal(reply.data.state.tick, 0, '2 s into the intro the sim is still at tick 0');
  assert.ok(reply.data.intro, 'intro still running');
  for (let i = 0; i < 30 && reply.data.intro; i++) reply = await send('frame', {ticks: 12, controls: {}});
  assert.equal(reply.data.intro, null, 'intro ends after its 4 s');
  // The batch that completes the intro spends its last tick on the intro; the next one steps the sim.
  reply = await send('frame', {ticks: 12, controls: {}});
  assert.ok(reply.data.state.tick > 0, 'ticks advance once the program starts');
});

test('warmup advances ticks, so a warmup pause is resumable (unlike an intro pause)', {timeout: 30000}, async t => {
  const send = host(t, tempDir(t));
  await send('hello');
  let reply = await send('start', {options: {mode: 'career', event: 0, warmup: true, intro: false}});
  assert.ok(reply.data.warmup, 'career opens with the warm-up group');
  for (let i = 0; i < 5; i++) reply = await send('frame', {ticks: 12, controls: {}});
  assert.ok(reply.data.state.tick > 0, 'the sim ticks during warmup');
  assert.ok(reply.data.warmup, 'warmup still running');
});

test('frame.setup carries the configured setup (pending-vs-active display precondition)', {timeout: 30000}, async t => {
  const send = host(t, tempDir(t));
  await send('hello');
  await send('configure', {options: {setup: 'diggate'}});
  const reply = await send('start', {options: {mode: 'free'}});
  assert.equal(reply.data.setup, 'diggate');
});

test('D-parity: configure forces cruise off for diggate as it does for simulation/experimental', {timeout: 30000}, async t => {
  const send = host(t, tempDir(t));
  await send('hello');
  await send('configure', {options: {setup: 'simulation', cruise: true}});
  let reply = await send('configure', {options: {}});
  assert.equal(reply.data.cruise, false, 'simulation forces cruise off');
  await send('configure', {options: {setup: 'diggate', cruise: true}});
  reply = await send('configure', {options: {}});
  assert.equal(reply.data.cruise, false, 'diggate should force cruise off too (engine.mjs configure currently does not; Godot compensates locally)');
});

// ---- GDScript harness orchestration ----

const harnessTemps = [];
after(() => {
  for (const d of harnessTemps) rmSync(d, {recursive: true, force: true});
});

function isolatedXdg() {
  const base = mkdtempSync(join(tmpdir(), 'edgework-review-xdg-'));
  const xdg = join(base, '.local', 'share');
  mkdirSync(xdg, {recursive: true});
  harnessTemps.push(base);
  return {base, xdg};
}

function runHarness(mode, extraArgs = [], env = {}) {
  const dataHome = env.XDG_DATA_HOME ?? isolatedXdg().xdg;
  return new Promise((resolve, reject) => {
    const child = spawn(godot, ['--headless', '--path', root, '--script', 'res://tests/review_controller.gd', ...extraArgs], {
      env: {...process.env, ...QUIET_PADS, XDG_DATA_HOME: dataHome, REVIEW_MODE: mode, ...env},
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { out += d; });
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error(`harness ${mode} timed out`)); }, 180000);
    child.on('error', reject);
    child.on('close', code => { clearTimeout(timer); resolve({code, out}); });
  });
}

function checkLine(out, name) {
  const m = out.match(new RegExp(`^CHECK ${name} (PASS|FAIL) (.*)$`, 'm'));
  assert.ok(m, `harness must run check ${name}; output tail: ${out.slice(-400)}`);
  return {pass: m[1] === 'PASS', detail: m[2]};
}

function infoLine(out, key) {
  const m = out.match(new RegExp(`^INFO ${key} (.*)$`, 'm'));
  assert.ok(m, `harness must report INFO ${key}`);
  return m[1];
}

let mainRun = null;
let mainXdg = null;
function mainResult() {
  if (!mainRun) {
    mainXdg = isolatedXdg();
    // REVIEW_DUMP=<file> keeps the whole harness output, for a failure that only shows in a full parallel run.
    mainRun = runHarness('main', [], {XDG_DATA_HOME: mainXdg.xdg}).then(r => { if (process.env.REVIEW_DUMP) writeFileSync(process.env.REVIEW_DUMP, r.out); return r; });
  }
  return mainRun;
}

test('harness: verified controller fixes hold (input ownership, popups, settings, focus, resume)', {timeout: 200000, skip: needsGodot}, async () => {
  const {out} = await mainResult();
  assert.match(out, /^SUMMARY checks=\d+ failures=\d+$/m, 'harness must complete');
  const green = [
    'can_resume_title_empty', 'can_resume_hello_tick0', 'can_resume_running', 'can_resume_finished',
    'can_resume_stale_frame_no_session',
    'resume_running_works', 'resume_clears_pending', 'resume_releases_focus',
    'hud_buttons_focus_none', 'dpad_play_no_focus', 'a_play_pushes', 'a_play_no_camera', 'a_play_no_focus',
    'space_play_pushes', 'space_play_no_camera', 'space_play_no_pause',
    'b_closes_popup', 'b_popup_no_navigate', 'close_popup_focus_picker', 'b_no_popup_navigates',
    'b_closes_file_dialog', 'b_dialog_no_navigate', 'start_closes_file_dialog', 'start_dialog_no_resume',
    'preferred_focus_skips_disabled', 'first_focusable_skips_locked_slider',
    'settings_page_built', 'focus_restored_on_toggle',
    'prefs_malformed_no_crash', 'prefs_nondict_ignored', 'prefs_diggate_persisted', 'prefs_bad_types_safe',
    'prefs_profile_fallback', 'prefs_profile_active', 'prefs_smoke_guard',
    'nav_settings_home', 'nav_settings_saved', 'nav_controller_dirty_applied', 'nav_controller_to_settings',
    'resume_controller_dirty_applied',
    'startup_sync_no_toast', 'startup_sync_no_save', 'startup_sync_flag_cleared', 'startup_sync_profile_adopted',
    'manual_save_toast', 'manual_save_persisted', 'apply_sends_profile', 'apply_clears_dirty', 'apply_keeps_setup',
    'error_clears_startup_sync',
  ];
  for (const name of green) {
    const c = checkLine(out, name);
    assert.equal(c.pass, true, `${name}: ${c.detail}`);
  }
});

test('D2 regression: a live intro/warmup session at tick 0 must be resumable', {timeout: 200000, skip: needsGodot}, async () => {
  const {out} = await mainResult();
  for (const name of ['can_resume_intro_tick0', 'can_resume_warmup_tick0', 'resume_intro_stranded']) {
    const c = checkLine(out, name);
    assert.equal(c.pass, true, `${name}: ${c.detail}`);
  }
});

test('D3 regression: toggling a below-fold setting keeps the menu scroll position', {timeout: 200000, skip: needsGodot}, async () => {
  const {out} = await mainResult();
  for (const name of ['scroll_reached_content', 'scroll_restored_on_toggle']) {
    const c = checkLine(out, name);
    assert.equal(c.pass, true, `${name}: ${c.detail}`);
  }
});

test('D4 regression: focus selection skips hidden and FOCUS_NONE controls', {timeout: 200000, skip: needsGodot}, async () => {
  const {out} = await mainResult();
  for (const name of ['first_focusable_skips_hidden', 'preferred_focus_skips_hidden', 'preferred_focus_skips_focus_none', 'unfocus_keeps_deliberate_none', 'unfocus_demotes_disabled', 'unfocus_restores_reenabled']) {
    const c = checkLine(out, name);
    assert.equal(c.pass, true, `${name}: ${c.detail}`);
  }
});

test('save directory matches the documented Linux path', {timeout: 200000, skip: needsGodot}, async () => {
  const {out} = await mainResult();
  const dir = infoLine(out, 'user_data_dir');
  assert.ok(dir.endsWith('/.local/share/godot/app_userdata/EDGEWORK · Ice Run'), `unexpected user data dir: ${dir}`);
  if (process.platform === 'linux') {
    assert.ok(dir.startsWith(mainXdg.base + '/'), `harness must stay isolated from real saves: ${dir}`);
  }
});

test('bridge failures: early exit, stderr surfacing, timeout, child cleanup', {timeout: 200000, skip: needsGodot}, async () => {
  const {out, code} = await runHarness('links');
  assert.match(out, /^SUMMARY checks=\d+ failures=0$/m, `links harness must pass cleanly; tail: ${out.slice(-600)}`);
  assert.equal(code, 0);
  for (const name of ['launch_failure_diagnostic', 'early_exit_detected', 'early_exit_message', 'stderr_reaches_player', 'link_operational', 'timeout_detected', 'child_killed_on_exit', 'exit_detected_on_next_send']) {
    const c = checkLine(out, name);
    assert.equal(c.pass, true, `${name}: ${c.detail}`);
  }
});

// The link is pointed at a throwaway base dir that has the bridge and solver but no tracks.json.
// Renaming the shared runtime/tracks.json instead raced every parallel test that spawns the host.
test('missing runtime/tracks.json is diagnosed at startup, not left to a Node import error', {timeout: 200000, skip: needsGodot}, async t => {
  const base = tempDir(t);
  mkdirSync(join(base, 'bridge'), {recursive: true});
  writeFileSync(join(base, 'bridge/host.mjs'), '');
  mkdirSync(join(base, 'runtime/sim'), {recursive: true});
  writeFileSync(join(base, 'runtime/sim/solver.js'), '');
  const {out} = await runHarness('missing-tracks', [], {REVIEW_BASE_DIR: base});
  const c = checkLine(out, 'missing_tracks_diagnostic');
  assert.equal(c.pass, true, c.detail);
  assert.ok(c.detail.includes(join(base, 'runtime/tracks.json')), `diagnostic must name the temp base dir, not the real runtime/: ${c.detail}`);
  assert.ok(existsSync(join(root, 'runtime/tracks.json')), 'the shared runtime/tracks.json is never moved');
});

test('smoke runs isolate engine saves under test-runs/<pid>', {timeout: 200000, skip: needsGodot}, async () => {
  const {out} = await runHarness('smoke-isolation', ['--', '--smoke-test']);
  for (const name of ['smoke_link_operational', 'smoke_save_isolated']) {
    const c = checkLine(out, name);
    assert.equal(c.pass, true, `${name}: ${c.detail}`);
  }
});

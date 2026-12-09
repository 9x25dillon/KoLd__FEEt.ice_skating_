// End-to-end, no-mouse controller acceptance on a virtual pad (docs/controller-acceptance-checklist.md §3):
// tools/pad_pilot/pad_pilot.py creates a uinput gamepad, runs tests/pad_acceptance.gd in headless Godot
// against the real game, and executes the pad presses the script asks for. A real wired Elite 2 on the same
// machine is hidden from the game for the run (SDL_GAMECONTROLLER_IGNORE_DEVICES), and the save is a fresh
// XDG_DATA_HOME, so neither the player's pad nor their career is touched.
// Skips (never fails) where it cannot run: no Godot, no python-evdev, or no writable /dev/uinput (CI).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {accessSync, constants, mkdtempSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const godot = process.env.GODOT_BIN || 'godot4';

function why() {
  if (spawnSync(godot, ['--version'], {encoding: 'utf8'}).status !== 0) return `no Godot (${godot})`;
  if (spawnSync('python3', ['-I', '-c', 'import evdev'], {encoding: 'utf8'}).status !== 0) return 'no python-evdev';
  try { accessSync('/dev/uinput', constants.W_OK); } catch { return '/dev/uinput is not writable'; }
  return '';
}
const reason = why();

test('a pad alone drives launch → free skate → pause → setup change → career, and the settings persist', {skip: reason || false, timeout: 15 * 60 * 1000}, () => {
  const save = mkdtempSync(join(tmpdir(), 'pad-acceptance-'));
  const run = spawnSync('python3', ['-I', join(root, 'tools/pad_pilot/pad_pilot.py'), '--save-dir', save, '--godot', godot],
    {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 14 * 60 * 1000});
  const out = (run.stdout ?? '') + (run.stderr ?? '');
  const log = readFileSync(join(save, 'pad-pilot.log'), 'utf8');
  const failing = log.split('\n').filter(l => / FAIL /.test(l) && l.startsWith('CHECK '));
  assert.equal(failing.length, 0, `failing checks:\n${failing.join('\n')}\n(log: ${join(save, 'pad-pilot.log')})`);
  assert.equal(log.match(/^SUMMARY /gm)?.length, 2, `both phases must finish; tail:\n${out.slice(-1500)}`);
  assert.equal(run.status, 0, `pad_pilot exit ${run.status}; tail:\n${out.slice(-1500)}`);
});

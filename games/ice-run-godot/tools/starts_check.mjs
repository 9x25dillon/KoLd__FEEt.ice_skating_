// Does the game open? Imports the project, loads every script, shader and scene, then starts the game
// for 300 frames, all without a display. Any error Godot prints fails the check: Godot itself exits 0
// after a script that does not parse or a shader that does not compile.
//
//   node games/ice-run-godot/tools/prepare.mjs --engine-only
//   node games/ice-run-godot/tools/starts_check.mjs [project folder]
//
// GODOT_BIN picks the engine (default godot4). Player data goes to a temporary folder, never the real save.
import {spawnSync} from 'node:child_process';
import {closeSync, mkdtempSync, openSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const tools = dirname(fileURLToPath(import.meta.url));
const project = resolve(process.argv[2] ?? dirname(tools));
const godot = process.env.GODOT_BIN || 'godot4';
const scratch = mkdtempSync(join(tmpdir(), 'godot-starts-'));
const env = {...process.env, XDG_DATA_HOME: join(scratch, 'data'), XDG_CONFIG_HOME: join(scratch, 'config'), XDG_CACHE_HOME: join(scratch, 'cache')};
const STEPS = [
  ['Import the project', ['--import'], 600],
  ['Load every script, shader and scene', ['--script', join(tools, 'starts_check.gd')], 120],
  ['Start the game', ['--quit-after', '300'], 120],
];

/** Every error in Godot's output, with the file being loaded when the error itself does not name one. */
function errorsIn(output) {
  const lines = output.replace(/\x1b\[[0-9;]*m/g, '').split('\n');
  const found = [];
  let file = '';
  lines.forEach((line, i) => {
    if (line.startsWith('CHECKING ')) file = line.slice(9);
    if (!/^([A-Z]+ )*ERROR: /.test(line)) return;
    const at = /^\s+at: /.test(lines[i + 1] ?? '') ? lines[i + 1].trim() : '';
    found.push([line, at, file && !at.includes(file) ? `while loading ${file}` : ''].filter(Boolean).join('\n      '));
  });
  return found;
}

function run([name, args, seconds]) {
  // One file for both streams keeps Godot's lines in the order it wrote them.
  const log = join(scratch, 'godot.log'), fd = openSync(log, 'w');
  const result = spawnSync(godot, ['--headless', '--path', project, ...args], {env, stdio: ['ignore', fd, fd], timeout: seconds * 1000, killSignal: 'SIGKILL'});
  closeSync(fd);
  const output = readFileSync(log, 'utf8');
  const problems = errorsIn(output);
  if (result.error) problems.push(result.error.code === 'ETIMEDOUT' ? `Not finished after ${seconds} s` : `Could not run ${godot}: ${result.error.message}`);
  else if (result.status !== 0) problems.push(`Godot stopped with ${result.signal ?? `exit code ${result.status}`}`);
  if (args[0] === '--script' && !/^CHECKED [1-9]\d*$/m.test(output)) problems.push('The loader did not reach the last file');
  console.log(`${problems.length ? 'FAIL' : 'ok  '}  ${name}${/^CHECKED (\d+)$/m.test(output) ? ` (${output.match(/^CHECKED (\d+)$/m)[1]} files)` : ''}`);
  // An error in _process comes back every frame: print each one once, with its count.
  for (const problem of new Set(problems)) {
    const times = problems.filter(other => other === problem).length;
    console.log(`    ${problem}${times > 1 ? `\n      ${times} times` : ''}`);
  }
  // A crash or a hang prints no ERROR line; the end of the output is the best clue.
  if (problems.length && !errorsIn(output).length) console.log(output.trimEnd().split('\n').slice(-15).map(line => `    | ${line}`).join('\n'));
  return problems.length;
}

try {
  // All steps run even after a failure, so one report names everything that is broken.
  const failed = STEPS.map(run).filter(Boolean).length;
  console.log(failed ? `\nThe game does not open cleanly: ${failed} of ${STEPS.length} steps failed.` : '\nThe game opens.');
  process.exitCode = failed ? 1 : 0;
} finally {
  rmSync(scratch, {recursive: true, force: true});
}

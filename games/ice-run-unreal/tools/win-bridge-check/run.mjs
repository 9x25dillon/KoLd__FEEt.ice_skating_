// The Windows bridge, checked from Linux: builds check.cpp with the game's own Source/IceRun/IceProcessWin.cpp
// into a Windows program (winegcc: clang + lld-link with Wine's import libraries), fetches the official node.exe
// the Windows package carries (tools/package.mjs, pinned by SHA-256), and runs them under Wine against the real
// bridge (games/ice-run-godot/bridge/host.mjs).
//
//   node games/ice-run-unreal/tools/win-bridge-check/run.mjs        needs wine, winegcc and the prepared runtime
//
// WINEPREFIX defaults to games/ice-run-unreal/Intermediate/WinePrefix (its first run sets it up: a minute or more).
import {existsSync, mkdirSync} from 'node:fs';
import {execFileSync, spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import {fetchNode, TARGETS} from '../package.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../..');
const godot = join(root, '../ice-run-godot');
const work = join(root, 'Intermediate/WinBridgeCheck');

/** A Linux path as Wine's Windows programs see it (drive Z: is /). */
export const winePath = path => 'Z:' + path.replace(/\//g, '\\');

export async function runWindowsBridgeCheck() {
  if (!existsSync(join(godot, 'runtime/sim/solver.js'))) throw Error('Run games/ice-run-unreal/tools/prepare.mjs first: the bridge runtime is missing.');
  mkdirSync(join(work, 'save dir'), {recursive: true});
  const exe = join(work, 'check.exe');
  execFileSync('winegcc', ['-b', 'x86_64-windows', '-mconsole', '-DICE_PROCESS_STANDALONE', `-I${join(root, 'Source/IceRun')}`,
    '-o', exe, join(here, 'check.cpp'), join(root, 'Source/IceRun/IceProcessWin.cpp'), '-lshell32'], {stdio: 'inherit'});
  const nodeDir = await fetchNode('windows');
  const node = join(nodeDir, TARGETS.windows.node.bin);
  const env = {...process.env, WINEDEBUG: '-all', WINEPREFIX: process.env.WINEPREFIX ?? join(root, 'Intermediate/WinePrefix')};
  // A save folder with a space in it, as "Documents and Settings" or a user name may give.
  const run = spawnSync('wine', [exe, winePath(node), winePath(join(godot, 'bridge/host.mjs')), winePath(join(work, 'save dir'))], {env, encoding: 'utf8', timeout: 600000});
  const lines = `${run.stdout ?? ''}`.split('\n').filter(l => l.startsWith('CHECK '));
  return {status: run.status, lines, checks: Object.fromEntries(lines.map(l => { const [, name, verdict] = l.split(' '); return [name, verdict]; }))};
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runWindowsBridgeCheck().then(r => { for (const l of r.lines) console.log(l); process.exit(r.status === 0 ? 0 : 1); }, e => { console.error(e.message); process.exit(1); });
}

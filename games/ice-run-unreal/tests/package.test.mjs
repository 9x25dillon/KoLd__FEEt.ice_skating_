// The Linux package (tools/package.mjs, the owner 2026-12-21): a player needs nothing installed. The package
// carries an official Node, pinned and checksum-verified, with the bridge and its runtime beside the game;
// the game prefers that Node; the files the game reads from Content/Generated are staged in the pak.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync, mkdtempSync, mkdirSync, symlinkSync, readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {NODE, stageEngine, smoke} from '../tools/package.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = path => readFileSync(join(root, path), 'utf8');
const godot = join(root, '../ice-run-godot');
const bridgeSkip = existsSync(join(godot, 'runtime/sim/solver.js')) ? false : 'needs the prepared bridge runtime';

test('the bundled Node is pinned: an official linux-x64 release of a supported version, by its SHA-256', () => {
  assert.match(NODE.sha256, /^[0-9a-f]{64}$/);
  assert.equal(NODE.file, `node-v${NODE.version}-linux-x64.tar.xz`);
  const [major, minor] = NODE.version.split('.').map(Number);
  assert.ok(major > 24 || (major === 24 && minor >= 19), `Node ${NODE.version}: the bridge needs 24.19+ or 26`);
});

test('every file the game reads from Content/Generated is staged in the pak', () => {
  const ini = read('Config/DefaultGame.ini');
  assert.match(ini, /^\+DirectoriesToAlwaysStageAsUFS=\(Path="Generated"\)$/m);
  const reads = [];
  for (const file of readdirSync(join(root, 'Source/IceRun')).filter(f => f.endsWith('.cpp'))) {
    for (const m of read(`Source/IceRun/${file}`).matchAll(/ProjectContentDir\(\), TEXT\("([^"]+)"\)/g)) reads.push(`${file}: ${m[1]}`);
  }
  assert.ok(reads.length >= 3, reads.join('\n'));
  for (const r of reads) assert.match(r, /: Generated\/[^/]+\.json$/, `${r} would not be in the package`);
});

test('the game starts ICE_RUN_NODE, else the Node it carries, else a Node on PATH', () => {
  const mode = read('Source/IceRun/IceRunGameMode.cpp');
  const at = mode.indexOf('GetEnvironmentVariable(TEXT("ICE_RUN_NODE"))');
  const bundled = mode.indexOf('TEXT("node/bin/node")', at), path = mode.indexOf('Bundled : TEXT("node")', at);
  assert.ok(at > 0 && bundled > at && path > bundled, 'order: ICE_RUN_NODE, node/bin/node, PATH');
  assert.match(mode, /Host = FPaths::Combine\(Project, TEXT\("bridge\/host\.mjs"\)\)/, 'the packaged bridge sits beside the project');
});

test('the staged engine starts as the game starts it and skates; a second staging into the same folder is refused', {skip: bridgeSkip, timeout: 60000}, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'iceun-pkg-'));
  // A stand-in for the downloaded Node: this test's own (stageEngine copies the binary, not the link).
  const nodeDir = join(dir, 'node-dist');
  mkdirSync(join(nodeDir, 'bin'), {recursive: true});
  symlinkSync(process.execPath, join(nodeDir, 'bin/node'));
  const project = join(dir, 'IceRun');
  mkdirSync(project);
  stageEngine(project, nodeDir);
  for (const f of ['bridge/host.mjs', 'runtime/sim/solver.js', 'node/bin/node']) assert.ok(existsSync(join(project, f)), f);
  assert.deepEqual(await smoke(project, join(dir, 'save')), {catalog: true, tick: 2});
  assert.throws(() => stageEngine(project, nodeDir), /already exists/);
});

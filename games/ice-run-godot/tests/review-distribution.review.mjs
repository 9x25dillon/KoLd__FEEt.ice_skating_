// Independent integration review — distribution side (qwen-code-baf9).
// Runs the real tools/export.mjs end-to-end in this review worktree, then
// verifies manifest accuracy, checksum coverage, required adjacent files,
// stale-artifact handling, failure behavior, and the exported smoke run.
// The D6 test is red until export cleans stale artifacts.
import {test as nodeTest} from 'node:test';
import assert from 'node:assert/strict';
import {spawn, spawnSync, execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join, relative} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const repo = join(root, '../..');
const out = join(root, 'exports/linux');
const godot = process.env.GODOT_BIN || 'godot4';

// Opt-in review suite (`npm run test:review`), kept out of CI's tests/*.test.mjs glob:
// it runs a full export with a real Godot 4 binary, so every test skips with a reason
// when none is found.
const noGodot = (() => {
  try { execFileSync(godot, ['--version'], {stdio: 'ignore', timeout: 20000}); return false; }
  catch { return `Godot not found (${godot}); set GODOT_BIN or install godot4`; }
})();
const test = (name, options, fn) => nodeTest(name, {...options, skip: noGodot}, fn);
const saveDir = join(homedir(), '.local/share/godot/app_userdata/EDGEWORK · Ice Run');

function sha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function walk(dir, base = dir) {
  const results = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) results.push(...walk(full, base));
    else results.push(relative(base, full).replaceAll('\\', '/'));
  }
  return results.sort();
}

let exportRan = false;
let firstManifest = null;

test('export produces an accurate manifest, complete checksums, and required adjacent files', {timeout: 600000}, async () => {
  // Plant stale artifacts a previous build could have left behind (D6 repro).
  mkdirSync(out, {recursive: true});
  writeFileSync(join(out, 'stale-from-old-build.txt'), 'leftover from an older build\n');
  writeFileSync(join(root, 'runtime/stale-module.js'), '// stale module no longer produced by prepare.mjs\n');
  execFileSync(process.execPath, [join(root, 'tools/export.mjs')], {stdio: 'inherit', env: {...process.env, GODOT_BIN: godot}, cwd: repo});
  exportRan = true;

  const manifest = JSON.parse(readFileSync(join(out, 'package-manifest.json'), 'utf8'));
  firstManifest = manifest;
  assert.equal(manifest.format, 'edgework-linux-package/1');
  assert.equal(manifest.platform, 'linux-x86_64');
  const head = execFileSync('git', ['rev-parse', 'HEAD'], {cwd: repo, encoding: 'utf8'}).trim();
  assert.equal(manifest.source.commit, head, 'manifest commit must match the build tree HEAD');
  assert.equal(manifest.source.dirty, true, 'review worktree carries the uncommitted patch; dirty must be true');
  assert.ok(manifest.builtAtUtc && !Number.isNaN(Date.parse(manifest.builtAtUtc)));
  assert.equal(manifest.toolchain.nodeBuildVersion, process.version);
  assert.ok(String(manifest.toolchain.godotVersion).includes('4.7'), 'godot version recorded');
  const srcManifest = JSON.parse(readFileSync(join(out, 'runtime/source-manifest.json'), 'utf8'));
  assert.equal(manifest.simulationRuntime.preparedModules, Object.keys(srcManifest).length, 'module count matches the source manifest');
  assert.equal(manifest.simulationRuntime.sourceManifestSha256, sha256(join(out, 'runtime/source-manifest.json')));
  assert.ok(manifest.saveDirectory.includes('EDGEWORK · Ice Run'));

  // Checksum coverage: every shipped file except SHA256SUMS itself, with correct hashes.
  const lines = readFileSync(join(out, 'SHA256SUMS'), 'utf8').trim().split('\n');
  const listed = new Map(lines.map(l => [l.slice(66), l.slice(0, 64)]));
  const files = walk(out).filter(rel => rel !== 'SHA256SUMS');
  assert.deepEqual([...listed.keys()].sort(), files, 'SHA256SUMS must cover exactly the shipped files');
  for (const rel of files) assert.equal(listed.get(rel), sha256(join(out, rel)), `hash mismatch for ${rel}`);
  const verify = spawnSync('sha256sum', ['-c', 'SHA256SUMS'], {cwd: out, encoding: 'utf8'});
  assert.equal(verify.status, 0, `sha256sum -c must pass: ${verify.stderr}`);

  // Required adjacent files: everything engine_link.gd checks, plus the package essentials.
  for (const rel of ['ice-run.x86_64', 'ice-run.pck', 'bridge/host.mjs', 'bridge/engine.mjs', 'runtime/sim/solver.js', 'runtime/tracks.json', 'runtime/source-manifest.json', 'runtime/package.json', 'README.txt', 'LICENSE', 'LICENSE-CODE', 'LICENSE-font.txt', 'docs/grand-prix-build.md', 'docs/audio.md', 'docs/distribution-linux.md', 'docs/controller-acceptance-checklist.md']) {
    assert.ok(existsSync(join(out, rel)), `required package file missing: ${rel}`);
  }
  const readme = readFileSync(join(out, 'README.txt'), 'utf8');
  assert.ok(readme.includes('24.19+'), 'README states the Node floor');
  assert.ok(readme.includes('sha256sum -c SHA256SUMS'), 'README documents integrity verification');
  assert.ok(readme.includes('EDGEWORK · Ice Run'), 'README documents the save directory');
  // r4 D7: a successful export must swap cleanly, leaving no staging or previous dirs.
  assert.equal(existsSync(join(root, 'exports/linux.staging')), false, 'successful export left a staging dir behind');
  assert.equal(existsSync(join(root, 'exports/linux.previous')), false, 'successful export left linux.previous behind');
});

test('D6 regression: stale artifacts from older builds must not ship in the package', {timeout: 10000}, async () => {
  assert.ok(exportRan, 'export test must run first');
  assert.equal(existsSync(join(out, 'stale-from-old-build.txt')), false, 'a stale file in exports/linux was checksummed and shipped');
  assert.equal(existsSync(join(out, 'runtime/stale-module.js')), false, 'runtime/ is never cleaned by prepare.mjs or export.mjs; a stale prepared module was copied into the package');
  const sums = readFileSync(join(out, 'SHA256SUMS'), 'utf8');
  assert.ok(!sums.includes('stale-module'), 'stale runtime module must not appear in SHA256SUMS');
  assert.ok(!sums.includes('stale-from-old-build'), 'stale package file must not appear in SHA256SUMS');
});

test('exported binary passes the isolated smoke run without touching player saves', {timeout: 300000}, async () => {
  assert.ok(exportRan, 'export test must run first');
  const watched = ['preferences.json', 'career-v1.json', 'wardrobe-v1.json', 'studio-v1.json', 'arcade-v1.json']
    .map(name => join(saveDir, name))
    .filter(p => existsSync(p))
    .map(p => [p, statSync(p).mtimeMs]);
  const child = spawn(join(out, 'ice-run.x86_64'), ['--headless', '--', '--smoke-test'], {stdio: ['ignore', 'pipe', 'pipe']});
  let log = '';
  child.stdout.on('data', d => { log += d; });
  child.stderr.on('data', d => { log += d; });
  const code = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('exported smoke timed out')); }, 280000);
    child.on('error', reject);
    child.on('close', c => { clearTimeout(timer); resolve(c); });
  });
  assert.equal(code, 0, `exported smoke must exit 0; log tail: ${log.slice(-800)}`);
  for (const [p, mtime] of watched) {
    assert.equal(statSync(p).mtimeMs, mtime, `smoke run must not modify player save ${p}`);
  }
});

test('D7 regression: a failed export must not destroy the previous good package', {timeout: 120000}, async () => {
  assert.ok(firstManifest, 'successful export must run first');
  const before = walk(out).filter(rel => rel !== 'SHA256SUMS');
  const result = spawnSync(process.execPath, [join(root, 'tools/export.mjs')], {
    env: {...process.env, GODOT_BIN: '/bin/false'}, cwd: repo, encoding: 'utf8', timeout: 100000,
  });
  assert.notEqual(result.status, 0, 'export must fail when the Godot binary fails');
  assert.ok(existsSync(join(out, 'package-manifest.json')), 'a failed export destroyed the previous package manifest');
  const after = JSON.parse(readFileSync(join(out, 'package-manifest.json'), 'utf8'));
  assert.equal(after.builtAtUtc, firstManifest.builtAtUtc, 'the surviving manifest must still describe the last good build');
  // r4 hardening: the whole package must stay byte-identical, with no staging/previous residue.
  assert.deepEqual(walk(out).filter(rel => rel !== 'SHA256SUMS'), before, 'failed export added or removed package files');
  const verify = spawnSync('sha256sum', ['-c', 'SHA256SUMS'], {cwd: out, encoding: 'utf8'});
  assert.equal(verify.status, 0, `package must stay byte-identical after a failed export: ${verify.stderr}`);
  assert.equal(existsSync(join(root, 'exports/linux.staging')), false, 'failed export left its staging dir behind');
  assert.equal(existsSync(join(root, 'exports/linux.previous')), false, 'failed export left linux.previous behind');
});

// Builds the playtest packages: Linux and Windows, each a folder a tester unpacks and runs, nothing to install.
//
//   node games/ice-run-godot/tools/playtest.mjs                     both platforms
//   node games/ice-run-godot/tools/playtest.mjs --target=windows    one of them
//
// Unlike tools/export.mjs (the developer's Linux package, left as it was) these carry their own official Node,
// pinned and checksum-verified by the Unreal packager's fetchNode. Each build goes to a new folder,
// exports/playtest/<version>-<commit>-<time>/; nothing earlier is replaced or removed.
import {cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, chmodSync, copyFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync, spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {dirname, join, relative} from 'node:path';
import {fetchNode, smoke, TARGETS} from '../../ice-run-unreal/tools/package.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const repo = join(root, '../..');
const godot = process.env.GODOT_BIN || 'godot4';
const PLATFORMS = {
  linux: {preset: 'Linux', exe: 'EDGEWORK.x86_64', run: './EDGEWORK.x86_64', archive: 'tar.gz'},
  windows: {preset: 'Windows Desktop', exe: 'EDGEWORK.exe', run: 'EDGEWORK.exe', archive: 'zip'},
};

const git = (...args) => execFileSync('git', args, {cwd: repo, encoding: 'utf8'}).trim();
const sha256 = path => createHash('sha256').update(readFileSync(path)).digest('hex');
const walk = (dir, base = dir) => readdirSync(dir, {withFileTypes: true}).flatMap(e =>
  e.isDirectory() ? walk(join(dir, e.name), base) : [relative(base, join(dir, e.name)).replaceAll('\\', '/')]).sort();

function runGodot(args) {
  const r = spawnSync(godot, args, {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024});
  if (r.error) throw r.error;
  const log = (r.stdout ?? '') + (r.stderr ?? '');
  // Godot can exit 0 with a broken export: read what it said.
  if (r.status !== 0 || /SCRIPT ERROR:|Parse Error:|Failed to load script|Cannot export project/.test(log)) {
    throw Error(`Godot failed (${r.status}): ${args.join(' ')}\n${log.slice(-4000)}`);
  }
  return log;
}

const wanted = process.argv.find(a => a.startsWith('--target='))?.slice(9);
if (wanted && !PLATFORMS[wanted]) throw Error('--target is linux or windows');
const targets = wanted ? [wanted] : Object.keys(PLATFORMS);

const now = new Date();
const commit = git('rev-parse', '--short', 'HEAD');
const dirty = git('status', '--porcelain', '--untracked-files=no').length > 0;
const version = now.toISOString().slice(0, 10).replaceAll('-', '.');
const info = {version, commit: commit + (dirty ? '+edits' : ''), builtAtUtc: now.toISOString()};
const out = join(root, 'exports/playtest', `${version}-${commit}-${now.toISOString().slice(11, 19).replaceAll(':', '')}`);
mkdirSync(out, {recursive: true});

execFileSync(process.execPath, [join(root, 'tools/prepare.mjs')], {stdio: 'inherit'});
runGodot(['--headless', '--path', root, '--editor', '--import', '--quit']);

for (const target of targets) {
  const p = PLATFORMS[target], node = TARGETS[target].node;
  const nodeDir = await fetchNode(target);
  const dir = join(out, `EDGEWORK-playtest-${target}`);
  mkdirSync(join(dir, 'node', dirname(node.bin)), {recursive: true});
  runGodot(['--headless', '--path', root, '--export-release', p.preset, join(dir, p.exe)]);
  for (const folder of ['bridge', 'runtime']) {
    cpSync(join(root, folder), join(dir, folder), {recursive: true, filter: s => !/\.(import|translation|uid)$/.test(s)});
  }
  copyFileSync(join(nodeDir, node.bin), join(dir, 'node', node.bin));
  if (target === 'linux') chmodSync(join(dir, 'node', node.bin), 0o755);

  mkdirSync(join(dir, 'licenses'));
  for (const [from, to] of [
    [join(repo, 'LICENSE'), 'EDGEWORK-content.txt'], [join(repo, 'LICENSE-CODE'), 'EDGEWORK-code.txt'],
    [join(root, 'assets/fonts/LICENSE'), 'font.txt'], [join(nodeDir, 'LICENSE'), 'nodejs.txt'],
    [join(root, 'assets/source/makehuman/README.md'), 'makehuman-cc0.md'],
  ]) copyFileSync(from, join(dir, 'licenses', to));
  runGodot(['--headless', '--path', root, '--script', 'res://tools/engine_license.gd', '--', join(dir, 'licenses/godot.txt')]);

  writeFileSync(join(dir, 'build-info.json'), JSON.stringify(info, null, 2) + '\n');
  const readme = readFileSync(join(root, 'tools/playtest-readme.txt'), 'utf8')
    .replaceAll('{{VERSION}}', `${info.version} (${info.commit})`).replaceAll('{{RUN}}', p.run)
    .replace(/^\[(linux|windows)\]\n([\s\S]*?)^\[end\]\n/gm, (_, t, text) => (t === target ? text : ''));
  writeFileSync(join(dir, 'README.txt'), target === 'windows' ? readme.replaceAll('\n', '\r\n') : readme);

  const pck = p.exe.replace(/\.[^.]+$/, '.pck');
  for (const need of [p.exe, pck, 'bridge/host.mjs', 'runtime/sim/solver.js', 'runtime/tracks.json', 'runtime/game/tracks/serac-act1-v2.json', 'runtime/source-manifest.json', `node/${node.bin}`, 'licenses/godot.txt']) {
    if (!existsSync(join(dir, need))) throw Error(`Incomplete ${target} package: ${need} is missing`);
  }
  // The staged engine answers on its own Node. The Windows one needs Wine or Windows: checked separately.
  if (target === 'linux') console.log('Engine smoke:', JSON.stringify(await smoke(dir, join(out, 'smoke-save'), target)));

  const files = walk(dir);
  writeFileSync(join(dir, 'SHA256SUMS'), files.map(f => `${sha256(join(dir, f))}  ${f}`).join('\n') + '\n');
  const archive = `EDGEWORK-playtest-${info.version}-${target}.${p.archive}`;
  if (p.archive === 'zip') execFileSync('python3', ['-I', '-m', 'zipfile', '-c', join(out, archive), dir], {cwd: out});
  else execFileSync('tar', ['--owner=0', '--group=0', '-czf', join(out, archive), relative(out, dir)], {cwd: out});
  writeFileSync(join(out, `${archive}.sha256`), `${sha256(join(out, archive))}  ${archive}\n`);
  console.log(`Ready: ${join(out, archive)} (${files.length} files)`);
}

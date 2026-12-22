// Packages the Unreal client for Linux so a player needs nothing installed: a build cooked by UAT, with
// the skating engine beside it — the bridge, its runtime, and an official Node, pinned and checksum-verified.
// The owner, 2026-12-21: "start the Linux package with bundled Node".
//
//   node games/ice-run-unreal/tools/package.mjs                       prepare, build, cook, stage, add the engine
//   node games/ice-run-unreal/tools/package.mjs --config=Development  a Development build (logs, console)
//   node games/ice-run-unreal/tools/package.mjs --engine-only=<dir>   only add the engine to <dir>/IceRun and smoke it
//
// It packages for the machine it runs on: Linux here, Win64 on Windows (RunUAT.bat, node.exe from the pinned zip;
// the game starts it through Source/IceRun/IceProcessWin.cpp). Unreal builds Windows games on Windows only.
//
// UE_ROOT is the installed engine (default ~/UnrealEngine/Linux_Unreal_Engine_5.8.4). Each package goes to a new
// folder, Packaged/IceRun-linux-<config>-<stamp>/; nothing earlier is replaced or removed.
//
// Why an official Node: a distro's Node links its own shared libraries (this workstation's needs libuv, abseil,
// simdjson, ...) and would not start on another machine. nodejs.org's linux-x64 build needs only glibc.
import {chmodSync, copyFileSync, cpSync, createReadStream, existsSync, mkdirSync, readdirSync, renameSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync, spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {dirname, join, relative} from 'node:path';
import {homedir} from 'node:os';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const godot = join(root, '../ice-run-godot');

/**
 * The Node a package carries, per target: the version the suites run on (CI: Node 24 and 26), each archive's SHA-256
 * from nodejs.org's SHASUMS256.txt, and where the binary sits in the archive and in the package (under IceRun/node/).
 */
const NODE_VERSION = '26.15.0';
export const TARGETS = {
  linux: {
    node: {file: `node-v${NODE_VERSION}-linux-x64.tar.xz`, sha256: '8cca2e7a67e8e7d21ba7929638b18c5ad1c77a3229c1105b687dd1522b7c3fc6', bin: 'bin/node'},
    uat: 'RunUAT.sh', platform: 'Linux', launcher: '.sh', label: 'linux', engine: join(homedir(), 'UnrealEngine/Linux_Unreal_Engine_5.8.4'),
  },
  windows: {
    node: {file: `node-v${NODE_VERSION}-win-x64.zip`, sha256: '879421a4c4fc4c77a55c8e12ac1e1dadb3c4d4a52292d89d86a853468ba97f53', bin: 'node.exe'},
    uat: 'RunUAT.bat', platform: 'Win64', launcher: '.exe', label: 'win64', engine: 'C:/Program Files/Epic Games/UE_5.8',
  },
};
/** The Linux pin (kept as the package's first export). */
export const NODE = {version: NODE_VERSION, file: TARGETS.linux.node.file, sha256: TARGETS.linux.node.sha256};
const hostTarget = () => (process.platform === 'win32' ? 'windows' : 'linux');

export async function sha256(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

/** A target's pinned Node, downloaded once into `cache`, verified, unpacked; returns its folder (the binary, LICENSE). */
export async function fetchNode(target = 'linux', cache = join(root, 'Intermediate/NodeDist')) {
  const pin = TARGETS[target].node;
  const dir = join(cache, pin.file.replace(/\.(tar\.xz|zip)$/, ''));
  const archive = join(cache, pin.file);
  if (!existsSync(join(dir, pin.bin))) {
    mkdirSync(cache, {recursive: true});
    if (!existsSync(archive)) {
      const url = `https://nodejs.org/dist/v${NODE_VERSION}/${pin.file}`;
      console.log(`Fetching ${url}`);
      const res = await fetch(url);
      if (!res.ok) throw Error(`${url}: HTTP ${res.status}`);
      writeFileSync(archive + '.part', Buffer.from(await res.arrayBuffer()));
      const got = await sha256(archive + '.part');
      if (got !== pin.sha256) throw Error(`${pin.file}: SHA-256 ${got}, expected ${pin.sha256}. Not used.`);
      renameSync(archive + '.part', archive);
    }
    const got = await sha256(archive);
    if (got !== pin.sha256) throw Error(`${archive}: SHA-256 ${got}, expected ${pin.sha256}. Not used.`);
    if (pin.file.endsWith('.tar.xz')) execFileSync('tar', ['-xJf', archive, '-C', cache]);
    // A zip: Windows' own tar (bsdtar) reads it; elsewhere (the Wine check) Python's zipfile does.
    else try { execFileSync('tar', ['-xf', archive, '-C', cache], {stdio: 'ignore'}); } catch { execFileSync('python3', ['-I', '-m', 'zipfile', '-e', archive, cache]); }
  }
  return dir;
}

/**
 * The skating engine into a packaged project folder (`<package>/IceRun`, the game's ProjectDir): bridge/ and
 * runtime/ as the Godot export ships them (IceRunGameMode looks for bridge/host.mjs there), and node/ with the
 * Node binary and its licence (IceRunGameMode prefers node/bin/node, or node/node.exe on Windows, to a Node on PATH).
 */
export function stageEngine(projectDir, nodeDir, target = 'linux') {
  const bin = TARGETS[target].node.bin;
  for (const required of ['bridge/host.mjs', 'runtime/sim/solver.js']) {
    if (!existsSync(join(godot, required))) throw Error(`games/ice-run-godot/${required} is missing: run games/ice-run-unreal/tools/prepare.mjs first.`);
  }
  for (const folder of ['bridge', 'runtime']) {
    if (existsSync(join(projectDir, folder))) throw Error(`${join(projectDir, folder)} already exists: package into a new folder.`);
    cpSync(join(godot, folder), join(projectDir, folder), {recursive: true});
  }
  mkdirSync(dirname(join(projectDir, 'node', bin)), {recursive: true});
  copyFileSync(join(nodeDir, bin), join(projectDir, 'node', bin));  // follows a link: the binary itself
  if (target === 'linux') chmodSync(join(projectDir, 'node', bin), 0o755);
  for (const doc of ['LICENSE', 'README.md']) if (existsSync(join(nodeDir, doc))) cpSync(join(nodeDir, doc), join(projectDir, 'node', doc));
}

/** Starts the staged engine exactly as the game does (node --no-warnings host.mjs <save dir>) and skates two ticks. */
export function smoke(projectDir, saveDir, target = 'linux') {
  return new Promise((resolve, reject) => {
    const child = spawn(join(projectDir, 'node', TARGETS[target].node.bin), ['--no-warnings', join(projectDir, 'bridge/host.mjs'), saveDir], {stdio: ['pipe', 'pipe', 'pipe']});
    const replies = [];
    let buffer = '', err = '';
    const timer = setTimeout(() => { child.kill(); reject(Error(`the staged engine did not answer in 20 s. ${err}`)); }, 20000);
    const send = (id, op, extra = {}) => child.stdin.write(JSON.stringify({id, op, ...extra}) + '\n');
    child.stderr.on('data', d => { err += d; });
    child.on('error', e => { clearTimeout(timer); reject(e); });
    child.stdout.on('data', d => {
      buffer += d;
      for (let n; (n = buffer.indexOf('\n')) >= 0;) {
        const reply = JSON.parse(buffer.slice(0, n)); buffer = buffer.slice(n + 1);
        if (!reply.ok) { clearTimeout(timer); child.kill(); reject(Error(`${reply.error} ${err}`)); return; }
        replies.push(reply);
        if (reply.id === 1) send(2, 'start', {options: {mode: 'free'}});
        else if (reply.id === 2) send(3, 'frame', {controls: {}, ticks: 2});
        else if (reply.id === 3) {
          clearTimeout(timer); child.stdin.end(); child.kill();
          resolve({catalog: Boolean(replies[0].data?.catalog), tick: reply.data?.state?.tick ?? null});
        }
      }
    });
    send(1, 'hello');
  });
}

function newestDirWith(dir, name) {
  // UAT archives to <archive>/Linux/ (the platform's folder); the project folder is the one holding Binaries/.
  for (const entry of readdirSync(dir, {withFileTypes: true})) {
    if (!entry.isDirectory()) continue;
    const path = join(dir, entry.name);
    if (entry.name === name && existsSync(join(path, 'Binaries'))) return path;
    const found = newestDirWith(path, name);
    if (found) return found;
  }
  return null;
}

async function main() {
  const args = process.argv.slice(2);
  const opt = key => args.find(a => a.startsWith(`--${key}=`))?.slice(key.length + 3);
  const target = hostTarget(), t = TARGETS[target];
  const nodeDir = await fetchNode(target);
  const engineOnly = opt('engine-only');
  if (engineOnly) {
    const projectDir = join(engineOnly, 'IceRun');
    mkdirSync(projectDir, {recursive: true});
    stageEngine(projectDir, nodeDir, target);
    const save = join(engineOnly, 'smoke-save');
    console.log('Engine staged and answering:', await smoke(projectDir, save, target));
    return;
  }

  const config = opt('config') ?? 'Shipping';
  if (!['Shipping', 'Development'].includes(config)) throw Error('--config is Shipping or Development');
  const engine = process.env.UE_ROOT ?? t.engine;
  const uat = join(engine, 'Engine/Build/BatchFiles', t.uat);
  if (!existsSync(uat)) throw Error(`No Unreal Engine at ${engine}. Set UE_ROOT to an installed 5.8 build.`);

  // The runtime, the editor module and the imported content, as for a run (each step skips when up to date).
  execFileSync(process.execPath, [join(root, 'tools/prepare.mjs')], {stdio: 'inherit'});

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const out = join(root, 'Packaged', `IceRun-${t.label}-${config.toLowerCase()}-${stamp}`);
  if (existsSync(out)) throw Error(`${out} already exists`);
  mkdirSync(out, {recursive: true});
  const uatArgs = ['BuildCookRun', `-project=${join(root, 'IceRun.uproject')}`, '-noP4', `-platform=${t.platform}`,
    `-clientconfig=${config}`, '-build', '-cook', '-stage', '-pak', '-archive', `-archivedirectory=${out}`,
    '-unattended', '-utf8output'];
  if (target === 'windows') {
    // A .bat runs through cmd.exe; each argument quoted, as the engine sits under "Program Files".
    const q = a => (/[\s"]/.test(a) ? `"${a.replace(/"/g, '""')}"` : a);
    execFileSync('cmd.exe', ['/d', '/s', '/c', `"${[uat, ...uatArgs].map(q).join(' ')}"`], {stdio: 'inherit', windowsVerbatimArguments: true});
  } else {
    execFileSync(uat, uatArgs, {stdio: 'inherit'});
  }

  const projectDir = newestDirWith(out, 'IceRun');
  if (!projectDir) throw Error(`UAT finished but no IceRun/Binaries under ${out}`);
  const packageRoot = dirname(projectDir);
  stageEngine(projectDir, nodeDir, target);
  const smoked = await smoke(projectDir, join(out, 'smoke-save'), target);

  const launcher = readdirSync(packageRoot).find(f => f.endsWith(t.launcher)) ?? `IceRun${t.launcher}`;
  writeFileSync(join(packageRoot, 'README.txt'), `EDGEWORK / Ice Run — Unreal Engine (${t.platform} package, ${config})

Play:
  ${target === 'linux' ? './' : ''}${launcher}            (a gamepad is strongly recommended: the analog triggers are load-bearing)

Needs nothing installed: the skating engine runs on the Node.js ${NODE_VERSION} carried in IceRun/node/
(nodejs.org's official ${t.node.file.replace(/^node-v[\d.]+-|\.(tar\.xz|zip)$/g, '')} build; its licence is IceRun/node/LICENSE). Set ICE_RUN_NODE to use another.
Keep the IceRun/ folder whole: IceRun/bridge and IceRun/runtime are the engine the game starts.

Built from EDGEWORK (Apache-2.0): https://github.com/9x25dillon/KoLd__FEEt.ice_skating_
`);
  const files = {};
  for (const rel of [`IceRun/node/${t.node.bin}`, 'IceRun/bridge/host.mjs', 'IceRun/runtime/sim/solver.js']) files[rel] = await sha256(join(packageRoot, rel));
  writeFileSync(join(packageRoot, 'package-manifest.json'), JSON.stringify({
    format: 'edgework-unreal-package/1', platform: t.platform, config, built: new Date().toISOString(),
    node: {version: NODE_VERSION, archive: t.node.file, archiveSha256: t.node.sha256}, files,
  }, null, 2) + '\n');
  console.log(`Packaged: ${relative(process.cwd(), packageRoot)} (engine smoke: ${JSON.stringify(smoked)})`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch(e => { console.error(e.message); process.exit(1); });

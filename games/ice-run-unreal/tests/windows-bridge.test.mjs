// The Windows bridge (the owner, 2026-12-21: "start the Windows bridge"): FIceBridge starts the engine on Windows
// through Source/IceRun/IceProcessWin.cpp (CreateProcessW, peeked pipes), the Windows package carries the official
// node.exe, and tools/win-bridge-check runs that same process code against node.exe and the real bridge under Wine.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {TARGETS} from '../tools/package.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = path => readFileSync(join(root, path), 'utf8');
const has = cmd => spawnSync('sh', ['-c', `command -v ${cmd}`]).status === 0;

test('the bridge has a Windows path for every step: start, write, read, errors, running, stop, close', () => {
  const cpp = read('Source/IceRun/IceBridge.cpp'), h = read('Source/IceRun/IceBridge.h');
  assert.match(h, /#include "IceProcessWin\.h"/);
  assert.match(h, /#if PLATFORM_WINDOWS\n\tFIceWinProcess Win;\n#else\n\tint InFd = -1;/);
  for (const call of ['IceWinStart(Argv, 4, Win)', 'IceWinWrite(Win.In', 'ReadAvailable(Win.Out, Incoming)', 'ReadAvailable(Win.Err, Errors)',
    'Win.Out != nullptr', 'IceWinExited(Win, 2000)', 'IceWinTerminate(Win)', 'IceWinClose(Win)']) {
    assert.ok(cpp.includes(call), call);
  }
  assert.match(cpp, /#if PLATFORM_LINUX \|\| PLATFORM_WINDOWS\n\tif \(Pid <= 0\)/, 'Poll parses replies the same way on both');
  assert.match(cpp, /FPaths::MakePlatformFilename\(HostArg\)/, 'Windows paths on the command line');
  assert.ok(!cpp.includes('on Linux only'), 'the Linux-only refusal is gone');
});

test('the Windows process layer stays free of <windows.h> in its header and defines what it tests', () => {
  const h = read('Source/IceRun/IceProcessWin.h'), cpp = read('Source/IceRun/IceProcessWin.cpp');
  assert.doesNotMatch(h, /#include/);
  // UBT builds with -Wundef -Werror: PLATFORM_WINDOWS must be defined before it is tested (Unreal's clang caught it).
  assert.ok(cpp.indexOf('#include "HAL/Platform.h"') < cpp.indexOf('#if PLATFORM_WINDOWS'));
  assert.match(cpp, /PROC_THREAD_ATTRIBUTE_HANDLE_LIST/, 'the child inherits its three pipe ends and nothing else');
  assert.match(cpp, /CREATE_NO_WINDOW/, 'no console window flashes up');
  assert.match(cpp, /PeekNamedPipe/, 'reads never wait');
});

test('the Windows game starts ICE_RUN_NODE, else node/node.exe it carries, else node on PATH; the package pins that node.exe', () => {
  const mode = read('Source/IceRun/IceRunGameMode.cpp');
  assert.match(mode, /#if PLATFORM_WINDOWS\n\t\tconst FString Bundled = FPaths::Combine\(Project, TEXT\("node\/node\.exe"\)\);\n#else/);
  const w = TARGETS.windows;
  assert.match(w.node.sha256, /^[0-9a-f]{64}$/);
  assert.match(w.node.file, /^node-v\d+\.\d+\.\d+-win-x64\.zip$/);
  assert.equal(w.node.file.match(/v([\d.]+)-/)[1], TARGETS.linux.node.file.match(/v([\d.]+)-/)[1], 'one Node version for both packages');
  assert.deepEqual([w.node.bin, w.platform, w.uat], ['node.exe', 'Win64', 'RunUAT.bat']);
});

test('on Windows, prepare.mjs builds with Build.bat into the Win64 editor module, and run.cmd plays from the repo', () => {
  const prep = read('tools/prepare.mjs');
  for (const part of ["'C:/Program Files/Epic Games/UE_5.8'", "'Engine/Binaries/Win64/UnrealEditor-Cmd.exe'", "'Engine/Build/BatchFiles/Build.bat'",
    "'Binaries/Win64/UnrealEditor-IceRun.dll'", "win ? 'Win64' : 'Linux'", "'cmd.exe'"]) assert.ok(prep.includes(part), part);
  assert.doesNotMatch(prep, /execFileSync\((build|editorCmd),/, 'both go through run(), which sends a .bat through cmd.exe');
  const cmd = read('run.cmd');
  assert.match(cmd, /\r\n/, 'CRLF, as cmd.exe expects');
  assert.match(cmd, /node "%~dp0tools\\prepare\.mjs" \|\| exit \/b 1/);
  assert.match(cmd, /Engine\\Binaries\\Win64\\UnrealEditor\.exe" "%~dp0IceRun\.uproject" -game/);
});

const prefix = process.env.WINEPREFIX ?? join(root, 'Intermediate/WinePrefix');
const cached = existsSync(join(root, 'Intermediate/NodeDist', TARGETS.windows.node.file));
const runtime = existsSync(join(root, '../ice-run-godot/runtime/sim/solver.js'));
const wineSkip = !has('wine') || !has('winegcc') ? 'needs wine and winegcc'
  : !cached || !existsSync(prefix) ? 'run tools/win-bridge-check/run.mjs once (fetches node.exe, sets up the Wine prefix)'
  : !runtime ? 'needs the prepared bridge runtime' : false;

test('under Wine, the Windows process code runs node.exe and the real bridge: hello, start, frame, quit, stderr, stop', {skip: wineSkip, timeout: 900000}, async () => {
  const {runWindowsBridgeCheck} = await import('../tools/win-bridge-check/run.mjs');
  const result = await runWindowsBridgeCheck();
  const expected = ['quote-roundtrip', 'start-engine', 'hello', 'start-free-skate', 'frame-two-ticks', 'read-does-not-wait',
    'quit-exits', 'stdout-closes', 'closed', 'stderr-apart', 'terminate', 'missing-node'];
  assert.deepEqual(Object.keys(result.checks), expected, result.lines.join('\n'));
  for (const name of expected) assert.equal(result.checks[name], 'PASS', result.lines.join('\n'));
  assert.equal(result.status, 0);
});

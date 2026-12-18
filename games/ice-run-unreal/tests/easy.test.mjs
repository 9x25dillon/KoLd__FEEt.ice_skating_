// Unreal parity for the Easy tags (the owner, 2026-12-18: Easy runs count, tagged; Godot #247). The bridge
// sends frame.easy (the switch the run was laid with), result.easy, board entries' easy and career
// armBestEasy; the client marks each where it shows the record, and keeps its floating best's tag in its
// preferences, as main.gd does. Source checks only: the Unreal module is not compiled here.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = path => readFileSync(join(root, path), 'utf8');

test('the HUD and the result say a run was on Easy', () => {
  const hud = read('Source/IceRun/IceRunHUD.cpp'), menus = read('Source/IceRun/IceRunMenus.cpp');
  assert.match(hud, /Raw->TryGetBoolField\(TEXT\("easy"\), bRunEasy\)/);
  assert.match(hud, /bEasyRun \? TEXT\("   ·   EASY"\)/);
  assert.match(menus, /R->TryGetBoolField\(TEXT\("easy"\), bResultEasy\) && bResultEasy\) P\.Notes\.Add\(TEXT\("Skated on Easy mode"\)\)/);
});

test('the board, the drill bests and the floating best carry the tag', () => {
  const modes = read('Source/IceRun/IceRunModes.cpp'), menus = read('Source/IceRun/IceRunMenus.cpp');
  const hud = read('Source/IceRun/IceRunHUD.cpp'), mode = read('Source/IceRun/IceRunGameMode.cpp');
  const header = read('Source/IceRun/IceRunGameMode.h');
  assert.match(modes, /Flag\(E, TEXT\("easy"\)\) \? TEXT\("   · Easy"\)/);
  assert.match(menus, /Arr\(Career, TEXT\("armBestEasy"\)\)/);
  assert.match(menus, /BestEasy\[I\]->AsBool\(\) \? TEXT\(" \(Easy\)"\)/);
  assert.match(header, /bool bFloatingBestEasy = false;/);
  assert.match(header, /bool FloatingBestEasy\(\) const \{ return bFloatingBestEasy; \}/);
  assert.match(mode, /bFloatingBestEasy = Latest\.Raw->TryGetBoolField\(TEXT\("easy"\), bRunEasy\) && bRunEasy;/);
  assert.match(menus, /P->SetBoolField\(TEXT\("floatingBestEasy"\), bFloatingBestEasy\)/);
  assert.match(menus, /TryGetBoolField\(TEXT\("floatingBestEasy"\), bSavedBestEasy\)/);
  assert.match(menus, /bFloatingBestEasy \? TEXT\(" \(Easy\)"\)/);
  assert.match(hud, /Mode->FloatingBestEasy\(\) \? TEXT\(" \(Easy\)"\)/);
});

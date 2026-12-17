// Unreal parity for the floating rink (game/floating.ts, Godot #229): the bridge tilts the sim and sends
// floating {index, total, slope, angle, downhill, target, done, elapsed}; the client offers it, draws the
// beacons, keeps a best time, and tilts the picture by the sim's own tilt the way main.gd tilts its deck.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = path => readFileSync(join(root, path), 'utf8');
const bridgeSkip = existsSync(join(root, '../ice-run-godot/runtime/game/floating.js')) ? false : 'needs the prepared bridge runtime';

test('the client wires the floating rink: menu, best time, HUD, minimap, beacon rings', () => {
  const menus = read('Source/IceRun/IceRunMenus.cpp'), hud = read('Source/IceRun/IceRunHUD.cpp');
  const rink = read('Source/IceRun/IceRink.cpp'), mode = read('Source/IceRun/IceRunGameMode.cpp');
  assert.match(menus, /StartMode\(TEXT\("floating"\)\)/);
  assert.match(menus, /TryGetNumberField\(TEXT\("floatingBest"\), V\)/);
  assert.match(menus, /P->SetNumberField\(TEXT\("floatingBest"\), FloatingBest\)/);
  assert.match(mode, /Options->SetNumberField\(TEXT\("floatingBest"\), FloatingBest\)/);
  assert.match(mode, /FloatingBest = Time;/);
  assert.match(hud, /F\.Mode == TEXT\("floating"\)/);
  assert.match(hud, /DrawCourseDots\(TEXT\("floatingBeacons"\), TEXT\("floating"\)/);
  assert.match(rink, /bFloating \? TEXT\("floatingBeacons"\)/);
  assert.match(rink, /CourseKind == 5/);
});

test('the picture tilts by the sim\'s own tilt: the camera takes the inverse of the deck turn', () => {
  const mode = read('Source/IceRun/IceRunGameMode.cpp'), cam = read('Source/IceRun/IceShotCamera.cpp');
  assert.match(mode, /bool AIceRunGameMode::FloatingTilt\(FQuat& Tilt\) const/);
  assert.match(mode, /GetNumberField\(TEXT\("angle"\)\)/);
  assert.match(mode, /GetNumberField\(TEXT\("downhill"\)\)/);
  // Whatever the handedness, the downhill edge is the one that goes down.
  assert.match(mode, /if \(Tilt\.RotateVector\(Down\)\.Z > 0\.0\) Tilt = FQuat\(Axis, -Angle\);/);
  assert.match(cam, /Game->FloatingTilt\(Tilt\)/);
  assert.match(cam, /const FQuat Back = Tilt\.Inverse\(\);/);
});

test('the bridge sends what the client reads, and the sheet tilts', {skip: bridgeSkip}, async () => {
  const {IceEngine, emptyControls} = await import('../../ice-run-godot/bridge/engine.mjs');
  const e = new IceEngine();
  const beacons = e.catalog().floatingBeacons;
  assert.ok(beacons.length > 0 && beacons.every(b => [b.x, b.y, b.r].every(Number.isFinite)));
  let f = e.start({mode: 'floating', floatingBest: 42});
  for (const k of ['index', 'total', 'slope', 'angle', 'downhill', 'title', 'hint', 'target', 'done', 'elapsed']) assert.ok(k in f.floating, k);
  assert.equal(f.floating.total, beacons.length);
  for (let i = 0; i < 50; i++) f = e.advance(emptyControls(), 12);
  assert.ok(Math.abs(f.floating.angle) > 1e-3, `tilted after 5 s: ${f.floating.angle} rad`);
  assert.ok(Number.isFinite(f.floating.downhill));
});

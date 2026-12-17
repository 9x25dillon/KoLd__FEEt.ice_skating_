// Unreal parity for the assist tiers and the figure-eight carving drill (Godot #237, #239): the bridge
// serves them (mode carvefeel, configure tier, op tierDecision); the client offers the drill, draws its
// circles on the rink and the minimap, counts it down, offers the tiers after it, and keeps the tier.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = path => readFileSync(join(root, path), 'utf8');
const godot = join(root, '../ice-run-godot');
const bridgeSkip = existsSync(join(godot, 'runtime/game/carvefeel-drill.js')) ? false : 'needs the prepared bridge runtime';

test('the client wires the drill: menu, HUD countdown, minimap circles, rink rings', () => {
  const menus = read('Source/IceRun/IceRunMenus.cpp'), hud = read('Source/IceRun/IceRunHUD.cpp');
  const rink = read('Source/IceRun/IceRink.cpp'), mode = read('Source/IceRun/IceRunGameMode.cpp');
  assert.match(menus, /StartMode\(TEXT\("carvefeel"\)\)/);
  // seconds is the drill's time left already (game/carvefeel.ts); elapsed is not taken off it again.
  assert.match(hud, /F\.Mode == TEXT\("carvefeel"\)/);
  assert.match(hud, /FMath::Max\(0\.0, Num\(Carve, TEXT\("seconds"\), 30\.0\)\)\)/);
  assert.doesNotMatch(hud, /TEXT\("seconds"\), 30\.0\) - Num\(Carve, TEXT\("elapsed"\)\)/);
  assert.match(hud, /TryGetArrayField\(TEXT\("carveCircles"\), Circles\)/);
  assert.match(rink, /bCarve \? TEXT\("carveCircles"\)/);
  assert.match(rink, /CourseKind == 4/);
  assert.match(mode, /Latest\.Mode == TEXT\("carvefeel"\) && Latest\.Raw->TryGetObjectField\(TEXT\("carve"\), Progress\)/);
});

test('the tier: a settings line, sent with every configure, kept in preferences, offered after the drill', () => {
  const menus = read('Source/IceRun/IceRunMenus.cpp'), mode = read('Source/IceRun/IceRunGameMode.cpp');
  assert.match(menus, /Assist tier   ◀  %s  ▶/);
  assert.match(menus, /CatalogList\(TEXT\("tiers"\)\)/);
  assert.match(mode, /Options->SetStringField\(TEXT\("tier"\), TierChoice\)/);
  assert.match(menus, /P->SetStringField\(TEXT\("tier"\), TierChoice\)/);
  assert.match(menus, /TryGetStringField\(TEXT\("tier"\), Tier\)/);
  assert.match(menus, /Obj\(R, TEXT\("tierOffer"\)\)/);
  assert.match(menus, /SendOp\(TEXT\("tierDecision"\), Payload\)/);
  assert.match(mode, /Reply\.Op == TEXT\("tierDecision"\)/);
  assert.match(menus, /%s \(tier default\)/);
});

test('the bridge serves what the client reads', {skip: bridgeSkip}, async () => {
  const {IceEngine, emptyControls} = await import('../../ice-run-godot/bridge/engine.mjs');
  const e = new IceEngine();
  const cat = e.catalog();
  assert.deepEqual(cat.tiers.map(t => t.id), ['club', 'novice', 'senior']);
  for (const t of cat.tiers) assert.equal(typeof t.balanceAssist, 'number');
  assert.equal(cat.carveCircles.length, 2);
  for (const c of cat.carveCircles) for (const k of ['x', 'y', 'r']) assert.equal(typeof c[k], 'number');
  e.configure({tier: 'club'});
  let f = e.start({mode: 'carvefeel'});
  for (const k of ['title', 'hint', 'stage', 'requiredEdge', 'rms', 'edgeShare', 'seconds', 'lobe']) assert.ok(k in f.carve, k);
  for (let i = 0; i < 320 && !f.finished; i++) f = e.advance(emptyControls(), 12);   // 30 s and a little: the drill ends just past its 30th second
  assert.equal(f.finished, true);
  assert.ok(['reading', 'agrees', 'offer'].includes(f.result.tierOffer.kind));
  assert.equal(typeof f.result.tierOffer.text, 'string');
});

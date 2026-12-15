// Coach Mara Ellison on the kiss-and-cry bench: model, Godot script, and Unreal registration.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const readText = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('Coach Mara Ellison wears her own model on the kiss-and-cry bench', () => {
  const kc = readText('../scripts/kiss_cry.gd');
  assert.match(kc, /res:\/\/assets\/generated\/coach-mara\.glb/);
  assert.match(kc, /coach_sequence/);
  assert.match(kc, /coach\.queue_free\(\)/);
  assert.doesNotMatch(kc, /var\s+\w+\s*:=\s*\w+\.get\(/, 'kiss_cry.gd avoids Godot 4.7 Variant := on Dictionary.get()');
  for (const f of ['coach-mara.glb', 'coach-mara.glb.import']) {
    assert.ok(existsSync(new URL(`../assets/generated/${f}`, import.meta.url)), f);
  }
});

test('Coach Mara is whitelisted in Godot .gitignore and registered in Unreal content lists', () => {
  const ignore = readText('../.gitignore');
  assert.match(ignore, /^!assets\/generated\/coach-mara\.glb$/m);
  assert.match(ignore, /^!assets\/generated\/coach-mara\.glb\.import$/m);
  const ueBuild = readText('../../ice-run-unreal/tools/build_content.py');
  assert.match(ueBuild, /coach-mara\.glb/);
  const uePrep = readText('../../ice-run-unreal/tools/prepare.mjs');
  assert.match(uePrep, /'coach-mara'/);
});

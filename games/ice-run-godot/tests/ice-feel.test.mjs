// Ice-feel telemetry, fatigue cue, snow bursts, and audio wiring checks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { IceEngine } from '../bridge/engine.mjs';
import { NEUTRAL_INPUT } from '../runtime/sim/types.js';
import { replayDigest } from '../runtime/sim/replay.js';

const readScript = (name) => readFileSync(new URL(`../scripts/${name}`, import.meta.url), 'utf8');

test('bridge snapshot emits legsCue and live balance telemetry without altering sim digests', () => {
  const a = new IceEngine();
  const b = new IceEngine();
  a.start({ mode: 'composer', sequence: ['jump'] });
  b.start({ mode: 'composer', sequence: ['jump'] });

  const startSnap = a.snapshot();
  assert.equal(startSnap.legsCue.level, 'fresh');
  assert.equal(startSnap.legsCue.jumpRisk, false);
  assert.equal(typeof startSnap.balance.lean, 'number');
  assert.equal(typeof startSnap.balance.edge, 'number');
  assert.ok(startSnap.balance.fallLean > 0);

  for (let i = 0; i < 120; i++) {
    a.tick({ ...NEUTRAL_INPUT, knee: 0.35, weight: 0.5, push: i % 60 === 0 });
    b.tick({ ...NEUTRAL_INPUT, knee: 0.35, weight: 0.5, push: i % 60 === 0 });
    a.snapshot();
  }
  assert.equal(replayDigest(a.state, []), replayDigest(b.state, []));

  a.state.legs = 0.68;
  const tiredSnap = a.snapshot();
  assert.equal(tiredSnap.legsCue.level, 'spent');
  assert.equal(tiredSnap.legsCue.jumpRisk, true);
  assert.match(tiredSnap.legsCue.tip, /68%/);
});

test('Godot presentation scripts wire broadcast telemetry, ice bursts, and procedural audio safely', () => {
  const broadcast = readScript('broadcast.gd');
  const skater = readScript('skater.gd');
  const main = readScript('main.gd');

  for (const symbol of ['legsCue', 'JUMP_LOAD_MIN', 'JUMP_LOAD_MAX', 'balance', 'footChange', 'combo', 'pcsScore', 'musicCredit']) {
    assert.ok(broadcast.includes(symbol), `broadcast.gd missing ${symbol}`);
  }
  for (const symbol of ['landing_burst', 'trigger_ice_burst', 'carve_spray', 'was_fallen_burst']) {
    assert.ok(skater.includes(symbol), `skater.gd missing ${symbol}`);
  }
  for (const symbol of ['takeoff_envelope', 'landing_bite', 'fall_envelope', 'carve_phase', 'spin_phase', 'legsCue']) {
    assert.ok(main.includes(symbol), `main.gd missing ${symbol}`);
  }
  // Guard against Godot 4.7 Variant `:=` inference regressions on Dictionary.get().
  for (const [name, src] of [['broadcast.gd', broadcast], ['skater.gd', skater], ['main.gd', main]]) {
    assert.doesNotMatch(src, /var\s+\w+\s*:=\s*\w+\.get\(/, `${name} uses := directly on Dictionary.get()`);
  }
});

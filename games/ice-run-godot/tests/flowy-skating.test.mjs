import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { IceEngine } from '../bridge/engine.mjs';
import { createState, step } from '../runtime/sim/solver.js';
import { IceGrid } from '../runtime/sim/ice.js';
import { NEUTRAL_INPUT } from '../runtime/sim/types.js';
import { verifyReplay, parseReplay } from '../runtime/sim/replay.js';
import { FOOT_PREP, EXTEND_EDGE_DWELL, EXTEND_ARC_MAX } from '../runtime/game/footprep.js';
import { performancePose } from '../runtime/game/appearance.js';
import { SEGMENT } from '../runtime/app/draw.js';

const skaterSource = readFileSync(new URL('../scripts/skater.gd', import.meta.url), 'utf8');

test('skater.gd wires flowy figure-skating carriage, check-out, springs, and free-leg styling cleanly', () => {
  for (const token of [
    'func spring_step(',
    'func follow_landing(',
    'func checkout_amount(',
    'var arm_vel:',
    'var free_vel:',
    'var breath_clock',
    'var edge_flow',
    'var head_tilt',
    'var chest_lift',
    'var pointed_fwd',
    'var free_pole',
    'var inside_edge',
  ]) {
    assert.ok(skaterSource.includes(token), `skater.gd should include ${token}`);
  }
  // Godot 4.7.2 strict typing: never infer := from Variant-returning dict.get(...)
  const variantInfer = /^\s*var\s+\w+\s*:=\s*\w+\.get\(/gm;
  const matches = skaterSource.match(variantInfer) ?? [];
  assert.deepEqual(matches, [], `GDScript 4.7 Variant inference hazard found: ${matches.join(', ')}`);
});

test('footprep extended glide line is longer, higher, earlier on edges, and stays non-crossing', () => {
  assert.ok(FOOT_PREP.extended.ahead <= -0.45, `extended ahead ${FOOT_PREP.extended.ahead} should trail generously`);
  assert.ok(FOOT_PREP.extended.lift >= 0.20, `extended lift ${FOOT_PREP.extended.lift} should clear the ice cleanly`);
  assert.ok(FOOT_PREP.extended.out - EXTEND_ARC_MAX >= 0.01, 'extended foot must stay clear of crossing the skating line');
  assert.ok(EXTEND_EDGE_DWELL[0] < EXTEND_EDGE_DWELL[1] && EXTEND_EDGE_DWELL[0] <= 0.40,
    'edge dwell should bloom earlier into the extended glide line');
});

test('flowy presentation changes leave the physics solver and replay contract byte-exact', () => {
  const engine = new IceEngine();
  const ref = createState(engine.params, 4.5);
  const ice = new IceGrid(engine.params.rinkHalfLength, engine.params.rinkHalfWidth);
  for (let i = 0; i < 300; i++) {
    const input = { ...NEUTRAL_INPUT, lean: 0.32 * Math.sin(i * 0.015), knee: 0.45, weight: i < 150 ? 0 : 1, push: i === 20 || i === 170 };
    step(ref, input, engine.params, 1 / 120, [], ice);
    engine.tick(input);
    assert.deepEqual(engine.state, ref, `presentation must not alter solver state at tick ${i + 1}`);
  }
  assert.equal(verifyReplay(parseReplay(engine.exportReplay())).divergence, null);
});

test('browser performancePose creates asymmetric circle-checking arms and preserves planted blades and segment lengths', () => {
  const engine = new IceEngine();
  const s = createState(engine.params, 5.5);
  const ice = new IceGrid(engine.params.rinkHalfLength, engine.params.rinkHalfWidth);
  for (let i = 0; i < 120; i++) {
    step(s, { ...NEUTRAL_INPUT, lean: 0.38, knee: 0.4, weight: 0 }, engine.params, 1 / 120, [], ice);
  }
  const before = structuredClone(s);
  const posed = performancePose(s, engine.params, false);
  assert.deepEqual(s, before, 'performancePose must never mutate solver state');
  // Planted left blade stays strictly at solver contact
  assert.equal(posed.body.feet[0].x, s.blade[0].contact.x);
  assert.equal(posed.body.feet[0].y, s.blade[0].contact.y);
  // Free right leg keeps exact SEGMENT thigh and shin lengths
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  assert.ok(Math.abs(dist(posed.body.hips[1], posed.body.knees[1]) - SEGMENT) < 1e-6);
  assert.ok(Math.abs(dist(posed.body.knees[1], posed.body.feet[1]) - SEGMENT) < 1e-6);
  // Left carve: inside (left) hand floats further forward along heading than outside (right) hand
  const projFwd = (pt) => (pt.x - s.pos.x) * s.heading.x + (pt.y - s.pos.y) * s.heading.y;
  assert.ok(projFwd(posed.body.hands[0]) > projFwd(posed.body.hands[1]) + 0.15,
    'inside arm should lead forward along the curve while outside arm opens back');
});

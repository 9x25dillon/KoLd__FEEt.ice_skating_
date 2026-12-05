// AAA broadcast presentation & sports game-feel contract tests (presentation only).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const readText = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

const AAA_SHADERS = [
  'ice.gdshader',
  'hair.gdshader',
  'crowd.gdshader',
  'ribbon_led.gdshader',
  'jumbotron.gdshader',
  'volumetric_beam.gdshader',
  'speed_fx.gdshader',
];

function uniformsOf(src) {
  const names = new Set();
  for (const m of src.matchAll(/^\s*uniform\s+\w+\s+(\w+)/gm)) names.add(m[1]);
  return names;
}

test('all AAA presentation shaders have valid headers, balanced braces, and no fragment INSTANCE_CUSTOM misuse', () => {
  for (const name of AAA_SHADERS) {
    const src = readText(`../shaders/${name}`);
    assert.match(src, /shader_type\s+(spatial|canvas_item);/, `${name} missing shader_type`);
    let depth = 0;
    for (const ch of src) {
      if (ch === '{') depth++;
      else if (ch === '}') depth--;
      assert.ok(depth >= 0, `${name} has unmatched closing brace`);
    }
    assert.equal(depth, 0, `${name} has unclosed brace`);
    const fragIdx = src.indexOf('void fragment()');
    if (fragIdx >= 0) {
      assert.ok(!src.slice(fragIdx).includes('INSTANCE_CUSTOM'), `${name} reads INSTANCE_CUSTOM in fragment()`);
    }
  }
});

test('arena.gd wires AgX tonemapper, real shadows, LED ribbons, live Jumbotron, volumetric beams, and frosted ice wear map', () => {
  const arena = readText('../scripts/arena.gd');
  const iceU = uniformsOf(readText('../shaders/ice.gdshader'));
  const ribbonU = uniformsOf(readText('../shaders/ribbon_led.gdshader'));
  const jumboU = uniformsOf(readText('../shaders/jumbotron.gdshader'));
  const beamU = uniformsOf(readText('../shaders/volumetric_beam.gdshader'));

  assert.match(arena, /TONE_MAPPER_AGX/);
  // Regression guard: previously `light.shadow_enabled = setup[2]>1` left every arena light shadowless.
  assert.doesNotMatch(arena, /shadow_enabled\s*=\s*setup\[2\]\s*>\s*1/);
  assert.match(arena, /light\.shadow_enabled\s*=\s*setup_idx\s*==\s*0/);
  assert.match(arena, /follow_spot\.shadow_enabled\s*=\s*true/);
  assert.match(arena, /func update_jumbotron\(/);
  assert.match(arena, /func celebrate\(/);
  assert.match(arena, /func stamp_wear\(/);
  assert.match(arena, /func stamp_landing_wear\(/);

  for (const m of arena.matchAll(/ice_material\.set_shader_parameter\("(\w+)"/g)) {
    assert.ok(iceU.has(m[1]), `ice.gdshader missing uniform ${m[1]}`);
  }
  for (const m of arena.matchAll(/ribbon_led_mat\.set_shader_parameter\("(\w+)"/g)) {
    assert.ok(ribbonU.has(m[1]), `ribbon_led.gdshader missing uniform ${m[1]}`);
  }
  for (const m of arena.matchAll(/jumbotron_mat\.set_shader_parameter\("(\w+)"/g)) {
    assert.ok(jumboU.has(m[1]), `jumbotron.gdshader missing uniform ${m[1]}`);
  }
  const crowdU = uniformsOf(readText('../shaders/crowd.gdshader'));
  for (const m of arena.matchAll(/crowd_material\.set_shader_parameter\("(\w+)"/g)) {
    assert.ok(crowdU.has(m[1]), `crowd.gdshader missing uniform ${m[1]}`);
  }
  for (const m of arena.matchAll(/beam_mat\.set_shader_parameter\("(\w+)"/g)) {
    assert.ok(beamU.has(m[1]), `volumetric_beam.gdshader missing uniform ${m[1]}`);
  }
});

test('skater.gd has anisotropic hair, cold-air breath vapor, hero rim light, sparkling carve spray, and avoids amount_ratio bug', () => {
  const skater = readText('../scripts/skater.gd');
  const hairU = uniformsOf(readText('../shaders/hair.gdshader'));
  assert.match(skater, /var sparkle_spray: CPUParticles3D/);
  assert.match(skater, /var breath_vapor: CPUParticles3D/);
  assert.match(skater, /var hero_rim: OmniLight3D/);
  assert.match(skater, /shaders\/hair\.gdshader/);
  for (const m of skater.matchAll(/hair_mat\.set_shader_parameter\("(\w+)"/g)) {
    assert.ok(hairU.has(m[1]), `hair.gdshader missing uniform ${m[1]}`);
  }
  assert.doesNotMatch(skater, /landing_burst\.amount_ratio/, 'CPUParticles3D has no amount_ratio in Godot 4.7');
});

test('instant_replay.gd, director_cam.gd, broadcast.gd, and main.gd wire slow-mo replay, crane intro, screen FX, and haptics safely', () => {
  const broadcast = readText('../scripts/broadcast.gd');
  const fxU = uniformsOf(readText('../shaders/speed_fx.gdshader'));
  for (const m of broadcast.matchAll(/screen_fx_mat\.set_shader_parameter\("(\w+)"/g)) {
    assert.ok(fxU.has(m[1]), `speed_fx.gdshader missing uniform ${m[1]}`);
  }
  assert.match(broadcast, /func draw_replay_hud\(/);
  assert.match(broadcast, /func set_replay_state\(/);

  const director = readText('../scripts/director_cam.gd');
  assert.match(director, /func spring_v3\(/);
  assert.match(director, /func trigger_landing\(/);
  assert.match(director, /func trigger_takeoff\(/);
  assert.match(director, /func start_intro\(/);
  assert.match(director, /func skip_intro\(/);
  assert.match(director, /rotate_object_local\(Vector3\.FORWARD/);

  const replay = readText('../scripts/instant_replay.gd');
  assert.match(replay, /SLOW_RATE\s*:=\s*0\.32/);
  assert.match(replay, /TAKEOFF CRANE/);
  assert.match(replay, /APEX ORBIT/);
  assert.match(replay, /BLADE CLOSE-UP/);

  const main = readText('../scripts/main.gd');
  assert.match(main, /const DirectorCam = preload\("res:\/\/scripts\/director_cam\.gd"\)/);
  assert.match(main, /const InstantReplay = preload\("res:\/\/scripts\/instant_replay\.gd"\)/);
  assert.match(main, /func toggle_instant_replay\(/);
  assert.match(main, /director\.step\(/);
  assert.match(main, /update_carve_haptics\(/);
  assert.match(main, /arena\.update_jumbotron\(/);
  assert.match(main, /arena\.stamp_landing_wear\(/);

  for (const file of ['arena.gd', 'broadcast.gd', 'director_cam.gd', 'instant_replay.gd', 'main.gd', 'skater.gd']) {
    const src = readText(`../scripts/${file}`);
    assert.doesNotMatch(src, /var\s+\w+\s*:=\s*\w+\.get\(/, `${file} uses := directly on Dictionary.get()`);
  }
});

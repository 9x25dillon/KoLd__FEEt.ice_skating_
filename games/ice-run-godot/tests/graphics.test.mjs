// Graphics, shader contract, and venue-reflection wiring checks (presentation only).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const readText = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

const SHADERS = [
  'ice.gdshader',
  'trace.gdshader',
  'glass.gdshader',
  'fabric.gdshader',
  'sheer.gdshader',
  'eye.gdshader',
  'crowd.gdshader',
  'contact.gdshader',
  'menu.gdshader',
];

function uniformsOf(src) {
  const names = new Set();
  for (const m of src.matchAll(/^\s*uniform\s+\w+\s+(\w+)/gm)) names.add(m[1]);
  return names;
}

test('all Godot shaders have valid headers, balanced braces, and no fragment INSTANCE_CUSTOM misuse', () => {
  for (const name of SHADERS) {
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

test('every arena.gd shader parameter call matches a declared shader uniform', () => {
  const arena = readText('../scripts/arena.gd');
  const iceUniforms = uniformsOf(readText('../shaders/ice.gdshader'));
  const glassUniforms = uniformsOf(readText('../shaders/glass.gdshader'));
  const crowdUniforms = uniformsOf(readText('../shaders/crowd.gdshader'));

  for (const m of arena.matchAll(/ice_material\.set_shader_parameter\("(\w+)"/g)) {
    assert.ok(iceUniforms.has(m[1]), `ice.gdshader missing uniform ${m[1]}`);
  }
  for (const m of arena.matchAll(/glass_material\.set_shader_parameter\("(\w+)"/g)) {
    assert.ok(glassUniforms.has(m[1]), `glass.gdshader missing uniform ${m[1]}`);
  }
  for (const m of arena.matchAll(/crowd_material\.set_shader_parameter\("(\w+)"/g)) {
    assert.ok(crowdUniforms.has(m[1]), `crowd.gdshader missing uniform ${m[1]}`);
  }
  // Confirm outdoor/venue reflection uniforms and follow-spot + glass are wired in apply_venue.
  for (const required of ['roof_strength', 'fixture_tint', 'outdoor_mode', 'string_light_strength', 'wash_strength', 'flash_strength', 'rink_glass', 'follow_spot', 'use_custom_data']) {
    assert.ok(arena.includes(required), `arena.gd missing ${required}`);
  }
});

test('skater.gd and arena.gd avoid Godot 4.7 Variant := inference hazards on Dictionary.get()', () => {
  for (const file of ['arena.gd', 'skater.gd']) {
    const src = readText(`../scripts/${file}`);
    assert.doesNotMatch(src, /var\s+\w+\s*:=\s*\w+\.get\(/, `${file} uses := directly on Dictionary.get()`);
  }
});

// The Serac Descent — Phase 0 shader contract & static ALU budget test.
// Run with: GODOT_BIN=/nonexistent-godot node --test games/ice-run-godot/tests/serac-shaders.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const readText = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

function uniformsOf(src) {
  const names = new Set();
  for (const m of src.matchAll(/^\s*uniform\s+\w+\s+(\w+)/gm)) names.add(m[1]);
  return names;
}

// Conservative static ALU estimator for fragment() (arithmetic, transcendental, smoothstep/mix/clamp ops).
// Not a driver-compiled ISA count; recorded alongside §7 caps until Godot/RenderDoc reports compiled counts.
function estimateFragmentAlu(src) {
  const body = src.slice(src.indexOf('void fragment()'));
  const cleaned = body.replace(/\/\/[^\n]*/g, '').replace(/\d+e[+-]?\d+/gi, '0');
  const ops = cleaned.match(/[+\-*/](?!=)/g)?.length ?? 0;
  const fns = cleaned.match(/\b(mix|smoothstep|clamp|pow|sin|cos|dot|length|normalize|refract|abs|max|min|noise|tri)\s*\(/g)?.length ?? 0;
  return ops + fns * 2;
}

const SPEC = [
  {
    file: 'glacier_serac.gdshader',
    cap: 110,
    uniforms: ['shallow_ice', 'deep_ice', 'frost_tint', 'sun_dir', 'sss_strength', 'strata_scale', 'parallax_depth'],
    varName: 'serac_mat',
  },
  {
    file: 'crevasse_mist.gdshader',
    cap: 45,
    uniforms: ['mist_deep', 'mist_lit', 'density', 'scroll_speed', 'cam_fade_m'],
    varName: 'mist_mat',
  },
  {
    file: 'calving_plume.gdshader',
    cap: 60,
    uniforms: ['plume_color', 'sun_rim', 'progress', 'lane_seed'],
    varName: 'plume_mat',
  },
];

test('Phase 0 glacier shaders satisfy headers, delimiters, uniforms, and zero sim/ coupling', () => {
  const over = [];
  for (const s of SPEC) {
    const src = readText(`../shaders/${s.file}`);
    assert.match(src, /shader_type\s+spatial;/, `${s.file} missing shader_type spatial`);
    let depth = 0, parens = 0;
    for (const ch of src) {
      if (ch === '{') depth++; else if (ch === '}') depth--;
      if (ch === '(') parens++; else if (ch === ')') parens--;
      assert.ok(depth >= 0 && parens >= 0, `${s.file} unmatched closing delimiter`);
    }
    assert.equal(depth, 0, `${s.file} unclosed brace`);
    assert.equal(parens, 0, `${s.file} unclosed paren`);
    const frag = src.slice(src.indexOf('void fragment()'));
    assert.ok(!frag.includes('INSTANCE_CUSTOM'), `${s.file} reads INSTANCE_CUSTOM in fragment()`);
    const u = uniformsOf(src);
    for (const req of s.uniforms) assert.ok(u.has(req), `${s.file} missing uniform ${req}`);
    const est = estimateFragmentAlu(src);
    console.log(`[ALU-EST] ${s.file}: ${est} static ops vs cap <= ${s.cap} (headroom: ${s.cap - est})`);
    if (est > s.cap) over.push(`${s.file}: ${est} > ${s.cap}`);
  }
  assert.deepEqual(over, [], `Static ALU over budget: ${over.join(', ')}`);
});

test('serac_lookdev.gd wires every uniform cleanly, avoids Variant := pitfalls, and stays outside sim/', () => {
  const gd = readText('../scripts/serac_lookdev.gd');
  const codeOnly = gd.replace(/#[^\n]*/g, '');
  assert.doesNotMatch(gd, /var\s+\w+\s*:=\s*\w+\.get\(/, 'serac_lookdev.gd uses := directly on Dictionary.get()');
  assert.doesNotMatch(codeOnly, /sim\//, 'Phase 0 look-dev must not couple to sim/');
  for (const s of SPEC) {
    const u = uniformsOf(readText(`../shaders/${s.file}`));
    const re = new RegExp(`${s.varName}\\.set_shader_parameter\\("(\\w+)"`, 'g');
    for (const m of gd.matchAll(re)) assert.ok(u.has(m[1]), `${s.file} missing uniform ${m[1]}`);
  }
  const iceU = uniformsOf(readText('../shaders/ice.gdshader'));
  for (const m of gd.matchAll(/ice_mat\.set_shader_parameter\("(\w+)"/g)) assert.ok(iceU.has(m[1]), `ice.gdshader missing ${m[1]}`);
  const beamU = uniformsOf(readText('../shaders/volumetric_beam.gdshader'));
  for (const m of gd.matchAll(/beam_mat\.set_shader_parameter\("(\w+)"/g)) assert.ok(beamU.has(m[1]), `volumetric_beam.gdshader missing ${m[1]}`);
});

// The Serac Descent — Phase 0 shader contract, static regex proxy guard, and real SPIR-V ceiling test.
// Run with: GODOT_BIN=/nonexistent-godot node --test games/ice-run-godot/tests/serac-shaders.test.mjs
//
// Two separate metrics are asserted so we never compare a static proxy against a compiled cap:
//   1. Static regex proxy guard (110 / 45 / 60): catches accidental shader bloat anywhere, no tools needed.
//   2. Real glslc -O SPIR-V math-op ceilings (220 / 130 / 145, 0 Ext:Sin): re-baselined regression ceilings
//      from measured RTX 2080 SUPER 1920x1080 Vulkan Forward+ look-dev stills (docs/serac-descent-design.md §7.6).
import './own-saves.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const readText = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

function uniformsOf(src) {
  const names = new Set();
  for (const m of src.matchAll(/^\s*uniform\s+\w+\s+(\w+)/gm)) names.add(m[1]);
  return names;
}

// Fast static regex proxy (NOT a compiled instruction count). Guarded separately from spirvCap.
function estimateFragmentAlu(src) {
  const body = src.slice(src.indexOf('void fragment()'));
  const cleaned = body.replace(/\/\/[^\n]*/g, '').replace(/\d+e[+-]?\d+/gi, '0');
  const ops = cleaned.match(/[+\-*/](?!=)/g)?.length ?? 0;
  const fns = cleaned.match(/\b(mix|smoothstep|clamp|pow|sin|cos|dot|length|normalize|refract|abs|max|min|noise|tri)\s*\(/g)?.length ?? 0;
  return ops + fns * 2;
}

function hasSpirvTools() {
  try {
    execFileSync('glslc', ['--version'], { stdio: 'ignore' });
    execFileSync('spirv-dis', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function measureSpirvMathOps(src, name) {
  const uniforms = [...src.matchAll(/^\s*uniform\s+\w+\s+\w+[^;]*;/gm)]
    .map((m) => m[0].replace(/\s*:\s*source_color/, '').replace(/\s*=\s*[^;]+;/, ';'))
    .join('\n');
  const helpers = src.slice(src.indexOf('float hash('), src.indexOf('void fragment()'));
  const frag = src.slice(src.indexOf('void fragment()'));
  const body = frag.slice(frag.indexOf('{') + 1, frag.lastIndexOf('}'));
  const glsl = `#version 450
layout(location=0) in vec3 wpos;
layout(location=1) in vec3 wnorm;
layout(location=2) in vec2 UV;
layout(location=3) in vec3 NORMAL_IN;
layout(location=4) in vec3 CAMERA_POSITION_WORLD;
layout(location=5) in float TIME;
layout(location=0) out vec4 OUT_COLOR;
layout(location=1) out vec4 OUT_EMIT;
layout(location=2) out vec2 OUT_PBR;
layout(binding=0) uniform Params {
${uniforms}
};
${helpers}
void main() {
  vec3 NORMAL = NORMAL_IN;
  vec3 ALBEDO = vec3(0.0);
  vec3 EMISSION = vec3(0.0);
  float ROUGHNESS = 0.5;
  float SPECULAR = 0.5;
  float ALPHA = 1.0;
${body}
  OUT_COLOR = vec4(ALBEDO, ALPHA);
  OUT_EMIT = vec4(EMISSION, 1.0);
  OUT_PBR = vec2(ROUGHNESS, SPECULAR);
}
`;
  const dir = mkdtempSync(join(tmpdir(), 'serac-spv-'));
  try {
    const fGlsl = join(dir, `${name}.frag`);
    const fSpv = join(dir, `${name}.spv`);
    writeFileSync(fGlsl, glsl);
    execFileSync('glslc', ['-O', fGlsl, '-o', fSpv]);
    const dis = execFileSync('spirv-dis', [fSpv], { encoding: 'utf8' });
    let mathOps = 0;
    let sinOps = 0;
    for (const line of dis.split('\n')) {
      const idx = line.indexOf('= Op');
      if (idx < 0) continue;
      const parts = line.slice(idx + 2).trim().split(/\s+/);
      const op = parts[0];
      if (op === 'OpExtInst') {
        mathOps++;
        if (parts[3] === 'Sin') sinOps++;
      } else if (op === 'OpFAdd' || op === 'OpFSub' || op === 'OpFMul' || op === 'OpFDiv' || op === 'OpDot' || op === 'OpVectorTimesScalar') {
        mathOps++;
      }
    }
    return { mathOps, sinOps };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const SPEC = [
  {
    file: 'glacier_serac.gdshader',
    staticCap: 110,
    spirvCap: 220, // Re-baselined regression ceiling (measured 201 + ~10% headroom)
    uniforms: ['shallow_ice', 'deep_ice', 'frost_tint', 'sun_dir', 'sss_strength', 'strata_scale', 'parallax_depth'],
    varName: 'serac_mat',
  },
  {
    file: 'crevasse_mist.gdshader',
    staticCap: 45,
    spirvCap: 130, // Re-baselined regression ceiling (measured 115 + ~10% headroom)
    uniforms: ['mist_deep', 'mist_lit', 'density', 'scroll_speed', 'cam_fade_m'],
    varName: 'mist_mat',
  },
  {
    file: 'calving_plume.gdshader',
    staticCap: 60,
    spirvCap: 145, // Re-baselined regression ceiling (measured 129 + ~10% headroom)
    uniforms: ['plume_color', 'sun_rim', 'progress', 'lane_seed'],
    varName: 'plume_mat',
  },
];

test('Phase 0 glacier shaders satisfy headers, delimiters, uniforms, and static regex proxy guards', () => {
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
    console.log(`[STATIC-PROXY] ${s.file}: ${est} regex ops vs guard <= ${s.staticCap} (headroom: ${s.staticCap - est})`);
    if (est > s.staticCap) over.push(`${s.file}: ${est} > ${s.staticCap}`);
  }
  assert.deepEqual(over, [], `Static regex proxy guard exceeded: ${over.join(', ')}`);
});

test('Phase 0 glacier shaders stay under re-baselined glslc -O SPIR-V math-op ceilings with zero Sin()', { skip: !hasSpirvTools() && 'needs glslc and spirv-dis' }, () => {
  for (const s of SPEC) {
    const src = readText(`../shaders/${s.file}`);
    const { mathOps, sinOps } = measureSpirvMathOps(src, s.file);
    console.log(`[SPIR-V] ${s.file}: ${mathOps} math ops vs ceiling <= ${s.spirvCap} (headroom: ${s.spirvCap - mathOps}), Sin=${sinOps}`);
    assert.equal(sinOps, 0, `${s.file} should stay trig-free (0 Ext:Sin)`);
    assert.ok(mathOps <= s.spirvCap, `${s.file} SPIR-V math ops ${mathOps} exceeds regression ceiling ${s.spirvCap}`);
  }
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

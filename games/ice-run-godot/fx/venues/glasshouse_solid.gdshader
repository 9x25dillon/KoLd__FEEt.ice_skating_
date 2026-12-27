shader_type spatial;
render_mode cull_disabled;
// Painted iron, marble, floor tiles and planted earth, all from world position: nothing repeats, nothing is loaded.
// Vertex and instance colour multiply in, so one baked bench can be iron, wood and brass together.

uniform int kind = 0;                         // 0 paint, 1 marble, 2 tiles, 3 earth and moss
uniform vec4 base_tint : source_color = vec4(1.0, 1.0, 1.0, 1.0);
uniform vec4 second_tint : source_color = vec4(0.30, 0.36, 0.42, 1.0);
uniform vec4 third_tint : source_color = vec4(0.56, 0.27, 0.18, 1.0);
uniform vec4 lamp_tint : source_color = vec4(1.0, 0.68, 0.36, 1.0);
uniform vec4 moon_tint : source_color = vec4(0.36, 0.54, 0.82, 1.0);
uniform float lamp_strength = 2.4;
uniform float rough = 0.4;

varying vec3 world;
varying vec3 world_n;
varying vec3 dye;

float hash21(vec2 p) {
	p = fract(p * vec2(123.34, 345.45));
	p += dot(p, p + 34.345);
	return fract(p.x * p.y);
}

float hash31(vec3 p) {
	p = fract(p * 0.1031);
	p += dot(p, p.zyx + 31.32);
	return fract((p.x + p.y) * p.z);
}

float grain3(vec3 p) {
	vec3 i = floor(p);
	vec3 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	float a0 = mix(hash31(i), hash31(i + vec3(1.0, 0.0, 0.0)), f.x);
	float a1 = mix(hash31(i + vec3(0.0, 1.0, 0.0)), hash31(i + vec3(1.0, 1.0, 0.0)), f.x);
	float b0 = mix(hash31(i + vec3(0.0, 0.0, 1.0)), hash31(i + vec3(1.0, 0.0, 1.0)), f.x);
	float b1 = mix(hash31(i + vec3(0.0, 1.0, 1.0)), hash31(i + vec3(1.0, 1.0, 1.0)), f.x);
	return mix(mix(a0, a1, f.y), mix(b0, b1, f.y), f.z);
}

// Metres outside the ice, so the borders of the floor follow the rink's own corners.
float outside(vec2 p) {
	vec2 q = abs(p) - vec2(19.0);
	return length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - 9.0;
}

// The lantern strings are lines down the arcades and across the ends; this is the light of a line.
float lamp_line(vec2 to_line, vec2 n, float fall) {
	float far2 = dot(to_line, to_line);
	float lit = 0.28 + 0.72 * max(dot(n, to_line) / sqrt(far2 + 0.05), 0.0);
	return lit / (1.0 + far2 * fall);
}

vec3 tile_floor(vec2 p, vec3 cream, vec3 slate, vec3 clay) {
	// Octagons and dots laid on the diagonal, as in any good winter garden.
	vec2 q = vec2(p.x + p.y, p.x - p.y) * 1.45;
	vec2 id = floor(q);
	vec2 c = 0.5 - abs(fract(q) - 0.5);
	float wide = max(fwidth(q.x), fwidth(q.y));
	float near = 1.0 - smoothstep(0.22, 0.75, wide);
	float shade = 0.86 + 0.24 * hash21(id + 3.1);
	float odd = mod(id.x + id.y, 2.0);
	vec3 field = mix(cream, slate, odd) * shade;
	float pip = 1.0 - smoothstep(0.20, 0.20 + wide, c.x + c.y);
	field = mix(field, clay, pip);
	float joint = 1.0 - smoothstep(0.012, 0.012 + wide, min(c.x, c.y));
	field *= 1.0 - 0.45 * joint * (1.0 - pip);
	vec3 mean = mix(cream, slate, 0.5) * 0.94;
	vec3 col = mix(mean, field, near);

	// Two borders with a running row of diamonds in each.
	float off = outside(p);
	float inner = off - 0.95;
	float outer = off - 3.80;
	float lane = abs(inner) < abs(outer) ? inner : outer;
	float soft = max(fwidth(off), 0.004);
	float strip = 1.0 - smoothstep(0.24, 0.24 + soft, abs(lane));
	float line = 1.0 - smoothstep(0.030, 0.030 + soft, abs(abs(lane) - 0.28));
	vec2 m = abs(p) - vec2(19.0);
	float run = m.x > 0.0 && m.y > 0.0 ? atan(m.y, m.x) * 9.95 : (m.x > m.y ? p.y : p.x);
	float diamond = abs(fract(run * 2.2) - 0.5) * 0.45 + abs(lane);
	float gem = (1.0 - smoothstep(0.13, 0.13 + soft * 1.5, diamond)) * near;
	col = mix(col, slate * 0.55, strip);
	col = mix(col, cream * 1.05, gem * strip);
	col = mix(col, clay * 0.9, line);
	return col;
}

void vertex() {
	world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	world_n = normalize(mat3(MODEL_MATRIX) * NORMAL);
	dye = pow(max(COLOR.rgb, vec3(0.0)), vec3(2.2));
}

void fragment() {
	vec3 n = normalize(FRONT_FACING ? world_n : -world_n);
	vec3 base = base_tint.rgb * dye;
	vec3 col = base;
	float r = rough;
	if (kind == 0) {
		float wear = grain3(world * 2.6);
		col *= 0.88 + 0.18 * wear;
		// Damp gathers low down in the ironwork and dulls it.
		col *= mix(vec3(0.74, 0.84, 0.78), vec3(1.0), smoothstep(0.1, 2.4, world.y + wear));
		r = clamp(rough + 0.22 * (wear - 0.4), 0.05, 1.0);
	} else if (kind == 1) {
		float warp = grain3(world * 1.7);
		float wave = abs(sin((world.x * 1.1 + world.y * 1.9 + world.z * 0.8) * 2.0 + warp * 6.5));
		float vein = 1.0 - smoothstep(0.0, 0.20, wave);
		col = mix(base, base * second_tint.rgb * 1.5, vein * 0.55 + 0.20 * grain3(world * 0.9 + 9.0));
		r = clamp(rough + 0.20 * warp, 0.05, 1.0);
	} else if (kind == 2) {
		col = tile_floor(world.xz, base, second_tint.rgb, third_tint.rgb);
		float damp = grain3(vec3(world.xz * 0.55, 2.0).xzy);
		col *= mix(1.0, 0.72, smoothstep(0.45, 0.75, damp));
		r = mix(0.52, 0.20, smoothstep(0.42, 0.72, damp));
	} else {
		float patchy = grain3(world * 0.75) * 0.7 + grain3(world * 3.3) * 0.3;
		col = mix(base, second_tint.rgb, smoothstep(0.38, 0.62, patchy));
		col *= 0.75 + 0.5 * grain3(world * 9.0);
		r = 0.95;
	}

	float side = world.x < 0.0 ? -35.2 : 35.2;
	float end = world.z < 0.0 ? -33.0 : 33.0;
	float arcade = lamp_line(vec2(side - world.x, 7.4 - world.y), n.xy, 0.10);
	arcade *= 0.80 - 0.20 * cos(world.z * 0.96664);
	float ends = lamp_line(vec2(end - world.z, 4.6 - world.y), n.zy, 0.09);
	ends *= 1.0 - smoothstep(24.0, 34.0, abs(world.x));
	vec3 lamp = lamp_tint.rgb * (arcade + 0.75 * ends) * lamp_strength;
	// High iron has only the moon to be seen by.
	vec3 moon = moon_tint.rgb * (0.05 + 0.20 * smoothstep(5.0, 18.0, world.y)) * (0.65 + 0.35 * n.y);

	ALBEDO = col;
	ROUGHNESS = r;
	SPECULAR = 0.5;
	METALLIC = 0.0;
	EMISSION = col * (lamp + moon);
}

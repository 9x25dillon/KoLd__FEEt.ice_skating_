shader_type spatial;

// The roof underfoot: concrete pavers under swept snow, wet where it has melted, and the warm pool the
// bulbs throw along the rink, which would take thirty real lights. All of it from where a point is.

uniform vec3 stone : source_color = vec3(0.42, 0.40, 0.45);
uniform vec3 snow : source_color = vec3(0.84, 0.88, 0.98);
uniform vec3 lamp : source_color = vec3(1.0, 0.72, 0.42);
uniform float lamp_level = 0.55;

varying vec3 spot;

float hash12(vec2 p) {
	vec3 q = fract(vec3(p.x, p.y, p.x) * 0.1031);
	q += vec3(dot(q, q.yzx + vec3(33.33)));
	return fract((q.x + q.y) * q.z);
}

float smooth_noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = p - i;
	vec2 s = f * f * (vec2(3.0) - 2.0 * f);
	float below = mix(hash12(i), hash12(i + vec2(1.0, 0.0)), s.x);
	float above = mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), s.x);
	return mix(below, above, s.y);
}

float billow(vec2 p) {
	return smooth_noise(p) * 0.55 + smooth_noise(p * 2.1 + vec2(7.3, 1.9)) * 0.29 + smooth_noise(p * 4.3 + vec2(2.7, 8.1)) * 0.16;
}

// Metres outside the rink's rounded outline: 56 across with corners of 9.
float off_ice(vec2 p) {
	vec2 q = abs(p) - vec2(19.0);
	return length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - 9.0;
}

void vertex() {
	spot = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	vec2 p = spot.xz;
	float out_by = off_ice(p);

	// Pavers in a running bond. The joints go before they are thin enough to shimmer.
	vec2 size = vec2(1.2, 0.6);
	vec2 g = p / size;
	g.x += 0.5 * mod(floor(g.y), 2.0);
	vec2 id = floor(g);
	vec2 m = (vec2(0.5) - abs(g - id - vec2(0.5))) * size;
	float soft = max(fwidth(p.x), fwidth(p.y));
	float crisp = 1.0 - smoothstep(0.03, 0.22, soft);
	float joint = (1.0 - smoothstep(0.006, 0.020 + soft, min(m.x, m.y))) * crisp;
	float tone = 1.0 + (hash12(id) - 0.5) * 0.34 * max(crisp, 0.35);

	float broad = billow(p * 0.17);
	float close = billow(p * 1.25 + vec2(31.0));

	// The walk round the rink is kept clear; past it the snow lies as it fell, trodden thin in places.
	float walk = smoothstep(0.7, 1.9, out_by) * (1.0 - smoothstep(4.6, 7.4, out_by));
	float cover = smoothstep(0.50, 0.63, broad * 0.6 + close * 0.4 + 0.17 - walk * 0.30);
	float wet = smoothstep(0.42, 0.60, billow(p * 0.38 + vec2(40.0, 11.0))) * (1.0 - cover);

	vec3 paving = stone * tone * (0.84 + 0.32 * close) * (1.0 - 0.55 * joint);
	paving *= mix(1.0, 0.52, wet);
	vec3 skin = mix(paving, snow * (0.86 + 0.18 * close), cover);

	// Bulbs hang 2.4 m out, so the pool is brightest there and dies away on both sides.
	float ring = (out_by - 2.4) / 3.1;
	float pool = exp(-ring * ring) * (0.86 + 0.14 * sin(atan(p.x, p.y) * 25.0));

	ALBEDO = skin;
	ROUGHNESS = mix(mix(0.88, 0.20, wet), 0.94, cover);
	SPECULAR = mix(0.5, 0.2, cover);
	EMISSION = skin * lamp * lamp_level * pool;
}

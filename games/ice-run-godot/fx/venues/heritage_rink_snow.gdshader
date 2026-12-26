shader_type spatial;
render_mode cull_back, diffuse_burley, specular_schlick_ggx;

// The snow about the rink, from the bank swept off the ice to the hills. It knows where the rink is, so
// the marks tell the afternoon's story: trodden along the rope, a road out through the gate, runner
// tracks where sleds were pulled round, nothing at all further off but wind.

uniform vec3 fresh : source_color = vec3(0.95, 0.96, 1.0);
uniform vec3 hollow : source_color = vec3(0.70, 0.78, 0.93);
uniform vec3 trodden : source_color = vec3(0.79, 0.77, 0.78);
uniform vec3 forest : source_color = vec3(0.33, 0.36, 0.44);
uniform vec3 glint : source_color = vec3(1.0, 0.90, 0.72);
uniform float glitter : hint_range(0.0, 1.0) = 1.0;

varying vec3 world;
varying vec3 facing;

float hash21(vec2 p) {
	vec3 q = fract(vec3(p.x, p.y, p.x) * 0.1031);
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y) * q.z);
}

float mottle(vec2 p) {
	vec2 cell = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	float lo = mix(hash21(cell), hash21(cell + vec2(1.0, 0.0)), f.x);
	float hi = mix(hash21(cell + vec2(0.0, 1.0)), hash21(cell + vec2(1.0, 1.0)), f.x);
	return mix(lo, hi, f.y);
}

// Metres outside the ice, the same rounded square the solver skates in.
float beyond(vec2 p) {
	vec2 q = max(abs(p) - vec2(19.0), vec2(0.0));
	return length(q) - 9.0;
}

float walked(vec2 p, float d) {
	float round_rink = smoothstep(0.7, 1.5, d) * (1.0 - smoothstep(3.6, 6.2, d + mottle(p * 0.4) * 2.0));
	float road = (1.0 - smoothstep(1.5, 2.9, abs(p.x + sin(p.y * 0.07) * 1.6 - 1.2))) * smoothstep(29.0, 32.0, p.y);
	return max(round_rink, road);
}

// A boot print or none in each cell: 1 at the bottom of the print.
float print_at(vec2 p) {
	vec2 cell = floor(p / 0.44);
	float chance = hash21(cell + 3.0);
	vec2 off = p / 0.44 - cell - vec2(0.35 + 0.3 * hash21(cell + 11.0), 0.35 + 0.3 * hash21(cell + 23.0));
	float turn = hash21(cell + 37.0) * 6.283;
	vec2 r = vec2(off.x * cos(turn) + off.y * sin(turn), off.y * cos(turn) - off.x * sin(turn));
	float deep = 1.0 - smoothstep(0.55, 1.0, length(r / vec2(0.13, 0.32)));
	return deep * step(chance, 0.72);
}

float lay(vec2 p, float d, float tread, float close) {
	float h = mottle(p * 0.55) * 0.10 + mottle(p * vec2(2.3, 1.7) + 7.0) * 0.022;
	// Wind has combed what nobody walked on.
	h += mottle(vec2(dot(p, vec2(0.80, 0.60)) * 1.1, dot(p, vec2(-0.60, 0.80)) * 5.0)) * 0.020 * (1.0 - tread);
	if (close > 0.01) {
		h -= print_at(p) * 0.040 * tread * close;
		h -= print_at(p * 0.93 + 17.0) * 0.032 * tread * close;
		h += mottle(p * 13.0) * 0.012 * tread * close;
		float runner = d - 5.3 - sin(atan(p.y, p.x) * 6.0) * 0.55;
		h -= (1.0 - smoothstep(0.02, 0.055, abs(abs(runner) - 0.21))) * 0.030 * close;
	}
	return h;
}

void vertex() {
	world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	facing = MODEL_NORMAL_MATRIX * NORMAL;
}

void fragment() {
	vec2 p = world.xz;
	float away = length(VERTEX);
	float d = beyond(p);
	// The same snow lies on roofs, where nobody has walked.
	float ground = 1.0 - smoothstep(0.7, 1.1, world.y - smoothstep(8.0, 30.0, d) * 2.0);
	float close = (1.0 - smoothstep(16.0, 34.0, away)) * ground;
	float tread = walked(p, d) * ground;

	float e = 0.03 + away * 0.0022;
	float here = lay(p, d, tread, close);
	float east = lay(p + vec2(e, 0.0), beyond(p + vec2(e, 0.0)), tread, close);
	float south = lay(p + vec2(0.0, e), beyond(p + vec2(0.0, e)), tread, close);
	vec3 n = normalize(facing);
	vec3 bent = normalize(n + vec3(here - east, 0.0, here - south) / e * 0.85);

	vec3 col = mix(hollow, fresh, smoothstep(0.015, 0.105, here));
	col = mix(col, fresh, 0.45);
	vec3 dirty = trodden * (0.90 + 0.18 * mottle(p * 2.1));
	col = mix(col, dirty, tread * 0.62);

	// Woods on the far hills, with the snow showing between them.
	float woods = smoothstep(82.0, 125.0, d) * smoothstep(0.34, 0.56, mottle(p * 0.032) * 0.7 + mottle(p * 0.13 + 4.0) * 0.3);
	col = mix(col, forest, woods * 0.8);

	// Sparkle: single grains that catch the sun, slow to come and go as the view moves past them.
	vec3 look = normalize(CAMERA_POSITION_WORLD - world);
	vec2 grain = floor(p * 46.0);
	float chance = hash21(grain);
	float wink = 0.5 + 0.5 * sin(dot(look, vec3(7.0, 9.0, 8.0)) + chance * 91.0);
	float spark = step(0.985, chance) * smoothstep(0.80, 1.0, wink) * (1.0 - smoothstep(6.0, 20.0, away)) * (1.0 - tread);

	ALBEDO = col;
	ROUGHNESS = mix(0.88, 0.72, tread);
	SPECULAR = 0.28;
	EMISSION = glint * spark * glitter * 0.45;
	NORMAL = normalize((VIEW_MATRIX * vec4(bent, 0.0)).xyz);
}

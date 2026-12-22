shader_type spatial;
// The Serac Descent — Phase 0 look-dev shader (docs/serac-descent-design.md §7.3).
// Telegraphed Act V calving avalanche veil driven by progress (0 hidden -> 1 settled).
// ALPHA strictly <= 0.72. Static ALU budget: <= 60 ops.
render_mode unshaded, cull_disabled, depth_draw_never;

uniform vec3 plume_color : source_color = vec3(.84, .93, .98);
uniform vec3 sun_rim : source_color = vec3(.62, .85, 1.0);
uniform float progress = 0.0;
uniform float lane_seed = 1.0;

varying vec3 wpos;
varying vec3 wnorm;

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	wnorm = normalize((MODEL_MATRIX * vec4(NORMAL, 0.0)).xyz);
}

float hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
		mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

void fragment() {
	float p = clamp(progress, 0.0, 1.0);
	float env = smoothstep(0.0, 0.16, p) * (1.0 - smoothstep(0.72, 1.0, p));

	// Descending wispy powder streaks shifted deterministically by lane_seed.
	vec2 flow = vec2(UV.x * 5.0 + lane_seed * 1.73, UV.y * 2.4 - p * 3.8);
	float wisp = noise(flow) * 0.65 + noise(flow * 2.3 + 4.2) * 0.35;

	// Curtain front descends from top (UV.y = 0) toward ground (UV.y = 1) as progress grows.
	float head = p * 1.45;
	float front = 1.0 - smoothstep(head - 0.18, head + 0.08, UV.y);
	float side = 1.0 - smoothstep(0.32, 0.50, abs(UV.x - 0.5));
	float rim = 1.0 - clamp(abs(dot(wnorm, normalize(CAMERA_POSITION_WORLD - wpos))), 0.0, 1.0);

	ALBEDO = mix(plume_color, sun_rim, rim * rim * 0.65);
	ALPHA = min(wisp * front * side * smoothstep(0.0, 0.12, UV.y) * env * 1.35, 0.72);
}

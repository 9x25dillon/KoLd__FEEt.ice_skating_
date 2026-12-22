shader_type spatial;
// The Serac Descent — Phase 0 look-dev shader (docs/serac-descent-design.md §7.2).
// Abyssal indigo crevasse mist pooling beneath Act III ice bridges and Act V fjord horizon.
// Overdraw ceiling: max 3 overlapping layers; ALPHA strictly <= 0.65.
// Static ALU budget: <= 45 ops.
render_mode unshaded, cull_disabled, depth_draw_never;

uniform vec3 mist_deep : source_color = vec3(.04, .13, .27);
uniform vec3 mist_lit : source_color = vec3(.22, .77, 1.0);
uniform float density = 0.55;
uniform float scroll_speed = 0.06;
uniform float cam_fade_m = 4.5;

varying vec3 wpos;

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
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
	float t = TIME * scroll_speed;
	float fbm = noise(wpos.xz * 0.055 + vec2(t, -t * 0.65)) * 0.65 + noise(wpos.xz * 0.12 - vec2(t, t * 0.45)) * 0.35;

	// Soft rectangular edge falloff + smooth camera proximity fade.
	vec2 e = abs(UV * 2.0 - 1.0);
	float edge = (1.0 - smoothstep(0.55, 1.0, max(e.x, e.y)));
	float cam_fade = smoothstep(0.0, max(cam_fade_m, 0.5), length(CAMERA_POSITION_WORLD - wpos));

	ALBEDO = mix(mist_deep, mist_lit, smoothstep(0.32, 0.85, fbm) * 0.55);
	ALPHA = min(fbm * edge * cam_fade * density, 0.65);
}

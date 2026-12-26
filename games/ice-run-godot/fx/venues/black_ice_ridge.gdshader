shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, ambient_light_disabled, fog_disabled;
// The mountains round the lake at midnight: rock too dark to see, snow in the gullies that takes a little of
// the northern lights, and the foot lost in cold haze. UV.x goes once round the lake, UV.y foot to ridge.
#include "res://fx/venues/black_ice_aurora.gdshaderinc"

varying vec3 world;

void vertex() {
	world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	// Whole numbers of tiles round the lake, so the ring has no seam.
	vec2 broad = vec2(UV.x * 11.0, world.y * 0.013);
	vec2 close = vec2(UV.x * 37.0, world.y * 0.041);
	float gully = texture(folds, broad).r * 0.62 + texture(folds, close).r * 0.38;
	float lean = texture(folds, broad + vec2(0.012, 0.004)).r - texture(folds, broad).r;
	float snow = smoothstep(0.43, 0.60, gully + (UV.y - 0.5) * 0.22);
	float lit = clamp(0.45 + lean * 7.0, 0.0, 1.0);
	vec3 rock = vec3(0.005, 0.011, 0.024);
	vec3 drifted = mix(vec3(0.014, 0.034, 0.066), vec3(0.050, 0.150, 0.170), lit);
	vec3 seen = mix(rock, drifted, snow) + low_light * 0.012 * UV.y * (1.0 + surge);
	ALBEDO = mix(horizon * 0.62, seen, smoothstep(0.02, 0.62, UV.y));
}

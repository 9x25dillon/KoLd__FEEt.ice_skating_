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
	// The x frequencies are integral so the snowfield joins up around the lake.
	// Lean the smaller channels downhill, then split them into wind-scoured ribs.
	vec2 slope = vec2(UV.x * 13.0, world.y * .010);
	float bank = texture(folds, slope).r;
	vec2 chute = vec2(UV.x * 61.0, world.y * .016);
	chute.x += world.y * .019 + .14 * bank;
	float gully = texture(folds, chute).r;
	float ribs = texture(folds, chute * vec2(3.0, 2.3) + vec2(gully * .22, .43)).r;
	float scree = texture(folds, vec2(UV.x * 321.0, world.y * .42)).r;
	float drift = .38 * bank + .31 * gully + .19 * ribs + .12 * scree;
	float snow = smoothstep(.51, .59, drift + (UV.y - .64) * .26);
	// A blue windward face and fine threads of snow along the crest.
	float lean = texture(folds, chute + vec2(.021, .0)).r - gully;
	float moon = smoothstep(-.17, .20, lean + (ribs - .5) * .58);
	float crest = smoothstep(.91, 1.0, UV.y + (scree - .5) * .075);
	vec3 rock = mix(vec3(.004, .009, .022), vec3(.014, .034, .068), moon * bank);
	vec3 drifted = mix(vec3(.019, .048, .092), vec3(.092, .205, .285), moon);
	vec3 seen = mix(rock, drifted, snow) + crest * vec3(.012, .029, .046);
	seen += low_light * (.004 + snow * .018) * UV.y * (1.0 + surge);
	ALBEDO = mix(horizon * .88, seen, smoothstep(.04, .75, UV.y));
}

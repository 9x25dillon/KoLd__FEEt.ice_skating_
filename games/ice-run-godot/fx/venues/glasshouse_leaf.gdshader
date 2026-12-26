shader_type spatial;
render_mode cull_disabled, diffuse_lambert_wrap;
// Every leaf in the house. UV.y runs from the root of a frond to its tip, so the draught takes the ends and leaves
// the root still; UV.x runs out along each leaflet, or across a broad blade with the midrib at a half.

uniform float sway = 0.10;                    // metres a tip moves
uniform float gloss = 0.5;
uniform float blade = 0.0;                    // 1 for broad leaves, which show a midrib and side veins
uniform vec4 lamp_tint : source_color = vec4(1.0, 0.70, 0.36, 1.0);
uniform vec4 moon_tint : source_color = vec4(0.30, 0.50, 0.78, 1.0);
uniform float lamp_strength = 3.0;

varying vec3 world;
varying vec3 leaf;

void vertex() {
	vec3 stem = MODEL_MATRIX[3].xyz;
	float phase = stem.x * 0.37 + stem.z * 0.53 + stem.y * 0.91 + dot(MODEL_MATRIX[2].xyz, vec3(1.3, 0.7, 2.1));
	float bend = UV.y * UV.y * sway;
	VERTEX.y += (sin(TIME * 0.83 + phase) + 0.35 * sin(TIME * 1.9 + phase * 2.3)) * bend;
	VERTEX.x += sin(TIME * 0.61 + phase * 1.7) * bend * 0.8;
	// Planting folds away in front of the lens: when the camera backs into a bed the skater must still be seen.
	VERTEX *= smoothstep(1.0, 3.0, distance(stem, INV_VIEW_MATRIX[3].xyz));
	world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	leaf = pow(max(COLOR.rgb, vec3(0.0)), vec3(2.2));
}

// The lanterns hang in two long lines down the arcades and two short ones across the ends, so their light is the
// light of a line: a few instructions instead of dozens of lamps.
float lamp_line(vec2 to_line, vec2 n, float fall) {
	float far2 = dot(to_line, to_line);
	float lit = 0.40 + 0.60 * abs(dot(n, to_line)) / sqrt(far2 + 0.05);
	return lit / (1.0 + far2 * fall);
}

void fragment() {
	vec3 n = normalize((INV_VIEW_MATRIX * vec4(NORMAL, 0.0)).xyz);
	float along = smoothstep(0.0, 0.45, UV.y);
	vec3 col = leaf * mix(0.52, 1.0, along);
	// Leaflets pale towards the tip; blades carry a light midrib and fine ribs off it.
	col *= mix(0.88 + 0.30 * UV.x, 1.0, blade);
	float across = abs(UV.x - 0.5);
	float ribs = 0.5 + 0.5 * sin((UV.y * 46.0 + across * 16.0));
	float fine = 1.0 - smoothstep(0.10, 0.45, fwidth(UV.y * 7.3));
	col *= mix(1.0, 0.90 + 0.16 * ribs * fine, blade);
	col = mix(col, col * 1.5 + vec3(0.01, 0.02, 0.0), blade * (1.0 - smoothstep(0.02, 0.06, across)));

	float side = world.x < 0.0 ? -35.2 : 35.2;
	float end = world.z < 0.0 ? -33.0 : 33.0;
	float arcade = lamp_line(vec2(side - world.x, 7.4 - world.y), n.xy, 0.10);
	arcade *= 0.82 - 0.18 * cos(world.z * 0.96664);
	float ends = lamp_line(vec2(end - world.z, 4.6 - world.y), n.zy, 0.09);
	ends *= 1.0 - smoothstep(24.0, 34.0, abs(world.x));
	vec3 lamp = lamp_tint.rgb * (arcade + ends * 0.75) * lamp_strength;
	// Cold light comes in through the walls behind, so the outer leaves are rimmed with it.
	float outer = smoothstep(34.0, 45.0, max(abs(world.x), abs(world.z) * 0.88));
	float edge = pow(1.0 - clamp(abs(dot(normalize(NORMAL), normalize(VIEW))), 0.0, 1.0), 2.0);
	vec3 moon = moon_tint.rgb * (0.10 + 0.55 * outer * edge + 0.16 * max(n.y, 0.0));

	ALBEDO = col;
	ROUGHNESS = 1.0 - 0.65 * gloss;
	SPECULAR = 0.30 + 0.25 * gloss;
	BACKLIGHT = col * 0.45;
	EMISSION = col * (lamp * along * 0.8 + lamp * 0.2 + moon);
}

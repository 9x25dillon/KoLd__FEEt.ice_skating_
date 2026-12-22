shader_type spatial;
// The Serac Descent — Phase 0 look-dev shader (docs/serac-descent-design.md §7.1).
// Vertical fluted frozen-waterfall ice curtains & seracs: powdery frosted crests over
// deep glowing aqua-turquoise recesses, tiered melt ledges, and backlit cyan SSS.
// Trig-free hash (0 sin(), 0 texture lookups, single opaque pass, distance LOD at 90 m).
uniform vec3 shallow_ice : source_color = vec3(.28, .85, .95);
uniform vec3 deep_ice : source_color = vec3(.04, .22, .38);
uniform vec3 frost_tint : source_color = vec3(.88, .94, .98);
uniform vec3 sun_dir = vec3(0.45, 0.35, -0.82);
uniform float sss_strength = 0.85;
uniform float strata_scale = 0.9;
uniform float parallax_depth = 0.18;

varying vec3 wpos;
varying vec3 wnorm;

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	wnorm = normalize((MODEL_MATRIX * vec4(NORMAL, 0.0)).xyz);
}

// Fast trig-free 2D hash (Dave Hoskins): zero sin(), avoids GPU SFU bottleneck.
float hash(vec2 p) {
	vec3 p3 = fract(vec3(p.xyx) * 0.1031);
	p3 += dot(p3, p3.yzx + 33.33);
	return fract((p3.x + p3.y) * p3.z);
}

float noise(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
		mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

void fragment() {
	vec3 cam_vec = CAMERA_POSITION_WORLD - wpos;
	float dist = length(cam_vec);
	vec3 to_eye = cam_vec / max(dist, 1e-4);

	// Horizontal wrap coordinate around vertical cliffs + slight view-ray refraction shift.
	float horiz = (abs(wnorm.x) > abs(wnorm.z) ? wpos.z : wpos.x) + refract(-to_eye, wnorm, 0.763).x * parallax_depth;

	// Vertically stretched organ-pipe icicle flutes (frozen waterfall signature).
	float flute_a = noise(vec2(horiz * 1.15, wpos.y * 0.09));
	float flute = flute_a;
	if (dist < 90.0) {
		flute = flute_a * 0.62 + noise(vec2(horiz * 3.4 + 2.7, wpos.y * 0.22)) * 0.38;
	}
	float ridge = smoothstep(0.28, 0.82, flute);

	// Subtle horizontal melt-ledge shelves (controlled by strata_scale) & vertical depth darkening.
	float ledge = smoothstep(0.66, 0.90, noise(vec2(horiz * 0.35, wpos.y * strata_scale * 0.36)));
	float height_glow = smoothstep(-6.0, 22.0, wpos.y + flute_a * 5.0);

	// Deep glowing aqua tucked inside flutes; soft powdery frost on convex crests & ledges.
	vec3 ice_col = mix(deep_ice, shallow_ice, 0.28 + 0.56 * height_glow + 0.24 * (1.0 - ridge));
	ice_col = mix(ice_col, frost_tint, clamp(ridge * 0.48 + ledge * 0.42, 0.0, 0.85));

	// Wrapped backlit subsurface glow inside translucent aqua troughs + top snow-rime cap.
	float back = max(dot(-to_eye, normalize(sun_dir)) * 0.55 + 0.45, 0.0);
	float ndv = 1.0 - max(dot(wnorm, to_eye), 0.0);
	float rime = smoothstep(0.46, 0.74, wnorm.y + flute_a * 0.26 - 0.13);
	float open_ice = 1.0 - rime;

	ALBEDO = mix(ice_col, frost_tint, rime);
	EMISSION = shallow_ice * ((back * back * sss_strength * (0.42 + 0.58 * (1.0 - ridge)) * 0.58 + ndv * ndv * 0.20) * open_ice);
	ROUGHNESS = 0.16 + ridge * 0.38 + ledge * 0.22 + 0.36 * rime;
	SPECULAR = 0.58 - 0.26 * rime;
}

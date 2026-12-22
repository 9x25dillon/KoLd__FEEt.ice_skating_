shader_type spatial;
// The Serac Descent — Phase 0 look-dev shader (docs/serac-descent-design.md §7.1).
// Compressed glacial blue-ice seracs, bridges, and calving walls.
// Pure procedural triplanar (0 texture lookups, single opaque pass, distance LOD at 90 m).
// Static ALU budget: <= 110 ops.
uniform vec3 shallow_ice : source_color = vec3(.35, .89, 1.0);
uniform vec3 deep_ice : source_color = vec3(.055, .24, .45);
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

float hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
		mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

float tri(vec3 p, vec3 w) {
	return noise(p.yz) * w.x + noise(p.xz) * w.y + noise(p.xy) * w.z;
}

void fragment() {
	vec3 w = abs(wnorm);
	w /= w.x + w.y + w.z + 1e-4;

	vec3 cam_vec = CAMERA_POSITION_WORLD - wpos;
	float dist = length(cam_vec);
	vec3 to_eye = cam_vec / max(dist, 1e-4);

	// Annual compression strata bands along world Y with organic warp.
	float n_macro = tri(wpos * 0.28, w);
	float strata = 0.5 + 0.5 * sin(wpos.y * strata_scale * 6.283 + n_macro * 3.8);

	// Refracted internal fracture parallax (2nd layer culled past 90 m LOD).
	vec3 refr = refract(-to_eye, wnorm, 0.763) * parallax_depth;
	float fractures = 1.0 - smoothstep(0.02, 0.14, abs(tri((wpos + refr) * 0.65, w) - 0.5));
	if (dist < 90.0) {
		fractures = min(1.0, fractures + (1.0 - smoothstep(0.015, 0.12, abs(tri((wpos + refr * 2.1) * 1.45 + 3.1, w) - 0.5))) * 0.55);
	}

	// Wrapped view-dependent backlit subsurface scattering (back^2 ≈ pow 2.5).
	float back = max(dot(-to_eye, normalize(sun_dir)) * 0.6 + 0.4, 0.0);
	float ndv = 1.0 - max(dot(wnorm, to_eye), 0.0);
	float rime = smoothstep(0.54, 0.78, wnorm.y + n_macro * 0.22 - 0.11);
	float open_ice = 1.0 - rime;

	ALBEDO = mix(mix(deep_ice, shallow_ice, strata * 0.42 + fractures * 0.36), frost_tint, rime);
	EMISSION = (shallow_ice * (back * back * sss_strength * (0.45 + 0.55 * strata) * 0.65 + ndv * ndv * 0.20) + frost_tint * fractures * 0.08) * open_ice;
	ROUGHNESS = 0.14 + fractures * 0.18 + 0.66 * rime;
	SPECULAR = 0.62 - 0.32 * rime;
}

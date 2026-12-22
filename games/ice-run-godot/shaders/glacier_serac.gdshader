shader_type spatial;
// The Serac Descent — Phase 0 look-dev shader (docs/serac-descent-design.md §7.1).
// Compressed glacial blue-ice seracs, bridges, and calving walls.
// Trig-free hash + rotated dominant-axis planar noise (0 textures, 0 sin(), single opaque pass, LOD at 90 m).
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

	// Dominant-axis planar coords, rotated to break any axis-aligned lattice artifacts.
	vec3 an = abs(wnorm);
	vec2 uv = an.x > an.z ? wpos.zy : (an.y > an.z ? wpos.xz : wpos.xy);
	vec2 ruv = vec2(uv.x * 0.82 - uv.y * 0.57, uv.x * 0.57 + uv.y * 0.82);

	// Broad organic glacial depth gradient + subtle irregular compression waves (controlled by strata_scale).
	float macro = noise(ruv * 0.16);
	float depth_grad = smoothstep(-10.0, 26.0, wpos.y + macro * 6.0);
	float strata = 0.85 + 0.15 * sin(wpos.y * strata_scale * 0.65 + macro * 3.2);

	// Soft frosted internal glacial fracture planes (2nd layer culled past 90 m LOD).
	vec2 shear = ruv * 0.38 + refract(-to_eye, wnorm, 0.763).xy * parallax_depth;
	float veins = smoothstep(0.38, 0.50, 0.5 - abs(noise(shear) - 0.5));
	if (dist < 90.0) {
		veins = max(veins, smoothstep(0.42, 0.50, 0.5 - abs(noise(shear * 2.1 + 4.3) - 0.5)) * 0.34);
	}

	// Pelagic navy-sapphire base rising to luminous cyan ice, softly veined with internal frost.
	vec3 ice_col = mix(mix(deep_ice * 0.80, shallow_ice * 0.90, depth_grad * 0.68 + macro * 0.25) * strata, frost_tint, veins * 0.34);

	// Wrapped backlit subsurface scattering + cool Fresnel rim + crisp top snow-rime dusting.
	float back = max(dot(-to_eye, normalize(sun_dir)) * 0.55 + 0.45, 0.0);
	float ndv = 1.0 - max(dot(wnorm, to_eye), 0.0);
	float rime = smoothstep(0.48, 0.76, wnorm.y + macro * 0.26 - 0.13);
	float open_ice = 1.0 - rime;

	ALBEDO = mix(ice_col, frost_tint, rime);
	EMISSION = (shallow_ice * (back * back * sss_strength * (0.35 + 0.65 * depth_grad) * 0.72 + ndv * ndv * 0.24) + frost_tint * veins * 0.07) * open_ice;
	ROUGHNESS = 0.12 + veins * 0.22 + 0.66 * rime;
	SPECULAR = 0.65 - 0.34 * rime;
}

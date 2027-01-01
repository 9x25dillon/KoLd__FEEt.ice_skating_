shader_type spatial;
// Glacial ice for the Glacier Fjord (scripts/venue_fjord.gd): deep sapphire crevasse walls,
// striated pressure bands, weathered frost fractures, and powdery snow rime on ledges.
// Trig-free hash, zero texture lookups, single opaque pass. Presentation only.
uniform vec3 deep_ice : source_color = vec3(.05, .20, .38);
uniform vec3 mid_ice : source_color = vec3(.14, .46, .68);
uniform vec3 bright_ice : source_color = vec3(.42, .76, .88);
uniform vec3 snow_tint : source_color = vec3(.90, .95, .99);
uniform vec3 sun_dir = vec3(0.42, 0.36, -0.83);
uniform float sss_strength = 0.55;
uniform float strata_scale = 0.42;
uniform float snow_bias = 0.0;

varying vec3 wpos;
varying vec3 wnorm;

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	wnorm = normalize((MODEL_MATRIX * vec4(NORMAL, 0.0)).xyz);
}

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

float tri(vec3 p, vec3 w) {
	return noise(p.yz) * w.x + noise(p.xz) * w.y + noise(p.xy) * w.z;
}

void fragment() {
	vec3 cam_vec = CAMERA_POSITION_WORLD - wpos;
	float dist = length(cam_vec);
	vec3 to_eye = cam_vec / max(dist, 1e-4);

	vec3 w = pow(abs(wnorm), vec3(4.0));
	w /= max(w.x + w.y + w.z, 1e-4);

	// Vertical flutes + diagonal cleavage striations (real calved glacier face look).
	float horiz = (w.x > w.z) ? wpos.z : wpos.x;
	float flute = noise(vec2(horiz * 0.65, wpos.y * 0.09)) * 0.65;
	if (dist < 110.0) {
		flute += noise(vec2(horiz * 2.1 + 3.4, wpos.y * 0.24)) * 0.35;
	}
	float strata = noise(vec2(horiz * 0.18 + wpos.y * 0.06, wpos.y * strata_scale + flute * 1.4));
	float crack = smoothstep(0.76, 0.94, abs(tri(wpos * 0.9, w) - 0.5) * 2.0);
	float fine = tri(wpos * 2.3, w);

	// Deeper blue near the waterline and inside recessed hollows; brighter turquoise on mid facets.
	float height_fade = smoothstep(-0.2, 26.0, wpos.y + flute * 4.5);
	float cavity = smoothstep(0.24, 0.78, flute) * 0.6 + crack * 0.4;
	vec3 ice_col = mix(deep_ice, mid_ice, clamp(0.22 + 0.56 * height_fade + 0.28 * strata, 0.0, 1.0));
	ice_col = mix(ice_col, bright_ice, clamp((1.0 - cavity) * 0.42 + crack * 0.26, 0.0, 0.72));
	ice_col *= 0.86 + 0.26 * fine;

	// Snow rime settles on flatter ledges and wind-scoured shoulders.
	float rime = smoothstep(0.48, 0.74, wnorm.y + (flute - 0.5) * 0.26 + (fine - 0.5) * 0.14 + snow_bias);
	vec3 albedo = mix(ice_col, snow_tint * (0.93 + 0.09 * fine), rime);

	// Subtle cool subsurface scatter without blowing out to flat cyan.
	float back = max(dot(-to_eye, normalize(sun_dir)) * 0.5 + 0.5, 0.0);
	float ndv = 1.0 - max(dot(wnorm, to_eye), 0.0);
	float open_ice = 1.0 - rime;
	float sss = (back * back * sss_strength * (0.35 + 0.65 * (1.0 - cavity)) * 0.42 + ndv * ndv * 0.14) * open_ice;

	ALBEDO = albedo;
	EMISSION = mix(mid_ice, bright_ice, 0.5) * sss;
	ROUGHNESS = clamp(mix(0.22 + 0.30 * cavity + 0.16 * (1.0 - fine), 0.78, rime), 0.16, 0.92);
	SPECULAR = mix(0.62, 0.28, rime);
}

shader_type spatial;
// Weathered industrial asphalt yard with concrete expansion joints, grime stains, and
// localized rain/meltwater puddles for the Water Treatment Works (scripts/treatment_works.gd).
// Trig-free noise, zero texture lookups, distance-clamped micrograin so distant horizon stays crisp.
uniform vec3 asphalt_dark : source_color = vec3(.14, .16, .17);
uniform vec3 asphalt_light : source_color = vec3(.25, .28, .29);
uniform vec3 grime_tint : source_color = vec3(.11, .12, .10);
uniform vec3 sky_reflect : source_color = vec3(.40, .34, .30);
uniform float puddle_level = 0.62;
uniform float joint_scale = 8.0;

varying vec3 wpos;
varying vec3 wnorm;

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	wnorm = normalize(MODEL_NORMAL_MATRIX * NORMAL);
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

void fragment() {
	vec2 p = wpos.xz;
	float dist = length(CAMERA_POSITION_WORLD - wpos);
	float fp = max(length(dFdx(p)), length(dFdy(p)));

	float macro = noise(p * 0.065 + 1.7);
	float mid = noise(p * 0.24 + 9.2);
	float fine_amt = 1.0 - smoothstep(0.08, 0.45, fp);
	float grit = mix(0.5, noise(p * 4.8), fine_amt);
	float speck = mix(0.5, noise(p * 17.5 + 4.0), 1.0 - smoothstep(0.02, 0.14, fp));

	vec3 col = mix(asphalt_dark, asphalt_light, clamp(macro * 0.55 + mid * 0.35 + (grit - 0.5) * 0.28, 0.0, 1.0));
	col *= 0.90 + 0.20 * speck;

	// Broad grime / oil tracks and worn tire-path darkening near the yard apron.
	float grime = smoothstep(0.54, 0.88, noise(p * 0.11 + vec2(14.0, -7.0)));
	col = mix(col, grime_tint, grime * 0.45);

	// Poured-pad expansion joint grid (fades smoothly past 95 m so horizon never moires).
	float jfade = 1.0 - smoothstep(55.0, 115.0, dist);
	vec2 cell = abs(fract(p / joint_scale + 0.5) - 0.5) * joint_scale;
	float joint = (1.0 - smoothstep(0.02, 0.085, min(cell.x, cell.y))) * jfade;
	col *= 1.0 - joint * 0.34;

	// Crisp localized puddles with dark damp rims; faded gently on far horizon to prevent glare blotches.
	float pfade = 1.0 - smoothstep(60.0, 120.0, dist);
	float pn = noise(p * 0.13 + vec2(3.1, 8.4)) * 0.68 + noise(p * 0.37 + vec2(-2.2, 5.7)) * 0.32;
	float rim = smoothstep(puddle_level - 0.08, puddle_level + 0.01, pn) * pfade;
	float pool = smoothstep(puddle_level, puddle_level + 0.055, pn) * pfade;

	col *= 1.0 - rim * 0.36;
	col = mix(col, vec3(0.045, 0.06, 0.07), pool * 0.68);

	// Soft dusk sky sheen inside water pools only.
	vec3 to_eye = normalize(CAMERA_POSITION_WORLD - wpos);
	float ndv = clamp(dot(vec3(0.0, 1.0, 0.0), to_eye), 0.0, 1.0);
	float fres = 0.06 + 0.94 * pow(1.0 - ndv, 4.0);

	// Micro ripple bump in puddles vs matte grit on dry asphalt.
	vec3 bump_n = wnorm;
	if (dist < 75.0) {
		float e = 0.06;
		float gx = (noise((p + vec2(e, 0.0)) * 2.2) - noise((p - vec2(e, 0.0)) * 2.2)) * (1.0 - pool) * 0.18;
		float gz = (noise((p + vec2(0.0, e)) * 2.2) - noise((p - vec2(0.0, e)) * 2.2)) * (1.0 - pool) * 0.18;
		bump_n = normalize(vec3(-gx, 1.0, -gz));
	}
	NORMAL = normalize(mat3(VIEW_MATRIX) * bump_n);

	ALBEDO = col;
	EMISSION = sky_reflect * fres * pool * 0.28;
	ROUGHNESS = clamp(mix(mix(0.88 + (grit - 0.5) * 0.10, 0.42, rim), 0.08, pool), 0.06, 0.96);
	SPECULAR = mix(mix(0.24, 0.46, rim), 0.72, pool);
}

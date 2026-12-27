shader_type spatial;
// Dark rippled aeration-basin water beside the frozen rink (scripts/treatment_works.gd).
// Slow dual-scale wave normals, cool dusk-sky Fresnel reflection, and faint warm sodium sheen.
uniform vec3 deep_color : source_color = vec3(.045, .11, .14);
uniform vec3 sky_reflect : source_color = vec3(.22, .30, .38);
uniform vec3 sodium_sheen : source_color = vec3(1.0, .70, .34);

varying vec3 wpos;

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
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

float wave_h(vec2 p, float t) {
	float a = noise(p * .42 + vec2(t * .11, -t * .07)) * .55;
	float b = noise(p * 1.15 + vec2(-t * .16, t * .13) + 5.1) * .30;
	float c = noise(p * 2.8 + vec2(t * .22, t * .09) + 11.7) * .15;
	return a + b + c;
}

void fragment() {
	vec2 p = wpos.xz;
	float e = .14;
	float h0 = wave_h(p, TIME);
	float hx = wave_h(p + vec2(e, 0.0), TIME) - h0;
	float hz = wave_h(p + vec2(0.0, e), TIME) - h0;
	vec3 w_bump = normalize(vec3(-hx * 1.4, 1.0, -hz * 1.4));
	vec3 n_view = normalize(mat3(VIEW_MATRIX) * w_bump);
	NORMAL = n_view;

	vec3 to_eye = normalize(CAMERA_POSITION_WORLD - wpos);
	float ndv = clamp(dot(w_bump, to_eye), 0.0, 1.0);
	float fresnel = .04 + .96 * pow(1.0 - ndv, 4.4);

	// Soft warm shimmer catching the overhead sodium floodlight masts.
	float lamp_glint = pow(max(0.0, dot(reflect(-to_eye, w_bump), normalize(vec3(-.55, .42, .72)))), 38.0);
	float foam_rim = smoothstep(.62, .92, wave_h(p * 1.6, TIME * .7)) * .08;

	ALBEDO = mix(deep_color, deep_color * 1.8, foam_rim);
	EMISSION = sky_reflect * fresnel * .52 + sodium_sheen * lamp_glint * .22;
	ROUGHNESS = .08 + foam_rim * .4;
	SPECULAR = .68;
	METALLIC = .08;
}

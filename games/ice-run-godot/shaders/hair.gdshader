shader_type spatial;
render_mode cull_disabled, depth_prepass_alpha;
// Kajiya-Kay dual-lobe anisotropic hair shader: shifted primary overhead-arena highlight band,
// secondary warm-tinted strand sheen, backlit Fresnel halo, and crisp strand alpha cutout.
uniform sampler2D hair_tex : source_color, filter_linear_mipmap;
uniform vec3 tint : source_color = vec3(0.45, 0.34, 0.28);
uniform float sheen_strength = 0.55;

void fragment() {
	vec4 tex = texture(hair_tex, UV);
	float alpha = tex.a;
	if (alpha < 0.08) discard;
	vec3 base = tex.rgb * tint;
	vec3 n = normalize(NORMAL);
	vec3 v = normalize(VIEW);
	vec3 t = normalize(BINORMAL);
	// Overhead arena key light direction in view space for primary anisotropic ribbon highlight.
	vec3 l = normalize((VIEW_MATRIX * vec4(0.18, 0.94, 0.28, 0.0)).xyz);
	vec3 h = normalize(l + v);
	float strand_shift = (fract(sin(floor(UV.x * 260.0) * 127.1) * 43758.5453) - 0.5) * 0.14;
	vec3 t1 = normalize(t + n * (0.12 + strand_shift));
	vec3 t2 = normalize(t + n * (-0.18 + strand_shift));
	float sin_th1 = sqrt(max(0.0, 1.0 - dot(t1, h) * dot(t1, h)));
	float sin_th2 = sqrt(max(0.0, 1.0 - dot(t2, h) * dot(t2, h)));
	float spec1 = pow(sin_th1, 46.0) * 0.42;
	float spec2 = pow(sin_th2, 16.0) * 0.28;
	float rim = pow(1.0 - clamp(abs(dot(n, v)), 0.0, 1.0), 3.4);
	vec3 anisotropic = (vec3(0.95, 0.97, 1.0) * spec1 + (base * 1.45 + vec3(0.14, 0.10, 0.07)) * spec2) * sheen_strength;
	vec3 rim_glow = (base + vec3(0.24, 0.20, 0.18)) * rim * 0.22;
	ALBEDO = base;
	EMISSION = anisotropic + rim_glow;
	ROUGHNESS = 0.36;
	METALLIC = 0.04;
	SPECULAR = 0.48;
	ALPHA = alpha;
}

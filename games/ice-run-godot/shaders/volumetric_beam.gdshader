shader_type spatial;
render_mode blend_add, depth_draw_never, cull_disabled, unshaded;
// Volumetric arena spotlight shaft: soft Fresnel edge falloff, top-to-bottom dissipation,
// and subtle drifting ice-haze motes catching the beam. Zero extra render passes.
uniform vec3 beam_color : source_color = vec3(0.86, 0.93, 1.0);
uniform float intensity = 0.16;
uniform float shimmer = 1.0;

void fragment() {
	vec3 n = normalize(NORMAL);
	vec3 v = normalize(VIEW);
	// Softly vanish at silhouette edges so the cone never reads as solid geometry.
	float edge = pow(clamp(abs(dot(n, v)), 0.0, 1.0), 2.35);
	// UV.y = 0 near luminaire fixture, 1 near ice surface: crisp scatter near top, gentle ice haze.
	float top_fade = smoothstep(0.0, 0.14, UV.y);
	float bottom_fade = 1.0 - smoothstep(0.12, 1.0, UV.y);
	// Drifting haze wisps catching the overhead light shaft.
	float mote_a = 0.5 + 0.5 * sin(UV.y * 18.0 - TIME * 0.75 + UV.x * 12.566);
	float mote_b = 0.5 + 0.5 * sin(UV.y * 31.0 + TIME * 0.45 - UV.x * 18.85);
	float haze = 0.78 + 0.22 * (mote_a * mote_b) * shimmer;
	float alpha = edge * top_fade * bottom_fade * intensity * haze;
	ALBEDO = beam_color * alpha * 1.12;
	ALPHA = clamp(alpha, 0.0, 0.50);
}

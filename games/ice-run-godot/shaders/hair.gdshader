shader_type spatial;
render_mode cull_disabled, depth_prepass_alpha;
// Kajiya-Kay dual-lobe anisotropic hair shader: shifted primary overhead-arena highlight band,
// secondary warm-tinted strand sheen, backlit Fresnel halo, and crisp strand alpha cutout.
uniform sampler2D hair_tex : source_color, filter_linear_mipmap;
uniform vec3 tint : source_color = vec3(0.45, 0.34, 0.28);
uniform float sheen_strength = 0.55;
varying vec3 strand_t1;
varying vec3 strand_t2;

void fragment() {
	vec4 tex = texture(hair_tex, UV);
	float alpha = tex.a;
	if (alpha < 0.08) discard;
	vec3 base = tex.rgb * tint;
	vec3 n = normalize(NORMAL);
	vec3 v = normalize(VIEW);
	vec3 t = normalize(BINORMAL);
	// Each card's strands lean a little differently, so the sheen breaks into strands, not a stripe.
	float sh = fract(floor(UV.x * 260.0) * 0.1031);
	sh *= sh + 33.33;
	float strand_shift = (fract(sh * (sh + sh)) - 0.5) * 0.14;
	strand_t1 = normalize(t + n * (0.12 + strand_shift));
	strand_t2 = normalize(t + n * (-0.18 + strand_shift));
	// A faint backlit halo only at the silhouette.
	float rim = pow(1.0 - clamp(abs(dot(n, v)), 0.0, 1.0), 3.4);
	ALBEDO = base;
	EMISSION = (base + vec3(0.10, 0.08, 0.07)) * rim * 0.09;
	// Subtle warm subsurface backlit glow through thinner ponytail ends against dark stands.
	BACKLIGHT = base * 0.42 + vec3(0.06, 0.035, 0.02);
	// Broad and weak: the default point highlight from the close hero rim light drew a hot
	// white glint on the crown. The strand sheen below does the hair's highlights.
	ROUGHNESS = 0.62;
	METALLIC = 0.0;
	SPECULAR = 0.16;
	ALPHA = smoothstep(0.08, 0.24, alpha) * alpha;
}

// Kajiya-Kay per light: the sheen used to be emission, lit from a fixed overhead direction, so it
// glowed in shade too and turned dark hair silver-grey. Now every real light makes its own band,
// and the hair is only as bright as the light that reaches it.
void light() {
	float ndl = dot(NORMAL, LIGHT);
	// Light scatters through hair, so the terminator wraps past 90 degrees.
	float wrap = clamp((ndl + 0.3) / 1.3, 0.0, 1.0);
	vec3 lit = LIGHT_COLOR * ATTENUATION;
	DIFFUSE_LIGHT += wrap * lit / PI;
	vec3 h = normalize(LIGHT + VIEW);
	float th1 = dot(strand_t1, h);
	float th2 = dot(strand_t2, h);
	// Narrow and weak per light: about thirty lights reach her (roof rows, keys, follow spot,
	// rim), and wider bands summed into a flat grey sheet over one side of the head.
	float spec1 = pow(sqrt(max(0.0, 1.0 - th1 * th1)), 140.0) * 0.10;
	float spec2 = pow(sqrt(max(0.0, 1.0 - th2 * th2)), 40.0) * 0.08;
	// Both lobes carry the hair's hue; the primary is only half towards white. A white primary
	// laid a pale grey bar over the crown and above the ear, on cards whose strands run across
	// their UVs, where the thin band spreads over the whole card.
	vec3 hue = ALBEDO / max(max(ALBEDO.r, max(ALBEDO.g, ALBEDO.b)), 0.05);
	vec3 sheen = mix(vec3(1.0), hue, 0.5) * spec1 * 0.5 + ALBEDO * 1.6 * spec2;
	SPECULAR_LIGHT += sheen * sheen_strength * clamp(ndl * 2.0 + 0.4, 0.0, 1.0) * lit;
}

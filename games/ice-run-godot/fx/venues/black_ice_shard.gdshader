shader_type spatial;
render_mode cull_back, shadows_disabled, specular_disabled;
// Slabs of lake ice pushed up round the sheet: dark, wet, the northern lights sliding over each face, and lit
// from inside at the foot. UV.y is the height, 0..1.
#include "res://fx/venues/black_ice_aurora.gdshaderinc"

varying float seed;

void vertex() {
	seed = fract(MODEL_MATRIX[3].x * 0.137 + MODEL_MATRIX[3].z * 0.271);
}

void fragment() {
	float h = clamp(UV.y, 0.0, 1.0);
	float open = 1.0 - clamp(dot(NORMAL, VIEW), 0.0, 1.0);
	vec3 out_way = (INV_VIEW_MATRIX * vec4(reflect(-VIEW, NORMAL), 0.0)).xyz;
	out_way.y = abs(out_way.y) * 0.8 + 0.12;
	out_way = normalize(out_way);
	vec3 glass = deep_night(out_way) + aurora(out_way, 6, 0.5) * 1.1;
	float breathe = 0.82 + 0.18 * sin(night * 0.45 + seed * 6.2831);
	float foot = pow(1.0 - h, 5.0);
	float veins = smoothstep(0.52, 0.60, fold(vec2(UV.x * 0.8 + seed, h * 0.35 + seed))) * (1.0 - h);
	ALBEDO = vec3(0.012, 0.022, 0.040);
	EMISSION = glass * (0.16 + 0.84 * open * open)
		+ COLOR.rgb * (foot * 0.55 + veins * 0.05) * breathe * (1.0 + surge * 0.9)
		+ mix(COLOR.rgb, vec3(0.8, 0.95, 1.0), 0.4) * pow(open, 6.0) * 0.13;
	ROUGHNESS = 0.2;
}

shader_type spatial;
render_mode unshaded, blend_add, depth_draw_never, cull_disabled, shadows_disabled, fog_disabled;

// The lighthouse beam: a hollow cone that is only as bright as it is square to the eye, which gives it a soft
// round body and no outline. UV.y runs out along it in metres.

uniform vec3 tint : source_color = vec3(1.0, 0.84, 0.58);
uniform float strength = 0.24;
uniform float reach = 130.0;

varying float gone;

void vertex() {
	gone = UV.y / max(reach, 1.0);
}

void fragment() {
	float square_on = abs(dot(normalize(NORMAL), normalize(VIEW)));
	float body = square_on * square_on;
	float out_along = clamp(gone, 0.0, 1.0);
	float left = 1.0 - out_along;
	float fade = left * left * (0.35 + 0.65 * left) * smoothstep(0.0, 0.015, out_along);
	// Frost hanging in the air, drifting slowly through the light.
	float haze = 0.90 + 0.10 * sin(out_along * 46.0 - TIME * 0.6 + UV.x * 6.2831853);
	ALBEDO = tint;
	ALPHA = clamp(strength * body * fade * haze, 0.0, 1.0);
}

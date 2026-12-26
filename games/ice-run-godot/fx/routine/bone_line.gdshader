shader_type spatial;
render_mode unshaded, blend_add, cull_back, depth_test_disabled, depth_draw_never, shadows_disabled, fog_disabled;
// A bone as a line of light, seen through the body.
uniform vec3 tint : source_color = vec3(1.0);
uniform float power = 1.0;

void fragment() {
	float facing = clamp(dot(normalize(NORMAL),normalize(VIEW)),0.0,1.0);
	ALBEDO = tint*power*pow(facing,1.5);
}

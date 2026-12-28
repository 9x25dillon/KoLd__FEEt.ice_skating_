shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never;
// The skater keeps this plane on the ice and scales it up as she rises.
// Blade inputs, when present, are body-local x,z in metres and the fraction of load.
uniform vec3 left_blade = vec3(0.0);
uniform vec3 right_blade = vec3(0.0);
varying vec2 plane;
varying float grounded;

void vertex() {
	plane = VERTEX.xz;
	float scale = length(MODEL_MATRIX[0].xyz);
	grounded = 1.0 - smoothstep(1.0,1.08,scale);
}

float blade_shadow(vec3 blade) {
	vec2 d = (plane-blade.xy)/vec2(.038,.135);
	return clamp(blade.z,0.0,1.0)*exp(-dot(d,d));
}

void fragment() {
	// Broad ambient shade remains through a jump. Only loaded steel leaves a tight shadow.
	vec2 d = plane/vec2(.25,.22);
	float shade = exp(-dot(d,d))*mix(.07,.24,grounded);
	float contact = blade_shadow(left_blade)+blade_shadow(right_blade);
	float edge = 1.0-smoothstep(.32,.40,max(abs(plane.x),abs(plane.y)));
	ALBEDO = vec3(.018,.046,.080);
	ALPHA = min(.67,shade+contact*.54*grounded)*edge;
}

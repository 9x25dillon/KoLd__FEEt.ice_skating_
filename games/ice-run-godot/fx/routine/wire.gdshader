shader_type spatial;
render_mode unshaded, blend_add, wireframe, cull_back, depth_draw_never, shadows_disabled, fog_disabled;
// The game character's own mesh, drawn as its edges. Goes over wire_core.gdshader as its next pass.
uniform vec3 tint : source_color = vec3(.42,.86,1.0);
uniform float power = 1.0;
uniform float shown = 1.0;       // 0 to 1: the lines climb from the blades up
varying float high;

void vertex() {
	// A hair outside the dark core, or the two would fight for the same depth.
	VERTEX += NORMAL*.0022;
	high = (MODEL_MATRIX*vec4(VERTEX,1.0)).y;
}

void fragment() {
	float edge = shown*2.3;
	float band = (high-edge)/.07;
	float reveal = 1.0-smoothstep(edge-.04,edge,high);
	float front = exp(-band*band)*step(.001,shown)*step(shown,.999);
	float facing = clamp(dot(normalize(NORMAL),normalize(VIEW)),0.0,1.0);
	// Keep the dense edges of the face and hands below the coloured arm guides.
	float rim = pow(1.0-facing,2.2);
	ALBEDO = tint*power*(reveal*(.047+.28*rim)+front*.85);
}

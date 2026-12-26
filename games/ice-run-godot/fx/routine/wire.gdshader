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
	float on = 1.0-smoothstep(edge-.04,edge,high);
	float front = exp(-pow((high-edge)/.07,2.0))*step(.001,shown)*step(shown,.999);
	float facing = clamp(dot(normalize(NORMAL),normalize(VIEW)),0.0,1.0);
	ALBEDO = tint*power*(on*(.045+.34*pow(1.0-facing,1.8))+front*1.8);
}

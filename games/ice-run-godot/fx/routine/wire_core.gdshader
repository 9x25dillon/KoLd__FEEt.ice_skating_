shader_type spatial;
render_mode unshaded, cull_back, shadows_disabled, fog_disabled;
// The dark body inside the wireframe: it hides the lines behind it, so an arm in front of her reads as in front.
uniform vec3 tint : source_color = vec3(.42,.86,1.0);
uniform float shown = 1.0;
varying float high;

void vertex() {
	high = (MODEL_MATRIX*vec4(VERTEX,1.0)).y;
}

void fragment() {
	if (high>shown*2.3) discard;
	float facing = clamp(dot(normalize(NORMAL),normalize(VIEW)),0.0,1.0);
	// Shade the silhouette once on the solid pass, irrespective of the mesh density.
	float rim = 1.0-facing;
	ALBEDO = vec3(.002,.005,.012)+tint*(.022+.21*rim*rim*rim);
}

shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never, world_vertex_coords;
uniform vec4 main_tint : source_color = vec4(.65,.82,1.,1.);
uniform vec4 accent : source_color = vec4(1.,.8,.5,1.);
uniform vec4 spark : source_color = vec4(1.);
uniform float clock = 0.;
uniform float flash : hint_range(0.,1.) = 1.;
uniform float level : hint_range(0.,1.) = 0.;
uniform float wave : hint_range(0.,1.) = .15;
uniform vec3 body = vec3(0.);
varying vec3 world;
void vertex() {
	vec3 tangent = normalize(NORMAL+vec3(.00001));
	vec3 sight = normalize(CAMERA_POSITION_WORLD-VERTEX);
	vec3 side = cross(tangent,sight);
	if (length(side)<.001) side = vec3(1.,0.,0.);
	side = normalize(side);
	VERTEX += side*(UV.y*2.-1.)*UV2.y;
	world = VERTEX;
}
void fragment() {
	float edge = 1.-smoothstep(.48,1.,abs(UV.y*2.-1.));
	float age = 1.-smoothstep(.45,1.,UV2.x);
	float ribbon = .8+.2*cos(UV.x*3.-clock*wave);
	vec3 tint = mix(main_tint.rgb,accent.rgb,UV.y);
	ALBEDO = tint;
	EMISSION = tint*(.15+.2*flash);
	ALPHA = edge*age*level*clamp(COLOR.r,0.,1.)*ribbon*.65*smoothstep(.08,.35,distance(world,body));
}

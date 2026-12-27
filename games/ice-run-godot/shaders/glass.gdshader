shader_type spatial;
render_mode cull_disabled, depth_draw_never;
// Tempered competition rink glass above the boards: crystal clear head-on so broadcast
// sightlines never muddy, with physical acrylic Fresnel glint and a polished top bevel.
uniform vec3 tint : source_color = vec3(.78,.90,.96);
uniform float sheen = 1.0;

void fragment() {
 vec3 n=normalize(NORMAL);
 vec3 v=normalize(VIEW);
 float ndv=clamp(abs(dot(n,v)),0.0,1.0);
 float fresnel=.04+.96*pow(1.0-ndv,4.2);
 // Polished top lip catches overhead arena fixtures as a crisp fine highlight (UV.y = 0 at top of QuadMesh).
 float top_bevel=1.0-smoothstep(.005,.045,UV.y);
 vec3 up=normalize((VIEW_MATRIX*vec4(0.0,1.0,0.0,0.0)).xyz);
 float glint=pow(max(dot(reflect(-v,n),up),0.0),24.0)*sheen;
 ALBEDO=mix(tint,vec3(.92,.97,1.0),clamp(fresnel+top_bevel*.6,0.0,1.0));
 EMISSION=vec3(.76,.88,.98)*(glint*.35+top_bevel*.26*sheen);
 METALLIC=0.0;
 ROUGHNESS=.05;
 SPECULAR=.62;
 ALPHA=clamp(.042+fresnel*.24+top_bevel*.22+glint*.08,.04,.42);
}

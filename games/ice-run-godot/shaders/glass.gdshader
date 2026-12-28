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
 // Tempered acrylic edge tint: subtle sea-glass cyan along cut top lip and faint pane seams.
 float top_bevel=1.0-smoothstep(.006,.048,UV.y);
 float seam_x=(1.0-smoothstep(.003,.014,UV.x))+smoothstep(.986,.997,UV.x);
 // Light cool condensation / scuff band right above the dasher cap (UV.y = 1.0 at bottom).
 float base_haze=smoothstep(.82,1.0,UV.y)*.14;
 // Polished top lip catches overhead arena fixtures as a crisp fine highlight (UV.y = 0 at top of QuadMesh).
 float top_bevel=1.0-smoothstep(.005,.045,UV.y);
 vec3 up=normalize((VIEW_MATRIX*vec4(0.0,1.0,0.0,0.0)).xyz);
 float glint=pow(max(dot(reflect(-v,n),up),0.0),26.0)*sheen;
 vec3 edge_tint=vec3(.70,.93,.90);
 ALBEDO=mix(tint,edge_tint,clamp(top_bevel*.72+seam_x*.45,0.0,1.0));
 ALBEDO=mix(ALBEDO,vec3(.92,.97,1.0),clamp(fresnel+base_haze,0.0,1.0));
 EMISSION=edge_tint*(top_bevel*.30+seam_x*.12)*sheen+vec3(.76,.88,.98)*glint*.36;
 METALLIC=0.0;
 ROUGHNESS=.05+base_haze*.55;
 SPECULAR=.64;
 ALPHA=clamp(.038+fresnel*.24+top_bevel*.26+seam_x*.11+base_haze*.45+glint*.08,.038,.44);
}

shader_type spatial;
render_mode cull_back, depth_draw_never;
// A blade's cut in the ice: dark incised groove down the blade centre flanked by bright
// frosted snow-shaving shoulders, widening into a chalky frost band on a lateral skid.
// INSTANCE_CUSTOM carries (load_norm, skid_norm, edge_depth, active_flag) from arena.gd.
varying vec4 cut_data;
varying vec3 world_pos;

float hash2(vec2 p) {
	vec3 p3 = fract(vec3(p.xyx) * 0.1031);
	p3 += dot(p3, p3.yzx + 33.33);
	return fract((p3.x + p3.y) * p3.z);
}

void vertex() {
 cut_data=INSTANCE_CUSTOM.w > .001 ? INSTANCE_CUSTOM : vec4(.65,0.0,.5,1.0);
 float distance_to_eye=length((MODELVIEW_MATRIX*vec4(VERTEX,1.0)).xyz);
 float width_scale=clamp(distance_to_eye*.15,1.0,4.2)*(1.0+cut_data.y*1.45+cut_data.z*.28);
 VERTEX.x*=width_scale;
 world_pos=(MODEL_MATRIX*vec4(VERTEX,1.0)).xyz;
}

void fragment() {
 float across=abs(UV.x-.5)*2.0;
 float edge_fade=1.0-smoothstep(.66,1.0,across);
 if(edge_fade<=.002) discard;
 float load_n=clamp(cut_data.x,0.0,1.4);
 float skid_n=clamp(cut_data.y,0.0,1.0);
 float grain=hash2(floor(world_pos.xz*240.0));
 float fine_chip=pow(hash2(floor(world_pos.xz*390.0+vec2(7.3,3.1))),10.0);
 // Clean carved edge: cool incised shadow channel in the hollow flanked by bright crystalline frost shavings.
 float groove=1.0-smoothstep(0.0,.42,across);
 float ridge=smoothstep(.22,.56,across)*(1.0-smoothstep(.56,.95,across));
 vec3 groove_col=vec3(.14,.26,.40);
 vec3 frost_col=vec3(.93,.97,1.0);
 vec3 clean_cut=mix(groove_col,frost_col,ridge*(.70+grain*.24));
 // Lateral skid or snowplow: broader, chalky scraped frost across the whole ribbon.
 vec3 skid_cut=mix(vec3(.68,.78,.87),frost_col,.48+grain*.28);
 ALBEDO=mix(clean_cut,skid_cut,skid_n);
 ROUGHNESS=mix(.38,.86,max(skid_n,ridge*.72));
 SPECULAR=mix(.46,.20,skid_n);
 // Subtle crystal micro-glint along fresh shaved lips without turning skids into glowing stripes.
 float glint=(pow(grain,14.0)+fine_chip*.65)*(ridge+skid_n*.55)*.24;
 EMISSION=vec3(.86,.94,1.0)*glint;
 float strength=clamp(.46+.24*load_n+.20*skid_n,0.0,.78);
 ALPHA=edge_fade*strength*(groove*.90+ridge*.88+skid_n*.58);
}

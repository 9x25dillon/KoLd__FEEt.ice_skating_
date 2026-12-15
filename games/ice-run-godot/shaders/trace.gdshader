shader_type spatial;
render_mode cull_back, depth_draw_never;
// A blade's cut in the ice: dark incised groove down the blade centre flanked by bright
// frosted snow-shaving shoulders, widening into a chalky frost band on a lateral skid.
// INSTANCE_CUSTOM carries (load_norm, skid_norm, edge_depth, active_flag) from arena.gd.
varying vec4 cut_data;
varying vec3 world_pos;

float hash2(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }

void vertex() {
 cut_data=INSTANCE_CUSTOM.w > .001 ? INSTANCE_CUSTOM : vec4(.65,0.0,.5,1.0);
 float distance_to_eye=length((MODELVIEW_MATRIX*vec4(VERTEX,1.0)).xyz);
 float width_scale=clamp(distance_to_eye*.16,1.0,4.8)*(1.0+cut_data.y*2.3+cut_data.z*.35);
 VERTEX.x*=width_scale;
 world_pos=(MODEL_MATRIX*vec4(VERTEX,1.0)).xyz;
}

void fragment() {
 float across=abs(UV.x-.5)*2.0;
 float edge_fade=1.0-smoothstep(.66,1.0,across);
 if(edge_fade<=.002) discard;
 float load_n=clamp(cut_data.x,0.0,1.4);
 float skid_n=clamp(cut_data.y,0.0,1.0);
 float grain=hash2(floor(world_pos.xz*210.0));
 // Clean carved edge: shadow channel in the hollow, bright frost shavings pushed to the lips.
 float groove=1.0-smoothstep(0.0,.44,across);
 float ridge=smoothstep(.24,.56,across)*(1.0-smoothstep(.56,.94,across));
 vec3 groove_col=vec3(.23,.36,.48);
 vec3 frost_col=vec3(.86,.93,.97);
 vec3 clean_cut=mix(groove_col,frost_col,ridge*(.58+grain*.28));
 // Lateral skid or snowplow: broader, chalky scraped frost across the whole ribbon.
 vec3 skid_cut=mix(vec3(.68,.79,.87),frost_col,.58+grain*.32);
 ALBEDO=mix(clean_cut,skid_cut,skid_n);
 ROUGHNESS=mix(.42,.84,max(skid_n,ridge*.7));
 SPECULAR=mix(.42,.18,skid_n);
 // Subtle overhead crystal glint along fresh shaved snow lips.
 float glint=pow(grain,14.0)*(ridge+skid_n*.6)*.22;
 EMISSION=vec3(.78,.89,.96)*glint;
 float strength=clamp(.44+.28*load_n+.26*skid_n,0.0,.88);
 ALPHA=edge_fade*strength*(groove*.95+ridge*.85+skid_n*.65);
}

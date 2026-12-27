shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never, blend_mix;
uniform vec4 main_tint : source_color = vec4(.65,.82,1.,1.);
uniform vec4 accent : source_color = vec4(1.,.8,.5,1.);
uniform vec4 spark : source_color = vec4(1.);
uniform float clock = 0.;
uniform float flash : hint_range(0.,1.) = 1.;
varying vec4 info;
void vertex() { info = INSTANCE_CUSTOM; }
void fragment() {
	vec2 p = (UV-.5)*2.;
	float age = clamp(info.x,0.,1.);
	float radius = length(p);
	float target = mix(.30,.85,smoothstep(0.,1.,age));
	float ring = 1.-smoothstep(.018,.05,abs(radius-target));
	float angle = atan(p.y,p.x);
	float gap = step(abs(angle)/3.141593,clamp(info.w,0.,1.));
	float count = clamp(COLOR.g,4.,32.);
	float petals = pow(.5+.5*cos(angle*count+info.z*age),6.);
	float lace = (1.-smoothstep(.06,.14,abs(radius-target)))*petals;
	float fade = smoothstep(0.,.12,age)*(1.-smoothstep(.5,1.,age));
	vec3 tint = mix(main_tint.rgb,accent.rgb,petals*.6);
	ALBEDO = tint;
	EMISSION = tint*(.12+.18*flash);
	ALPHA = max(ring,lace*.6)*gap*fade*clamp(COLOR.r,0.,1.)*.48;
}

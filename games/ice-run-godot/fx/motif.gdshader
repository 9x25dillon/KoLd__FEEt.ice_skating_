shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never, blend_mix;
uniform vec4 main_tint : source_color = vec4(.65,.82,1.,1.);
uniform vec4 accent : source_color = vec4(1.,.8,.5,1.);
uniform vec4 spark : source_color = vec4(1.);
uniform float clock = 0.;
uniform float flash : hint_range(0.,1.) = 1.;
uniform vec3 body = vec3(0.);
varying vec4 info;
varying vec3 world;
void vertex() {
	info = INSTANCE_CUSTOM;
	world = (MODEL_MATRIX * vec4(VERTEX,1.)).xyz;
}
float mark(vec2 p, float kind) {
	float radius = length(p);
	float shape = .28-radius;
	if (kind<.5) {
		vec2 q = abs(p);
		shape = max(.035-min(q.x,q.y),.035-abs(q.x-q.y)*.707);
		shape = min(shape,.4-radius);
	} else if (kind<2.5 || (kind>3.5 && kind<4.5)) {
		shape = .35-length(p*vec2(1.5,.85));
		shape = min(shape,.36-abs(p.y));
	} else if (kind<3.5) {
		shape = .28-abs(p.x)*2.5-abs(p.y);
	} else if (kind<5.5) {
		shape = max(.12-length(p-vec2(-.06,.15)),min(.025-abs(p.x-.035),.30-abs(p.y)));
	} else if (kind<6.5) {
		shape = .065-abs(p.x-.2*p.y);
		shape = min(shape,.4-abs(p.y));
	} else if (kind<7.5) {
		float arms = .22+.08*cos(atan(p.y,p.x)*5.);
		shape = arms-radius;
	} else if (kind<8.5) {
		shape = .31-radius*(1.+.12*sin(atan(p.y,p.x)*7.+info.y*6.));
	} else if (kind<9.5) {
		shape = .3-length(p*vec2(1.3,.8));
	} else if (kind<10.5) {
		shape = .32-abs(p.x)*1.8-abs(p.y+.07);
	} else {
		shape = .3-abs(p.x)-abs(p.y);
	}
	return smoothstep(-.018,.018,shape);
}
void fragment() {
	vec2 p = UV-.5;
	float alpha = mark(p,info.x)*clamp(info.w,0.,1.);
	float near_body = smoothstep(.1,.45,length(world-body));
	vec3 tint = mix(main_tint.rgb,accent.rgb,clamp(COLOR.r*.4+info.y*.3,0.,1.));
	ALBEDO = tint;
	EMISSION = mix(tint,spark.rgb,.18)*(.12+.16*flash);
	ALPHA = alpha*mix(.35,1.,near_body)*.72;
}

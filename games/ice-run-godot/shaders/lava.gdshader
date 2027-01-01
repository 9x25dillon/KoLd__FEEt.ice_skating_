shader_type spatial;
// Lava down a cleft in the caldera wall and the pool below it: a dark crust, cracked, sliding slowly
// over the bright melt. UV.x runs across it (0..1), UV.y down it in metres.
render_mode unshaded, cull_disabled;
uniform float speed = .22;
uniform float glow = 1.0;
float hash(vec2 p) {
	vec3 p3 = fract(vec3(p.xyx) * 0.1031);
	p3 += dot(p3, p3.yzx + 33.33);
	return fract((p3.x + p3.y) * p3.z);
}
float noise(vec2 p) {
 vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
}
void fragment() {
 vec2 q=vec2(UV.x*3.4,UV.y*.42-TIME*speed);
 float a=noise(q+noise(q*1.7)*.8),b=noise(q*2.9+4.0);
 float seam=1.0-smoothstep(.0,.24,abs(a-.5)*1.7+b*.10);
 float edge=smoothstep(0.0,.22,UV.x)*(1.0-smoothstep(.78,1.0,UV.x));
 float heat=clamp(seam*.75+smoothstep(.52,.88,b)*.35,0.0,1.0)*(.35+.65*edge);
 vec3 crust=vec3(.045,.018,.014);
 vec3 melt=mix(vec3(.85,.10,.015),vec3(1.0,.62,.16),smoothstep(.45,1.0,heat));
 ALBEDO=crust+melt*heat*1.9*glow;
}

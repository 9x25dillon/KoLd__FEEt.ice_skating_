shader_type spatial;
// The wall behind the top row. A big arena has acoustic panels with a row of lit suites; a town rink
// has painted block and high windows. UV is in metres (scripts/arena.gd add_hall_walls).
render_mode cull_disabled;
uniform float suites = 1.0;
uniform float windows = 0.0;
uniform vec3 panel : source_color = vec3(.055,.075,.105);
uniform vec3 stripe : source_color = vec3(.10,.24,.36);
uniform vec3 suite_glow : source_color = vec3(1.0,.78,.50);
uniform vec3 window_low : source_color = vec3(1.0,.62,.36);
uniform vec3 window_high : source_color = vec3(.42,.58,.86);
uniform float glow = 1.0;
float hash(vec2 p) {
	vec3 p3 = fract(vec3(p.xyx) * 0.1031);
	p3 += dot(p3, p3.yzx + 33.33);
	return fract((p3.x + p3.y) * p3.z);
}
float band(float v, float lo, float hi, float aa) { return smoothstep(lo-aa,lo+aa,v)*(1.0-smoothstep(hi-aa,hi+aa,v)); }
void fragment() {
 vec2 m=UV;            // metres along, metres up from the ice
 float aa=max(fwidth(m.x)+fwidth(m.y),.01);
 float far=clamp(1.0-aa*3.0,0.0,1.0);
 // Upright panels 1.2 m wide with a shadow gap, or courses of block.
 float gap=band(fract(m.x/1.2)*1.2,0.0,.07,aa);
 float tone=.86+.28*hash(vec2(floor(m.x/1.2),floor(m.y/3.0)));
 vec2 bk=vec2(m.x/.8+.5*floor(mod(m.y/.4,2.0)),m.y/.4);
 float mortar=max(1.0-smoothstep(.02,.06,fract(bk.x)),1.0-smoothstep(.04,.12,fract(bk.y)))*far;
 vec3 col=mix(panel*(1.0-.28*mortar)*(.94+.12*hash(floor(bk))),panel*tone*(1.0-.55*gap),suites);
 // A painted band round a town rink.
 col=mix(col,stripe,band(m.y,9.2,10.1,aa)*(1.0-suites));
 vec3 light=vec3(0.0);
 // Suites: panes 3 m wide, most of them lit, warm at the back with people-height shade below.
 float cell=floor(m.x/3.0);
 float px=fract(m.x/3.0)*3.0;
 float pane=band(px,.14,2.86,aa)*band(m.y,10.0,11.9,aa)*suites;
 float mull=band(px,1.46,1.54,aa);
 float on=step(.22,hash(vec2(cell,5.0)));
 float inside=.35+.65*smoothstep(10.0,11.7,m.y);
 float seat=1.0-.55*band(fract(m.x*1.4+hash(vec2(cell,2.0))),.25,.75,.1)*band(m.y,10.0,10.7,.12);
 col=mix(col,vec3(.02,.025,.03),pane);
 light+=suite_glow*pane*(1.0-mull)*on*inside*seat*(.30+.25*hash(vec2(cell,9.0)));
 light+=suite_glow*band(m.y,9.80,9.86,aa)*suites*.35;
 // High windows: the sky outside, warmer low down.
 float wx=fract(m.x/4.0)*4.0;
 float win=band(wx,.30,3.70,aa)*band(m.y,14.6,17.8,aa)*windows;
 float bars=max(band(wx,1.96,2.04,aa),band(m.y,16.15,16.23,aa));
 vec3 outside=mix(window_low,window_high,smoothstep(14.4,17.9,m.y));
 col=mix(col,vec3(.03),win);
 light+=outside*win*(1.0-bars)*1.15;
 ALBEDO=col;
 EMISSION=light*glow;
 ROUGHNESS=mix(.88,.25,max(pane,win));
 SPECULAR=.3;
}

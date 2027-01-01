shader_type spatial;
// The server towers of AI on Ice (scripts/venue_ai.gd): stacked units with vents, handles and rows of
// small status lights that breathe slowly, each in its own time. Nothing here flashes.
uniform vec3 body : source_color = vec3(.035,.045,.075);
uniform vec3 light_a : source_color = vec3(.20,.94,1.0);
uniform vec3 light_b : source_color = vec3(.70,.36,1.0);
uniform vec3 light_c : source_color = vec3(1.0,.80,.38);
varying vec3 lp;
varying vec3 size;
varying vec3 ln;
varying float own;
void vertex() {
 size=vec3(length(MODEL_MATRIX[0].xyz),length(MODEL_MATRIX[1].xyz),length(MODEL_MATRIX[2].xyz));
 lp=(VERTEX+.5)*size;
 ln=NORMAL;
 own=fract(MODEL_MATRIX[3].x*.371+MODEL_MATRIX[3].z*.713);
}
float hash(vec2 p) {
	vec3 p3 = fract(vec3(p.xyx) * 0.1031);
	p3 += dot(p3, p3.yzx + 33.33);
	return fract((p3.x + p3.y) * p3.z);
}
void fragment() {
 bool front=abs(ln.z)>.5;
 vec2 m=front?lp.xy:vec2(lp.z,lp.y);
 float wide=front?size.x:size.z;
 float unit=floor(m.y/.72),y=fract(m.y/.72)*.72;
 float px=max(fwidth(m.x)+fwidth(m.y),.004);
 float near=clamp(1.3-px*9.0,0.0,1.0);
 float kind=hash(vec2(unit,own*91.0));
 float gap=1.0-smoothstep(.02,.05+px,y);
 float vent=step(.45,kind)*smoothstep(.35,.65,abs(fract(m.x/.11)-.5)*2.0)*near;
 float rail=1.0-smoothstep(.12,.14+px,min(m.x,wide-m.x));
 vec3 col=body*(.8+.7*kind)*(1.0-.75*gap)*(1.0-.45*vent)+body*rail*1.6;
 vec3 glow=vec3(0.0);
 if(front) {
  vec2 cell=vec2(floor(m.x/.17),unit);
  vec2 f=vec2(fract(m.x/.17)-.5,(y-.18)/.17);
  float dot_=1.0-smoothstep(.14,.24+px*2.0,length(f));
  float h=hash(cell+own*53.0);
  float breathe=.35+.65*(.5+.5*sin(TIME*(.25+.6*h)+h*40.0));
  vec3 tone=h<.55?light_a:(h<.86?light_b:light_c);
  float lit=step(.46,hash(cell*1.7+own*17.0))*step(kind,.72)*step(.2,m.x)*step(m.x,wide-.2);
  glow=tone*dot_*lit*breathe*1.5;
  // Far off, the rows melt into a faint band and don't sparkle.
  glow=mix(tone*lit*.10,glow,clamp(1.2-px*7.0,0.0,1.0));
  // A lit seam up each side.
  glow+=mix(light_a,light_b,own)*(1.0-smoothstep(.03,.05+px,abs(m.x-.08)))*.55;
 }
 ALBEDO=col; EMISSION=glow;
 ROUGHNESS=.38; METALLIC=.35; SPECULAR=.5;
}

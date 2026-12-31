shader_type spatial;
// The stage screen of AI on Ice: a small network whose nodes pass slow pulses from layer to layer,
// over a drifting wave. UV is 0..1; the screen is about 2.1 times as wide as it is tall.
render_mode unshaded;
uniform float glow = 1.0;
const float WIDE = 2.1;
float hash(vec2 p) {
	vec3 p3 = fract(vec3(p.xyx) * 0.1031);
	p3 += dot(p3, p3.yzx + 33.33);
	return fract((p3.x + p3.y) * p3.z);
}
vec2 node_at(float layer, float k) {
 return vec2(.20+layer*.425,.14+k*.18+.03*sin(TIME*.35+layer*2.0+k*1.7));
}
float seg(vec2 p, vec2 a, vec2 b, out float t) {
 vec2 d=b-a; t=clamp(dot(p-a,d)/dot(d,d),0.0,1.0); return length(p-a-d*t);
}
void fragment() {
 vec2 p=vec2(UV.x*WIDE,1.0-UV.y);
 float px=max(fwidth(p.x),.0008);
 vec3 cyan=vec3(.16,.86,1.0),violet=vec3(.62,.30,1.0),gold=vec3(1.0,.76,.34);
 vec3 col=mix(vec3(.010,.018,.060),vec3(.050,.022,.110),p.y);
 for(int w=0;w<3;w++) {
  float fw=float(w);
  float y=.5+.17*sin(p.x*(2.2+fw*.7)+TIME*(.22+.07*fw)+fw*2.1)+.05*sin(p.x*6.0-TIME*.3+fw);
  col+=mix(cyan,violet,fw*.5)*.035/(.045+abs(p.y-y)*3.2);
 }
 float layer=floor((p.x-.20)/.425);
 if(layer>=0.0&&layer<4.0) {
  for(int i=0;i<5;i++) for(int j=0;j<5;j++) {
   float h=hash(vec2(float(i)+layer*7.0,float(j)*3.0));
   if(h<.42) continue;
   float t; float d=seg(p,node_at(layer,float(i)),node_at(layer+1.0,float(j)),t);
   float line=1.0-smoothstep(.0012,.0022+px*1.5,d);
   float pulse=exp(-pow((t-fract(TIME*.16+h*5.0))*9.0,2.0));
   col+=mix(cyan,violet,t)*line*(.12+.95*pulse);
  }
 }
 float near=clamp(floor((p.x-.20)/.425+.5),0.0,4.0);
 for(int k=0;k<5;k++) {
  float d=length(p-node_at(near,float(k)));
  vec3 tone=mix(cyan,gold,step(3.5,near));
  col+=tone*((1.0-smoothstep(.017,.020+px,d))*1.1+.0009/(d*d+.0012));
 }
 vec2 cellp=fract(UV*vec2(420.0,200.0));
 float fine=clamp(1.0-fwidth(UV.x)*420.0*1.4,0.0,1.0);
 col*=1.0-.35*fine*max(step(.8,cellp.x),step(.8,cellp.y));
 float frame=step(.006,UV.x)*step(UV.x,.994)*step(.012,UV.y)*step(UV.y,.988);
 ALBEDO=col*frame*glow;
}

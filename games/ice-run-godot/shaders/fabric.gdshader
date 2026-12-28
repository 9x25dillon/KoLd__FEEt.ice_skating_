shader_type spatial;
render_mode cull_disabled;
uniform vec4 tint : source_color = vec4(.05,.12,.19,1.0);
uniform bool is_skirt = false;
uniform bool is_sleeve = false;
uniform float motion = 0.0;
varying vec3 fabric_pos;
varying float skirt_wave;
void vertex() {
 fabric_pos=VERTEX;
 skirt_wave=0.0;
 if(is_skirt) {
  float hem=1.0-smoothstep(.73,.96,VERTEX.y);
  float phase=TIME*6.0+VERTEX.x*19.0+VERTEX.z*12.0;
  float flutter=sin(phase)*.008*hem*motion;
  VERTEX.x+=flutter; VERTEX.z+=flutter*.65;
  skirt_wave=cos(phase)*hem*motion;
 }
}
// game/atelier.ts: 0 satin (every preset, the values below unchanged), 1 velvet, 2 lycra, 3 mesh, 4 sequin.
uniform int fabric = 0;
// 0..1 of the cells that carry a crystal. Presets have none.
uniform float crystals = 0.0;
uniform vec4 crystal_tint : source_color = vec4(.91,.8,.63,1.0);
float hash3(vec3 p) {
	p = fract(p * 0.1031);
	p += dot(p, p.zyx + 31.32);
	return fract((p.x + p.y) * p.z);
}
void fragment() {
 // The weave fades out before it is finer than a pixel, or it shimmers into stripes.
 float footprint=fwidth(fabric_pos.x)+fwidth(fabric_pos.y);
 float weave=sin(fabric_pos.x*1900.0)*sin(fabric_pos.y*1900.0)*(1.0-smoothstep(.0002,.001,footprint));
 vec3 n=normalize(NORMAL);
 vec3 v=normalize(VIEW);
 vec3 up=normalize((VIEW_MATRIX*vec4(0.0,1.0,0.0,0.0)).xyz);
 float ndv=clamp(abs(dot(n,v)),0.0,1.0);
 float grazing=pow(1.0-ndv,2.3);
 vec3 albedo=tint.rgb*(.98+weave*.02);
 // Satin, not latex: a soft anisotropic silk drape sheen along the vertical grain,
 // cool upward bounce light from the lit ice sheet below, and less glare under a skirt.
 float silk_band=pow(max(0.0,1.0-abs(dot(reflect(-v,n),up))),2.2);
 float ice_bounce=max(0.0,-dot(n,up))*(is_skirt ? .26 : .14);
 float rough=(is_sleeve ? .62 : is_skirt ? .56 : .44)+weave*.032-silk_band*.07;
 float spec=(is_skirt ? .26 : .37)+silk_band*.11;
 float rim=is_skirt ? .08 : .16;
 float rim_tint=.56;
 vec3 glow=vec3(0.0);
 if(fabric==0) {
  albedo*=1.0+silk_band*.065+grazing*.045;
  albedo+=mix(albedo,vec3(.78,.88,.98),.35)*ice_bounce*.42;
 } else if(fabric==1) {
  // Deep shadow-core velvet with plush, hue-preserving grazing sheen.
  float plush=pow(1.0-ndv,2.5);
  albedo=mix(albedo*.74,min(albedo*1.36+vec3(.045),vec3(1.0)),plush*.68);
  albedo+=mix(albedo,vec3(.70,.80,.92),.25)*ice_bounce*.28;
  rough=.89; spec=.12; rim=.72; rim_tint=.92;
 } else if(fabric==2) {
  // Competition stretch lycra: sleek highlight with crisp curvature falloff.
  albedo+=vec3(.76,.86,.96)*ice_bounce*.24;
  rough=.25+weave*.02; spec=.58; rim=.12; rim_tint=.48;
 } else if(fabric==3) {
  albedo*=.92; rough=.96; spec=.06; rim=.02;
 } else if(fabric==4) {
  // Discs about 3 mm across, each tipped its own way: view-dependent flashes during spins.
  vec3 disc=fabric_pos*330.0;
  vec3 dcell=floor(disc);
  float tip=hash3(dcell);
  float dot_=(1.0-smoothstep(.30,.44,length(fract(disc)-.5)))*(1.0-smoothstep(.002,.006,footprint));
  vec3 dfacet=normalize(n+vec3(fract(tip*71.3)-.5,fract(tip*39.7)-.5,fract(tip*13.1)-.5)*1.2);
  float flash=pow(max(dot(reflect(-v,dfacet),up),0.0),28.0);
  albedo*=mix(.88,1.16,tip*dot_);
  rough=.30; spec=.58+.32*tip*dot_; rim=.15;
  glow+=mix(tint.rgb,vec3(1.0),.55)*dot_*flash*1.4;
 }
 if(crystals>0.0) {
  // One cut Aurora Borealis stone per ~4.5 mm cell, on a share of cells; each facet tilted
  // its own way so stones flash with subtle prismatic spectral fire under arena fixtures.
  vec3 cell=floor(fabric_pos*220.0);
  float h=hash3(cell);
  float near=1.0-smoothstep(.002,.006,footprint);
  if(h<crystals*.35) {
   float gem=(1.0-smoothstep(.20,.32,length(fract(fabric_pos*220.0)-.5)))*near;
   vec3 facet=normalize(n+vec3(fract(h*91.7)-.5,fract(h*53.1)-.5,fract(h*17.3)-.5)*1.45);
   float glint=pow(max(dot(reflect(-v,facet),up),0.0),36.0);
   float prism=fract(h*19.3+dot(v,facet)*2.2)*6.283185;
   vec3 ab=vec3(.86+.24*sin(prism),.86+.24*sin(prism+2.094),.86+.24*sin(prism+4.188));
   vec3 stone=mix(crystal_tint.rgb,crystal_tint.rgb*ab,.45);
   albedo=mix(albedo,stone,gem*.58);
   rough=mix(rough,.05,gem);
   spec=mix(spec,.94,gem);
   glow+=stone*gem*glint*3.2;
  }
  // Too far for single stones: an even shimmer of the same tint.
  albedo=mix(albedo,crystal_tint.rgb,(1.0-near)*crystals*.14);
 }
 ALBEDO=albedo;
 METALLIC=0.0;
 ROUGHNESS=clamp(rough,.05,1.0);
 SPECULAR=spec;
 RIM=rim;
 RIM_TINT=rim_tint;
 EMISSION=glow;
 NORMAL_MAP=vec3(.5+skirt_wave*.18,.5+weave*.035,1.0);
 NORMAL_MAP_DEPTH=is_skirt ? .22 : .08;
}

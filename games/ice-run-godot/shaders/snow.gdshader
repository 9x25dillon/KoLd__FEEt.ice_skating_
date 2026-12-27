shader_type spatial;
// Snow on the frozen river's banks and the bank shovelled round its sheet (scripts/arena.gd
// add_river). Wind-packed and faintly blue in shade; on slopes too steep to hold it, the dark earth
// and stones of the bank show through; a few crystals catch the sun.
render_mode cull_disabled;
uniform vec3 snow_tint : source_color = vec3(.86,.89,.94);
uniform vec3 earth_tint : source_color = vec3(.17,.15,.13);
// 0 for shovelled snow, which is all snow however steep its sides.
uniform float earth_shows = 1.0;
varying vec3 wpos;
varying vec3 wnorm;
void vertex() {
 wpos=(MODEL_MATRIX*vec4(VERTEX,1.0)).xyz;
 wnorm=normalize((MODEL_MATRIX*vec4(NORMAL,0.0)).xyz);
}
float hash(vec2 p) {
	vec3 p3 = fract(vec3(p.xyx) * 0.1031);
	p3 += dot(p3, p3.yzx + 33.33);
	return fract((p3.x + p3.y) * p3.z);
}
float noise(vec2 p) {
 vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
}
float drift_h(vec2 p) {
 float warp=noise(p*.26+3.1)*3.6+noise(p*.72-1.4)*1.1;
 float sastrugi=pow(abs(sin(p.x*1.55+p.y*.58+warp)),4.5);
 float fine=pow(abs(sin(p.x*3.4+p.y*1.25+warp*1.7+5.2)),3.0)*.28;
 return sastrugi*.76+fine*.24;
}
void fragment() {
 vec2 p=wpos.xz;
 float n=noise(p*.7)*.55+noise(p*3.1)*.30+noise(p*13.0)*.15;
 float grit=noise(p*27.0+4.3);
 // Faces are wound either way; the ground's up is whichever way its normal points.
 float up=abs(wnorm.y);
 float bare=(1.0-smoothstep(.61,.81,up+(n-.5)*.24))*earth_shows;
 float damp_rim=smoothstep(.08,.38,bare)*(1.0-smoothstep(.45,.88,bare))*earth_shows;
 // Wind-carved sastrugi drifts: warm sunlit crests, cool glacier-blue shade inside troughs.
 float h=drift_h(p);
 float hx=drift_h(p+vec2(.16,0.0))-h;
 float hz=drift_h(p+vec2(0.0,.16))-h;
 float crest=smoothstep(.35,.88,h);
 vec3 shade_blue=snow_tint*vec3(.88,.94,1.06);
 vec3 warm_crest=snow_tint*vec3(1.03,1.02,1.0);
 vec3 col=mix(shade_blue,warm_crest,crest)*(.92+.08*n);
 // Dark bank loam, coarse stones and a damp frost-melt rim where earth meets snow.
 vec3 loam=earth_tint*(.62+.58*noise(p*5.0)+.18*(grit-.5));
 loam*=1.0-damp_rim*.26;
 col=mix(col,loam,bare);
 vec3 to_eye=normalize(CAMERA_POSITION_WORLD-wpos);
 float pixel=fwidth(p.x)+fwidth(p.y);
 float aa=min(1.0,.025/max(pixel,1e-4));
 // Anti-aliased two-scale diamond-dust glints with subtle icy blue/white crystal variation.
 vec2 g1=p*68.0+floor(to_eye.xz*8.5)*1.37;
 vec2 c1=floor(g1);
 float h1=hash(c1+2.1);
 float dot1=1.0-smoothstep(.08,.24,length(fract(g1)-(vec2(hash(c1+4.3),hash(c1+8.7))*.56+.22)));
 vec2 g2=p*125.0+floor(to_eye.xz*11.0)*2.11;
 vec2 c2=floor(g2);
 float h2=hash(c2+7.9);
 float dot2=1.0-smoothstep(.06,.20,length(fract(g2)-(vec2(hash(c2+1.9),hash(c2+5.5))*.58+.21)));
 float glint=(dot1*smoothstep(.978,.996,h1)+dot2*smoothstep(.982,.998,h2)*.68)*(1.0-bare)*aa;
 vec3 glint_col=mix(vec3(.82,.93,1.0),vec3(1.0,.99,.96),hash(c1+11.3));
 ALBEDO=col;
 // Wind-packed crests glaze slightly shinier; loose drift troughs stay powdery matte.
 float snow_rough=mix(.82,.58,crest)+.05*(grit-.5);
 ROUGHNESS=clamp(mix(snow_rough,mix(.94,.72,damp_rim),bare),.45,.97);
 SPECULAR=mix(mix(.30,.46,crest),.24,bare);
 EMISSION=glint_col*glint*.72;
 float nx=(hx*1.45+(noise(p*9.0)-.5)*.28)*(1.0-bare)+(noise(p*14.0)-.5)*.55*bare;
 float ny=(hz*1.45+(noise(p*9.0+5.0)-.5)*.28)*(1.0-bare)+(noise(p*14.0+7.0)-.5)*.55*bare;
 NORMAL_MAP=vec3(.5+clamp(nx,-.45,.45),.5+clamp(ny,-.45,.45),1.0);
 NORMAL_MAP_DEPTH=mix(.52,.65,bare);
 // Light goes into snow and comes back out a little bluer.
 SSS_STRENGTH=.16*(1.0-bare);
}

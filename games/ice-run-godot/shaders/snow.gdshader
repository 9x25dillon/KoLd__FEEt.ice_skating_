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
float hash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p) {
 vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
}
void fragment() {
 vec2 p=wpos.xz;
 float n=noise(p*.7)*.6+noise(p*3.1)*.3+noise(p*13.0)*.1;
 // Faces are wound either way; the ground's up is whichever way its normal points.
 float up=abs(wnorm.y);
 float bare=(1.0-smoothstep(.62,.8,up+(n-.5)*.22))*earth_shows;
 // Wind ripples: long low drifts across the snow.
 float ripple=pow(abs(sin(p.x*1.7+p.y*.6+noise(p*.3)*4.0)),6.0);
 vec3 col=snow_tint*(.93+.07*n)*(1.0-ripple*.04);
 col=mix(col,earth_tint*(.7+.6*noise(p*5.0)),bare);
 vec3 to_eye=normalize(CAMERA_POSITION_WORLD-wpos);
 float pixel=fwidth(p.x)+fwidth(p.y);
 float glint=step(.996,hash(floor(p*70.0)+floor(to_eye.xz*9.0)))*(1.0-bare)*min(1.0,.02/max(pixel,1e-4));
 ALBEDO=col;
 ROUGHNESS=mix(.74,.95,bare);
 SPECULAR=.32;
 EMISSION=vec3(glint)*.9;
 NORMAL_MAP=vec3(.5+(noise(p*9.0)-.5)*.35,.5+(noise(p*9.0+5.0)-.5)*.35,1.0);
 NORMAL_MAP_DEPTH=.45;
 // Light goes into snow and comes back out a little bluer.
 SSS_STRENGTH=.12;
}

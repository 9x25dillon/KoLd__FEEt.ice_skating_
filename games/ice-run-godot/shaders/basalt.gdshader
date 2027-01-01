shader_type spatial;
// Basalt columns round the Obsidian Caldera (scripts/venue_caldera.gd): matte broken stone with the
// cross joints that split real columns into drums, frost on level tops, and the lava's light low down.
uniform vec3 tint : source_color = vec3(.13,.14,.17);
uniform vec3 frost_tint : source_color = vec3(.62,.70,.80);
uniform vec3 ember_tint : source_color = vec3(1.0,.36,.10);
varying vec3 wpos;
varying vec3 wnorm;
varying float own;
void vertex() {
 wpos=(MODEL_MATRIX*vec4(VERTEX,1.0)).xyz;
 wnorm=normalize((MODEL_MATRIX*vec4(NORMAL,0.0)).xyz);
 own=fract(MODEL_MATRIX[3].x*.731+MODEL_MATRIX[3].z*.417);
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
void fragment() {
 float side=wpos.x*.71+wpos.z*.70;
 float grain=noise(vec2(side*2.2,wpos.y*.9))*.6+noise(vec2(side*7.0,wpos.y*5.0))*.4;
 float drum=1.1+own*.9;
 float v=wpos.y/drum+own*7.0+noise(vec2(side*1.3,own*9.0))*.16;
 float aa=max(fwidth(v),.004);
 float joint=(1.0-smoothstep(.03,.03+aa+.03,fract(v)))*clamp(1.0-aa*2.5,0.0,1.0);
 float up=smoothstep(.6,.85,wnorm.y);
 vec3 col=tint*(.62+.55*own)*(.70+.62*grain)*(.90+.2*hash(vec2(floor(v),own)));
 col*=1.0-.6*joint;
 float frost=up*smoothstep(.30,.62,grain+.18);
 col=mix(col,frost_tint,frost*.8);
 ALBEDO=col;
 EMISSION=ember_tint*exp(-max(wpos.y,0.0)/3.0)*.035*(1.0-up*.6)*(.5+grain);
 ROUGHNESS=mix(.80+.12*grain,.62,frost);
 SPECULAR=.28;
}

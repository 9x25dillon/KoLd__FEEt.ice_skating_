shader_type spatial;
// The ranges round the outdoor rinks (scripts/scenery.gd range_mesh): bare rock where the ground is
// too steep to hold snow, snow on ledges and shoulders, forest low down where a venue asks for it,
// and haze lying in the valley. Everything is by world position: the meshes have no UVs.
render_mode cull_disabled;
uniform vec3 rock_dark : source_color = vec3(.10,.11,.14);
uniform vec3 rock_light : source_color = vec3(.30,.31,.35);
uniform vec3 snow_tint : source_color = vec3(.86,.90,.96);
uniform vec3 forest_tint : source_color = vec3(.05,.10,.08);
uniform vec3 haze_tint : source_color = vec3(.5,.6,.7);
uniform float haze = 0.4;        // how thick the valley haze is at the foot
uniform float haze_top = 34.0;   // metres up at which it has thinned out
uniform float snow_line = 0.0;   // metres; below it the snow gives out
uniform float forest_top = 0.0;  // metres; 0 = no trees
uniform float snow_hold = 0.0;   // more of the steep ground keeps its snow
uniform float self_light = 0.0;  // snow under a night sky is never quite black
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
float tri(vec3 p, vec3 w) { return noise(p.yz)*w.x+noise(p.xz)*w.y+noise(p.xy)*w.z; }
float crag(vec3 p, vec3 w) { return tri(p*vec3(.32,.12,.32),w)*.6+tri(p*vec3(.9,.45,.9),w)*.4; }
void fragment() {
 vec3 n=wnorm*sign(wnorm.y+1e-5);
 vec3 w=pow(abs(n),vec3(3.0)); w/=w.x+w.y+w.z;
 float c=crag(wpos,w);
 float e=.9;
 vec3 g=vec3(crag(wpos+vec3(e,0,0),w)-c,crag(wpos+vec3(0,e,0),w)-c,crag(wpos+vec3(0,0,e),w)-c);
 vec3 bumped=normalize(n-g*1.5);
 float fine=tri(wpos*1.7,w);
 // Beds of rock dip across the faces.
 float beds=noise(vec2(wpos.y*.55+wpos.x*.07+wpos.z*.05+c*3.0,3.0));
 vec3 rock=mix(rock_dark,rock_light,clamp(c*.75+beds*.45-.12,0.0,1.0))*(.86+.28*fine);
 float hold=bumped.y+(c-.5)*.24+(fine-.5)*.12;
 float snow=smoothstep(.54,.72,hold+snow_hold)*smoothstep(snow_line-6.0,snow_line+8.0,wpos.y+(c-.5)*14.0);
 vec3 col=mix(rock,snow_tint*(.93+.09*fine),snow);
 float wood=(1.0-smoothstep(forest_top*.55,forest_top+.01,wpos.y+(c-.5)*10.0))*step(.5,forest_top)*smoothstep(.34,.52,noise(wpos.xz*.09)+(fine-.5)*.3);
 // Tree crowns, seen from far off: dark, with snow between them.
 col=mix(col,forest_tint*(.6+.8*noise(wpos.xz*1.3+wpos.y*.7)),wood*.9);
 snow*=1.0-wood;
 float mist=haze*(1.0-smoothstep(0.0,haze_top,wpos.y+(noise(wpos.xz*.035)-.5)*12.0));
 ALBEDO=mix(col,haze_tint*.35,mist);
 EMISSION=haze_tint*mist*.42+snow_tint*snow*self_light*(1.0-mist);
 ROUGHNESS=mix(.93,.74,snow);
 SPECULAR=.25;
 NORMAL=normalize((VIEW_MATRIX*vec4(bumped,0.0)).xyz);
}

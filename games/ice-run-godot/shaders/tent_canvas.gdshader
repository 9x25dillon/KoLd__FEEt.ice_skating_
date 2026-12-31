shader_type spatial;
// The Big Top's canvas (scripts/venue_circus.gd): striped panels carried in the vertex colour, each
// sagging between its seams, darker up in the peak where the ring's light gives out.
render_mode cull_disabled;
uniform float panels = 36.0;
varying vec3 wpos;
void vertex() { wpos=(MODEL_MATRIX*vec4(VERTEX,1.0)).xyz; }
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
 float a=atan(wpos.z,wpos.x)/6.2831853*panels;
 float r=length(wpos.xz);
 float across=abs(fract(a)-.5)*2.0;          // 0 mid-panel, 1 at a seam
 float seam=smoothstep(.965,.99,across);
 float sag=1.0-.26*across*across;
 float folds=noise(vec2(a*5.0,wpos.y*.20+r*.05));
 float weave=noise(vec2(a*60.0,(wpos.y+r)*6.0));
 float peak=smoothstep(14.0,39.0,wpos.y);
 float hem=1.0-smoothstep(0.0,.35,abs(wpos.y-15.0));
 float foot=smoothstep(0.0,7.0,wpos.y);
 vec3 col=COLOR.rgb*sag*(.80+.28*folds)*(.95+.08*weave);
 col*=mix(1.0,.22,peak)*mix(.55,1.0,foot);
 col*=1.0-.45*seam;
 col=mix(col,vec3(.55,.36,.10),hem*.8);
 ALBEDO=col;
 ROUGHNESS=.88;
 SPECULAR=.18;
}

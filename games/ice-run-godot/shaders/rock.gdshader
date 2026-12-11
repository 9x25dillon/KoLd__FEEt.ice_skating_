shader_type spatial;
// Granite boulders on the frozen river (scripts/arena.gd add_river): grey with dark and pale grains,
// lichen in patches, snow lying where the top is flat enough to hold it, and white rime where the
// rock meets the ice. Triplanar, from world position: the meshes are lumpy spheres with no UVs.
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
float tri(vec3 p, vec3 w) { return noise(p.yz)*w.x+noise(p.xz)*w.y+noise(p.xy)*w.z; }
void fragment() {
 vec3 w=pow(abs(wnorm),vec3(4.0)); w/=w.x+w.y+w.z;
 float g=tri(wpos*2.6,w)*.5+tri(wpos*9.0,w)*.3+tri(wpos*31.0,w)*.2;
 vec3 col=mix(vec3(.25,.245,.24),vec3(.47,.455,.43),g);
 // Granite's grains: dark mica and pale feldspar, a few millimetres each.
 col=mix(col,vec3(.08,.08,.09),step(.8,tri(wpos*70.0,w))*.55);
 col=mix(col,vec3(.70,.67,.62),step(.86,tri(wpos*55.0+3.0,w))*.45);
 // Lichen, crusted in patches: grey-green and a little rust.
 float lichen=smoothstep(.58,.68,tri(wpos*1.1+7.0,w))*smoothstep(.15,.5,wpos.y);
 col=mix(col,mix(vec3(.42,.44,.33),vec3(.50,.36,.20),step(.6,tri(wpos*4.0,w))),lichen*.6);
 // Snow where the top is flat enough to hold it, thinning toward the edges.
 float snow=smoothstep(.5,.78,wnorm.y+(tri(wpos*3.5,w)-.5)*.35)*smoothstep(.1,.4,wpos.y);
 // Rime: the frost the river breathes onto the rock just above the ice.
 float rime=(1.0-smoothstep(.0,.22,wpos.y+(tri(wpos*6.0,w)-.5)*.12))*.75;
 col=mix(col,vec3(.86,.89,.93),max(snow,rime));
 ALBEDO=col;
 ROUGHNESS=mix(.84,.9,snow);
 SPECULAR=.35;
}

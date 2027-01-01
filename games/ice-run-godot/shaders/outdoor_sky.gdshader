shader_type sky;
// The sky over the outdoor rinks: a gradient, thin cloud, a sun or moon, and stars. It does not
// move, so its reflection map is drawn once; stars are left out of that map, where they would only
// speckle the ice.
uniform vec3 top : source_color = vec3(.02,.03,.08);
uniform vec3 middle : source_color = vec3(.05,.08,.18);
uniform vec3 horizon : source_color = vec3(.12,.18,.30);
uniform vec3 ground : source_color = vec3(.03,.04,.07);
uniform vec3 ground_low : source_color = vec3(.02,.025,.045);
uniform vec3 disc_tint : source_color = vec3(.92,.95,1.0);
uniform vec3 disc_dir = vec3(.4,.4,-.8);
uniform float disc_size = .03;       // radians
uniform float disc_light = 1.4;
uniform float disc_halo = .35;
uniform float moon = 1.0;            // 1 gives the disc a moon's seas
uniform vec3 cloud_tint : source_color = vec3(.8,.85,.95);
uniform float cloud = .3;
uniform float stars = 1.0;
float hash(vec2 p) {
	vec3 p3 = fract(vec3(p.xyx) * 0.1031);
	p3 += dot(p3, p3.yzx + 33.33);
	return fract((p3.x + p3.y) * p3.z);
}
float noise(vec2 p) {
 vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
}
float fbm(vec2 p) { return noise(p)*.5+noise(p*2.1+3.7)*.27+noise(p*4.3+9.1)*.15+noise(p*8.7+1.3)*.08; }
// One star at most per cell of a cube face, so none stretch toward a pole.
vec3 star_field(vec3 d, float cells, float rarity) {
 vec3 a=abs(d); vec2 uv; float face;
 if(a.x>=a.y&&a.x>=a.z){ uv=d.yz/a.x; face=d.x>0.0?1.0:2.0; }
 else if(a.y>=a.z){ uv=d.xz/a.y; face=d.y>0.0?3.0:4.0; }
 else { uv=d.xy/a.z; face=d.z>0.0?5.0:6.0; }
 vec2 g=uv*cells; vec2 c=floor(g)+face*71.0;
 float h=hash(c);
 vec2 at=vec2(hash(c+5.3),hash(c+11.9))*.6+.2;
 float r=length(fract(g)-at);
 float mag=pow(hash(c+17.1),3.0);
 vec3 tint=mix(vec3(.72,.82,1.0),vec3(1.0,.88,.72),hash(c+23.7));
 return tint*step(rarity,h)*smoothstep(.09+.07*mag,.0,r)*(.35+2.2*mag);
}
void sky() {
 vec3 d=EYEDIR;
 float up=max(d.y,0.0);
 vec3 col=mix(horizon,middle,smoothstep(0.0,.24,up));
 col=mix(col,top,smoothstep(.16,.78,up));
 vec3 dd=normalize(disc_dir);
 float along=clamp(dot(d,dd),-1.0,1.0);
 float ang=acos(along);
 col+=disc_tint*disc_halo*(pow(max(along,0.0),220.0)*.55+pow(max(along,0.0),18.0)*.16);
 // Thin cloud on a flat layer overhead, drawn out along the wind and fading at the horizon.
 vec2 q=d.xz/(up+.16);
 float cl=fbm(q*vec2(.75,1.9)+fbm(q*.6)*1.3);
 cl=smoothstep(.46,.86,cl)*smoothstep(.02,.22,up)*cloud;
 if(stars>0.0&&!AT_CUBEMAP_PASS&&d.y>0.0) {
  vec3 band_axis=normalize(vec3(.45,.55,.70));
  float band=exp(-pow(dot(d,band_axis)*3.4,2.0));
  float dust=fbm(q*2.6+4.0);
  vec3 s=star_field(d,95.0,.93)+star_field(d,210.0,.90-.14*band)*.42;
  col+=(s+vec3(.42,.50,.72)*band*dust*.09)*stars*smoothstep(.02,.20,up)*(1.0-cl);
 }
 float disc=1.0-smoothstep(disc_size*.96,disc_size*1.04,ang);
 float seas=mix(1.0,.72+.36*smoothstep(.35,.62,fbm(d.xy*62.0)),moon);
 col=mix(col,disc_tint*disc_light*seas,disc*(1.0-cl*.7));
 col=mix(col,cloud_tint*(.75+.5*pow(max(along,0.0),6.0)),cl);
 if(d.y<0.0) col=mix(mix(horizon,ground,smoothstep(0.0,.12,-d.y)),ground_low,smoothstep(.12,.6,-d.y));
 COLOR=col;
}

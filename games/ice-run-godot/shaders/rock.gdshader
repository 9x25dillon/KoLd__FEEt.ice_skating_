shader_type spatial;
// Granite boulders on the frozen river (scripts/arena.gd add_river): grey with dark and pale grains,
// lichen in patches, snow lying where the top is flat enough to hold it, and white rime where the
// rock meets the ice. Triplanar, from world position: the meshes are lumpy spheres with no UVs.
// How level a face must be to hold snow. The tarn's split crags show more bare rock.
uniform float snow_level = 0.0;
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
float rock_h(vec3 p, vec3 w) {
 float macro=tri(p*2.6,w)*.55+tri(p*8.8,w)*.30+tri(p*26.0,w)*.15;
 float seam=abs(tri(p*1.9+4.7,w)-.5)*2.0;
 float crack=1.0-smoothstep(.02,.16,seam);
 return macro-crack*.32;
}
void fragment() {
 vec3 w=pow(abs(wnorm),vec3(4.0)); w/=w.x+w.y+w.z;
 float g=tri(wpos*2.6,w)*.5+tri(wpos*9.0,w)*.3+tri(wpos*31.0,w)*.2;
 // Fractures & crevice AO: darker iron-stained seams along weathered granite planes.
 float seam=abs(tri(wpos*1.9+4.7,w)-.5)*2.0;
 float crevice=1.0-smoothstep(.02,.18,seam);
 vec3 col=mix(vec3(.24,.235,.23),vec3(.48,.46,.43),g);
 col*=1.0-crevice*.34;
 // Granite mineral grains: feathered dark biotite mica (glossy flecks) and pale feldspar/quartz.
 float mica=smoothstep(.74,.86,tri(wpos*72.0,w));
 float feldspar=smoothstep(.80,.92,tri(wpos*54.0+3.0,w));
 col=mix(col,vec3(.07,.075,.085),mica*.62);
 col=mix(col,vec3(.72,.69,.64),feldspar*.48);
 // Lichen crusted in feathered organic colonies: grey-green sage and weathered rust.
 float lichen=smoothstep(.55,.70,tri(wpos*1.15+7.0,w))*smoothstep(.15,.48,wpos.y);
 float rust_mix=smoothstep(.48,.68,tri(wpos*4.2+2.3,w));
 col=mix(col,mix(vec3(.40,.43,.32),vec3(.52,.37,.22),rust_mix),lichen*.62);
 // Wet splash darkening where boulders meet the frozen river/tarn ice just beneath the rime.
 float wet=1.0-smoothstep(.0,.28,wpos.y+(tri(wpos*5.0,w)-.5)*.08);
 col*=1.0-wet*.34;
 // Snow cap where the top holds it, with a faint cool subsurface edge shadow into bare rock.
 float snow_raw=wnorm.y-snow_level+(tri(wpos*3.5,w)-.5)*.35;
 float snow=smoothstep(.48,.76,snow_raw)*smoothstep(.1,.4,wpos.y);
 float snow_lip=smoothstep(.36,.50,snow_raw)*(1.0-snow)*smoothstep(.1,.4,wpos.y);
 col=mix(col,col*vec3(.78,.84,.94),snow_lip*.35);
 // Rime: white frost the river breathes onto the rock right above the ice line.
 float rime=(1.0-smoothstep(.0,.20,wpos.y+(tri(wpos*6.0,w)-.5)*.11))*.78;
 float frost_mask=max(snow,rime);
 col=mix(col,mix(vec3(.82,.87,.94),vec3(.90,.92,.95),frost_mask),frost_mask);
 // Procedural granite bump normal from triplanar height field (attenuated under snow cap).
 float e=.035;
 float h0=rock_h(wpos,w);
 vec3 grad=vec3(rock_h(wpos+vec3(e,0,0),w)-h0,rock_h(wpos+vec3(0,e,0),w)-h0,rock_h(wpos+vec3(0,0,e),w)-h0);
 float bump_scale=mix(.65,.18,snow);
 vec3 grad_view=mat3(VIEW_MATRIX)*grad;
 NORMAL=normalize(NORMAL-grad_view*bump_scale/e*.025);
 ALBEDO=col;
 float rock_rough=clamp(.85-mica*.34-crevice*.06+lichen*.08,.36,.96);
 rock_rough=mix(rock_rough,.28,wet*(1.0-rime*.7));
 ROUGHNESS=mix(rock_rough,.86,snow);
 SPECULAR=mix(mix(.36,.58,mica),mix(.52,.32,snow),max(snow,wet*.65));
}

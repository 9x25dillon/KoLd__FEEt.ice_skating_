shader_type spatial;
render_mode cull_back, specular_disabled;
uniform sampler2D mirror : source_color, filter_linear, repeat_disable;
uniform sampler2D wear_map : filter_linear, repeat_disable;
uniform float mirror_strength = 0.0;
uniform float roof_strength = 1.0;
uniform float wear_strength = 0.0;
uniform vec3 fixture_tint : source_color = vec3(.72,.84,.95);
uniform float outdoor_mode = 0.0;
uniform float string_light_strength = 0.0;
uniform vec3 string_light_tint : source_color = vec3(1.0,.84,.60);
uniform float wash_strength = 0.0;
uniform vec3 wash_tint : source_color = vec3(.35,.52,1.0);
// What the ice mirrors where the live view has nothing: the dark stands, glass and roof indoors,
// the night sky outdoors. At a glance the sheet is mostly mirror, so far ice takes this colour.
uniform vec3 surround_tint : source_color = vec3(.09,.13,.19);
// Warm-up tracings: other skaters' blade arcs, left in the sheet before the skate. 0 is clean ice.
uniform float tracing_strength = 1.0;
varying vec3 world;
void vertex() { world=(MODEL_MATRIX*vec4(VERTEX,1.0)).xyz; }
float hash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p) {
 vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
}
void fragment() {
 vec2 p=world.xz;
 vec2 q=abs(p)-vec2(19.0);
 float rink_sdf=length(max(q,vec2(0)))+min(max(q.x,q.y),0.0);
 if(rink_sdf>9.0) discard;
 float cloud=noise(p*.22)*.65+noise(p*1.4)*.25+noise(p*8.0)*.1;
 float grain=hash(floor(p*270.0));
 float grooming=pow(abs(sin(p.x*3.2+p.y*.018)),75.0);
 float scratches=pow(noise(p*vec2(180.0,2.0)),18.0);
 // A resurfaced sheet is one even colour. Large soft clouds here read as stains from the
 // high camera, so they only just tint it; the light and the blade work do the rest.
 vec3 base=mix(vec3(.48,.63,.70),vec3(.83,.90,.91),.645+(cloud-.5)*.05);
 // Snell refraction through a ~3.2 cm translucent ice sheet (n = 1.31): painted lines
 // lie on the concrete slab beneath and shift with real camera-angle parallax.
 vec3 to_eye=normalize(CAMERA_POSITION_WORLD-world);
 float view_cos=max(to_eye.y,.22);
 vec2 p_paint=p-to_eye.xz*(.032/view_cos)/1.31;
 float ice_clarity=exp(-(.032/view_cos)*.55);
 // Lines keep at least a pixel's width, or far off they break up into dots.
 float pixel=fwidth(p.x)+fwidth(p.y);
 float center=(1.0-smoothstep(.018,.045+pixel,abs(p_paint.y)))*min(1.0,.06/pixel);
 float circle=(1.0-smoothstep(.025,.065+pixel,abs(length(p_paint)-5.0)))*min(1.0,.09/pixel);
 float medallion=1.0-smoothstep(2.8,2.83,length(p_paint));
 float diamond=(1.0-smoothstep(.018,.065+pixel,abs(abs(p_paint.x)+abs(p_paint.y)-1.9)))*min(1.0,.09/pixel);
 // The markings are painted under the ice: blue, and slightly veiled through the slab.
 base*=vec3(1.2,1.3,1.36);
 vec3 paint=vec3(.10,.27,.46);
 base=mix(base,paint,max(center*.5,circle*.72)*ice_clarity);
 base=mix(base,vec3(.42,.58,.72),medallion*.34*ice_clarity);
 base=mix(base,paint,diamond*.8*ice_clarity);
 // The resurfacer's passes: long overlapping bands, a machine's width apart, that
 // read at any distance and catch the light slightly differently.
 float pass_x=p.x/2.4+noise(vec2(p.y*.05,3.0))*.35;
 float band=abs(fract(pass_x)-.5)*2.0;
 float wet_band=smoothstep(.15,.85,band);
 base*=.975+.05*wet_band+(hash(vec2(floor(pass_x),7.0))-.5)*.035;
 // Skated ice is not clean: older blade work and worn patches softly frost the sheen.
 float worn=noise(p*.55+11.0)*.6+noise(p*2.3)*.4;
 float scuff=smoothstep(.45,.85,worn);
 base=mix(base,vec3(.88,.93,.96),scuff*.055);
 base*=1.0-scuff*.022;
 // Warm-up tracings: other skaters' blade arcs, white where the edge frosted the sheet. Two arcs
 // per 7 m cell, 2.5 to 8 m radius, each a part-circle that tapers in and out like a real edge.
 float traced=0.0;
 vec2 cell=floor(p/7.0);
 for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++) for(int k=0;k<2;k++){
  vec2 c=cell+vec2(float(i),float(j))+float(k)*31.7;
  vec2 d=p-(cell+vec2(float(i),float(j))+vec2(hash(c),hash(c+4.3)))*7.0;
  float ring=abs(length(d)-(2.5+hash(c+9.1)*5.5));
  float span=1.0+hash(c+2.7)*2.4;
  float along=mod(atan(d.y,d.x)-hash(c+6.5)*6.2832,6.2832);
  float on=smoothstep(0.0,.3,along)*(1.0-smoothstep(span-.3,span,along))*(.45+.55*hash(c+1.9));
  traced=max(traced,(1.0-smoothstep(.006,.012+pixel*.5,ring))*on*min(1.0,.04/pixel));
 }
 traced*=tracing_strength;
 base=mix(base,vec3(1.0),traced*.85);
 // Ice is a dielectric, n = 1.31: F0 .018, nearly nothing from above, a mirror
 // at a glance. The arena has rows of fixtures, not a sun, so its lights take no
 // direct highlight here; the ice shows the reflected roof grid instead, found
 // by following the view's reflection up to it, so it moves with the camera.
 float fresnel=.018+.982*pow(1.0-clamp(to_eye.y,0.0,1.0),5.0);
 vec3 wavy=normalize(vec3((noise(p*.9)-.5)*.012,1.0,(noise(p*.9+7.0)-.5)*.012));
 vec3 up_ray=reflect(-to_eye,wavy);
 vec2 roof=p+up_ray.xz*(14.0/max(up_ray.y,.03));
 vec2 grid=abs(mod(roof+vec2(6.0,8.0),vec2(12.0,16.0))-vec2(6.0,8.0));
 // Fades out before the roof's edge: a hard limit here draws a straight line on the ice.
 float fixture=exp(-pow(grid.x/3.4,2.0)-pow(grid.y/2.4,2.0))*(1.0-smoothstep(24.0,46.0,max(abs(roof.x),abs(roof.y))));
 // Venue-specific reflections: indoor roof banks, gala/broadcast colour washes, or outdoor sky & string lights.
 vec3 roof_reflect=fixture_tint*fixture*fresnel*.56*roof_strength*(1.0-scuff*.22);
 float wash_pool=exp(-dot(p*.065,p*.065))*(.62+.38*sin(p.x*.18+p.y*.14));
 vec3 wash_reflect=wash_tint*wash_pool*fresnel*wash_strength*.34;
 float dist_boards=max(0.0,9.0-rink_sdf);
 float bulb_wave=.68+.32*cos(p.x*1.05)*cos(p.y*1.05);
 vec3 rim_lights=string_light_tint*exp(-dist_boards*.22)*bulb_wave*fresnel*string_light_strength*.46;
 vec3 night_sky=vec3(.18,.26,.42)*fresnel*outdoor_mode*.22;
 // Fine crystalline ice sparkle catching overhead light at grazing angles.
 float micro=pow(hash(floor(p*115.0+floor(to_eye.xz*16.0))),36.0)*fresnel*(.35*roof_strength+.45*string_light_strength+.25*wash_strength);
 // The skater's own reflection: weighted Gaussian vertical blur so blades read crisp on contact
 // while deeper reflected limbs frost smoothly into the sheet.
 vec2 uv=vec2(SCREEN_UV.x,1.0-SCREEN_UV.y)+(vec2(noise(p*17.0),noise(p*17.0+3.0))-.5)*.0032;
 float spread=.0045*(1.0+scuff*.45);
 vec4 held=texture(mirror,uv)*.32;
 held+=(texture(mirror,uv+vec2(0.0,spread))+texture(mirror,uv-vec2(0.0,spread)))*.22;
 held+=(texture(mirror,uv+vec2(0.0,spread*2.2))+texture(mirror,uv-vec2(0.0,spread*2.2)))*.12;
 // Real-time skated frost wear accumulation map: heavy carves, spins and landings chew fresh ice into matte snow.
 vec2 wear_uv=clamp((p+vec2(28.0))/56.0,vec2(0.0),vec2(1.0));
 float skate_wear=texture(wear_map,wear_uv).r*wear_strength;
 float frost_sparkle=step(.965,hash(floor(p*190.0)))*skate_wear*.22;
 float total_scuff=clamp(scuff+skate_wear*.95+traced*.6,0.0,1.0);
 float mirrored=clamp(fresnel*(1.05-total_scuff*.36)+.035,0.0,.44)*mirror_strength*held.a*(1.0-skate_wear*.55);
 // Where the live mirror holds nothing (it shows only the skater and the boards), the ice still
 // mirrors the dark stands and roof at a glance: the darker band toward the boards in every photo.
 vec3 surround=mix(surround_tint,vec3(.05,.08,.16),outdoor_mode);
 // Only at a real glance (past about 75 degrees): nearer ice stays the lit white sheet. Only solid
 // things in the live mirror (skater, boards) stand in for it; the glass (alpha .42 at most) is
 // see-through, and its glints left pale discs on the ice.
 float glance=smoothstep(.1,.45,fresnel)*.5*(1.0-smoothstep(.45,.9,held.a)*mirror_strength)*(1.0-skate_wear*.55)*(1.0-traced*.5);
 // A freshly resurfaced sheet photographs near white and neutral, not pale blue.
 vec3 clean_albedo=min(base*vec3(1.08,1.0,.97)+grooming*.022-scratches*.068+grain*.01,vec3(.98))*.94;
 vec3 worn_albedo=mix(clean_albedo,vec3(.88,.93,.96),skate_wear*.44)+vec3(frost_sparkle);
 ALBEDO=worn_albedo*(1.0-mirrored)*(1.0-glance);
 EMISSION=roof_reflect*(1.0-skate_wear*.35)+wash_reflect+rim_lights+night_sky+vec3(micro*.65)+held.rgb*mirrored+surround*glance;
 METALLIC=0.0;
 ROUGHNESS=clamp(.115+(1.0-wet_band)*.045+cloud*.05+scratches*.1+scuff*.075+skate_wear*.34+traced*.25,0.06,.78);
 SPECULAR=.36*(1.0-skate_wear*.42);
 NORMAL_MAP=vec3(.5+(noise(p*24.0)-.5)*(.026+skate_wear*.06),.5+(grain-.5)*(.022+skate_wear*.07),1.0);
 NORMAL_MAP_DEPTH=.16+skate_wear*.24;
}

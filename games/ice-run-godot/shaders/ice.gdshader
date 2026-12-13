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
// The frozen river (game/venues.ts "frozen-river", scripts/arena.gd add_river): clear black ice over
// a stony bed river_depth below at mid-river, shallowing to the shores; a boulder (an ellipsoid,
// arena.gd boulder_shape) standing up through it; snow lying on the ice beyond the shovelled sheet.
uniform float river_mode = 0.0;
uniform float river_depth = 1.1;
uniform float stone_on = 0.0;
uniform vec3 stone_centre = vec3(11.0,-.35,-9.0);
uniform vec3 stone_radii = vec3(1.435,1.6,1.435);
uniform vec3 sky_tint : source_color = vec3(.66,.76,.86);
varying vec3 world;
void vertex() { world=(MODEL_MATRIX*vec4(VERTEX,1.0)).xyz; }
float hash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p) {
 vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
}
// arena.gd river_centre and river_half: the same river.
float river_centre(float x) { return x>50.0?.0012*(x-50.0)*(x-50.0):(x<-50.0?-.0012*(x+50.0)*(x+50.0):0.0); }
float river_half(float x) { return 42.0+2.5*sin(x*.031+1.3)+1.5*sin(x*.083); }
float bed_y(vec2 q) {
 float across=abs(q.y-river_centre(q.x))/river_half(q.x);
 float d=river_depth*clamp(1.0-across*across*.9,.1,1.0)*(.8+.4*noise(q*.09));
 return -d+(noise(q*.8)-.5)*.07;
}
// Voronoi pebbles: the nearest cell's id and distance, and how far inside its edge the point is.
vec4 pebbles(vec2 q) {
 vec2 c=floor(q); float d1=9.0,d2=9.0; vec2 id=c;
 for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++){
  vec2 g=c+vec2(float(i),float(j));
  vec2 r=g+vec2(hash(g),hash(g+17.3))*.85+.075-q;
  float d=dot(r,r);
  if(d<d1){d2=d1;d1=d;id=g;} else if(d<d2) d2=d;
 }
 return vec4(id,sqrt(d1),sqrt(d2)-sqrt(d1));
}
vec3 stone_tone(float h) {
 return h<.25?vec3(.36,.35,.33):(h<.45?vec3(.34,.28,.21):(h<.62?vec3(.44,.38,.28):(h<.82?vec3(.24,.25,.25):vec3(.52,.50,.46))));
}
// One size of stone on the bed: round, sitting well inside its cell, `share` of the cells holding
// one. x: how much is stone, y: its dome (1 at its crown), z: the cell's own random, w: shadow.
vec4 stones_of(vec2 q, float share, float seed) {
 vec4 c=pebbles(q);
 float size=.27+.15*hash(c.xy+seed);
 float here=step(1.0-share,hash(c.xy+seed+5.1));
 float on=(1.0-smoothstep(size-.06,size+.015,c.z))*here;
 float dome=on*sqrt(max(0.0,1.0-c.z*c.z/(size*size)));
 float shadow=(1.0-smoothstep(size,size+.14,c.z))*(1.0-on)*here;
 return vec4(on,dome,hash(c.xy+seed+9.0),shadow);
}
// The bed: silt and gravel, round pebbles, fewer and bigger cobbles bedded in it with a little
// shadow round each, and dark weed in the slack water.
vec3 river_bed(vec2 q, float pixel) {
 vec3 col=vec3(.31,.27,.21)*(.82+.36*noise(q*17.0))*(.9+.2*hash(floor(q*60.0)));
 vec4 a=stones_of(q*7.0,.72,1.7);
 col*=1.0-.25*a.w;
 col=mix(col,stone_tone(a.z)*(.42+.45*a.y)*(.8+.3*noise(q*40.0)),a.x);
 vec4 b=stones_of(q*2.2,.3,4.4);
 col*=1.0-.4*b.w;
 col=mix(col,stone_tone(fract(b.z*7.3))*(.4+.5*b.y)*(.8+.3*noise(q*25.0)),b.x);
 // Fine detail fades with distance into the stones' mean, or it shimmers.
 col=mix(col,vec3(.30,.27,.21),smoothstep(.04,.2,pixel));
 float weed=smoothstep(.68,.8,noise(q*.5+3.0));
 col=mix(col,vec3(.12,.15,.08)*(.7+.6*noise(q*12.0)),weed*.45);
 // A film of silt over everything, where the current is slow under the ice.
 return col*.85;
}
void fragment() {
 vec2 p=world.xz;
 vec2 q=abs(p)-vec2(19.0);
 float rink_sdf=length(max(q,vec2(0)))+min(max(q.x,q.y),0.0);
 // On the river the ice runs on past the sheet, to the banks.
 if(rink_sdf>9.0&&river_mode<.5) discard;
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
 if(river_mode>.5){
  // Through the ice and the water under it, refracted (n 1.31; water's 1.33 is near enough). Past
  // the critical angle no ray goes shallower than about 50 degrees, so the bed is never far.
  vec3 down=refract(-to_eye,vec3(0.0,1.0,0.0),1.0/1.31);
  float dy=max(-down.y,.3);
  float t=river_depth/dy;
  for(int i=0;i<4;i++){ vec3 h=world+down*t; t=max(0.0,-bed_y(h.xz))/dy; }
  vec3 bed_at=world+down*t;
  vec3 seen=river_bed(bed_at.xz,pixel*(1.0+t*.3));
  // The boulder's bulk below the ice, wet and darker, lit from above.
  float r_ice=stone_radii.x*sqrt(max(0.0,1.0-pow(stone_centre.y/stone_radii.y,2.0)));
  if(stone_on>.5){
   vec3 o=(world-stone_centre)/stone_radii,d=down/stone_radii;
   float a=dot(d,d),b=2.0*dot(o,d),c=dot(o,o)-1.0,disc=b*b-4.0*a*c;
   if(disc>0.0){
    float ts=(-b-sqrt(disc))/(2.0*a);
    if(ts>0.0&&ts<t){
     vec3 hp=world+down*ts;
     vec3 n=normalize((o+d*ts)/stone_radii);
     float g=noise(hp.xz*3.0+hp.y*2.0)*.6+noise(hp.xz*11.0-hp.y*5.0)*.4;
     seen=mix(vec3(.16,.16,.15),vec3(.32,.31,.29),g)*(.5+.5*max(n.y,0.0));
     t=ts;
    }
   }
  }
  // River water takes the red first, then the green: the bed goes teal with depth.
  vec3 T=exp(-vec3(.6,.24,.17)*t);
  vec3 under=seen*T+vec3(.018,.048,.055)*(1.0-T);
  // Frozen into the ice: strings of small bubbles at three depths, and a few old cracks, each seen
  // through the ice at its own depth, so they slide against the bed as the camera moves.
  float bubbles=0.0;
  for(int k=0;k<3;k++){
   vec2 pb=p+down.xz*((.02+float(k)*.06)/dy);
   vec2 cell=floor(pb*45.0);
   float dens=smoothstep(.5,.85,noise(pb*.7+float(k)*5.0));
   float r=length(fract(pb*45.0)-vec2(hash(cell+3.0),hash(cell+7.0))*.6-.2);
   bubbles+=step(1.0-.25*dens,hash(cell+float(k)*13.1))*(1.0-smoothstep(.05,.16,r))*(.6-.15*float(k));
  }
  bubbles*=min(1.0,.012/max(pixel,1e-4));
  vec2 pc=p+down.xz*(.06/dy);
  vec4 cr=pebbles((pc+(vec2(noise(pc*1.3),noise(pc*1.3+9.0))-.5)*.9)*.3);
  float crack=(1.0-smoothstep(0.0,.006+pixel*.25,cr.w*3.33))*step(.72,hash(cr.xy+11.0))*min(1.0,.03/max(pixel,1e-4))*.4;
  // Round the boulder: the ice split in spokes where it froze against the rock, and snow drifted in.
  float radial=0.0,stone_drift=0.0;
  if(stone_on>.5){
   vec2 rel=p-stone_centre.xz;
   float from_edge=length(rel)-r_ice;
   float ang=atan(rel.y,rel.x);
   float s=ang*9.0/6.2832;
   float id=floor(s);
   // Wandering, hairline, each dying out at its own length, and some never ran at all.
   float wander=(noise(rel*1.1+id)-.5)*.5/max(length(rel),.5)+(noise(rel*4.0)-.5)*.04;
   float spoke=abs(fract(s+wander)-(.2+.6*hash(vec2(id,3.0))))*6.2832/9.0*length(rel);
   float reach=1.2+2.6*hash(vec2(id,8.0));
   radial=(1.0-smoothstep(0.0,.005+pixel*.3,spoke))*pow(clamp(1.0-from_edge/reach,0.0,1.0),1.5)
    *step(0.0,from_edge)*step(.3,hash(vec2(id,5.0)));
   // Snow banked against the rock by the wind: deep on one side, ragged, scoured to ice in places.
   float lee=.5+.5*cos(ang-2.2);
   float bank=.12+.5*lee*noise(vec2(ang*3.0,2.0))+.25*noise(rel*2.6);
   stone_drift=(1.0-smoothstep(bank*.4,bank,from_edge))*smoothstep(.25,.55,noise(rel*5.0)+.35*(1.0-smoothstep(0.0,.25,from_edge)));
  }
  // Snow lies on the river past the shovelled sheet, scoured back to black ice in patches.
  float cleared=1.0-smoothstep(8.9,9.6,rink_sdf);
  float drift=noise(p*.25)*.6+noise(p*1.3)*.4;
  float snow_cover=max((1.0-cleared)*smoothstep(.17,.28,drift),stone_drift*cleared);
  vec3 ice_col=under+vec3(.80,.86,.90)*(bubbles*.55+crack*.6+radial*.4);
  // Skating frosts black ice white: her blade work, a few old arcs, the worn patches.
  float frost=clamp(skate_wear*.7+traced*.75+scuff*.04,0.0,1.0)*cleared;
  ice_col=mix(ice_col,vec3(.84,.89,.92),frost);
  vec3 snow_col=vec3(.86,.89,.94)*(.93+.07*noise(p*3.0));
  float clear_ice=1.0-snow_cover;
  // Black ice is a mirror: the sky at every angle, the skater and the stone in the live mirror.
  float sky_ref=fresnel*.85*(1.0-frost*.6)*clear_ice;
  ALBEDO=mix(ice_col*(1.0-mirrored*clear_ice)*(1.0-sky_ref),snow_col,snow_cover);
  EMISSION=sky_tint*sky_ref*1.1+held.rgb*mirrored*clear_ice;
  ROUGHNESS=mix(clamp(.05+frost*.4+scuff*.05,0.0,.7),.9,snow_cover);
  SPECULAR=mix(.5,.3,snow_cover);
  NORMAL_MAP=vec3(.5+(noise(p*24.0)-.5)*(.02+snow_cover*.25+frost*.05),.5+(grain-.5)*(.02+snow_cover*.25),1.0);
 }
}

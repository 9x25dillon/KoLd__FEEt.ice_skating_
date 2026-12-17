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
// The frozen river (game/venues.ts "frozen-river", scripts/arena.gd add_river) and The Glacial Tarn
// ("alpine-tarn", add_tarn): clear black ice over a stony bed river_depth below, up to four granite
// boulders standing up through it, stacked methane bubble columns, and diegetic bubble guide rings.
uniform float river_mode = 0.0;
uniform float tarn_mode = 0.0;
uniform float river_depth = 1.1;
// The Glacier Fjord ("glacier-fjord", add_fjord): deep sapphire sea water under wind-scoured
// black sea ice, an Arctic sun glint, no methane columns. The Aurora Lake ("aurora-lake",
// add_aurora_lake): midnight black glass over a dark boreal lake bed with an aurora sheen.
uniform float fjord_mode = 0.0;
uniform float aurora_mode = 0.0;
uniform int stone_count = 0;
uniform vec3 stone_centres[4];
uniform vec3 stone_radii[4];
uniform int bubble_ring_count = 0;
uniform vec4 bubble_rings[4]; // (world.x, world.z, radius, active 0/1)
uniform vec3 sky_tint : source_color = vec3(.66,.76,.86);
// The Silicon Bus (game/venues.ts "silicon-bus"): glossy emerald FR-4 solder mask, ENIG gold
// Manhattan/45-deg copper traces, plated vias, calm electron pulses, and electrified blade trails.
uniform float circuit_mode = 0.0;
uniform float circuit_pulse = 1.0;
uniform float circuit_charge = 0.25;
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
 float across=tarn_mode>.5||aurora_mode>.5
  ? length(q*vec2(.82,1.0))/58.0
  : abs(q.y-river_centre(q.x))/river_half(q.x);
 float shoal=clamp(1.0-across*across*.9,.12,1.0);
 if(fjord_mode>.5) shoal=1.0; // tidewater stays deep under the whole fjord sheet
 float d=river_depth*shoal*(.8+.4*noise(q*.09));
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
 // On the river or silicon circuit board the sheet extends past the skating bounds.
 if(rink_sdf>9.0&&river_mode<.5&&circuit_mode<.5) discard;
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
 if(fjord_mode>.5) seen=mix(seen,vec3(.05,.07,.09),.8); // AUTHORED basalt silt sea floor
 if(aurora_mode>.5) seen=mix(seen,vec3(.10,.12,.14),.6); // AUTHORED cold boreal lake silt
  // The boulders' bulk below the ice, wet and darker, lit from above (up to 4 erratics).
  for(int si=0;si<4;si++){
   if(si>=stone_count) break;
   vec3 sc=stone_centres[si], sr=max(stone_radii[si],vec3(.01));
   vec3 o=(world-sc)/sr,d=down/sr;
   float a=dot(d,d),b=2.0*dot(o,d),c=dot(o,o)-1.0,disc=b*b-4.0*a*c;
   if(disc>0.0){
    float ts=(-b-sqrt(disc))/(2.0*a);
    if(ts>0.0&&ts<t){
     vec3 hp=world+down*ts;
     vec3 n=normalize((o+d*ts)/sr);
     float g=noise(hp.xz*3.0+hp.y*2.0+float(si)*3.1)*.6+noise(hp.xz*11.0-hp.y*5.0)*.4;
     vec3 dark_rock=mix(vec3(.16,.16,.15),vec3(.13,.15,.18),tarn_mode);
     vec3 lit_rock=mix(vec3(.32,.31,.29),vec3(.28,.31,.35),tarn_mode);
     seen=mix(dark_rock,lit_rock,g)*(.5+.5*max(n.y,0.0));
     t=ts;
    }
   }
  }
  // River water takes the red first -> silt-teal; deep glacial tarn drops into rich sapphire-indigo.
  vec3 absorb=mix(vec3(.6,.24,.17),vec3(1.05,.46,.19),tarn_mode);
  vec3 deep_col=mix(vec3(.018,.048,.055),vec3(.006,.024,.064),tarn_mode);
  if(fjord_mode>.5){ absorb=vec3(.95,.38,.26); deep_col=vec3(.004,.030,.052); } // AUTHORED sapphire sea water
  if(aurora_mode>.5){ absorb=vec3(.9,.55,.4); deep_col=vec3(.004,.010,.016); } // AUTHORED black boreal lake water

  vec3 T=exp(-absorb*t);
  vec3 under=seen*T+deep_col*(1.0-T);
  // Frozen into the ice: strings of small bubbles at three depths, and on the alpine tarn stacked
  // methane bubble columns frozen at staggered depths for 3D parallax beneath the black glass.
  float bubbles=0.0;
  for(int k=0;k<3;k++){
   vec2 pb=p+down.xz*((.02+float(k)*.06)/dy);
   vec2 cell=floor(pb*45.0);
   float dens=smoothstep(.5,.85,noise(pb*.7+float(k)*5.0));
   float r=length(fract(pb*45.0)-vec2(hash(cell+3.0),hash(cell+7.0))*.6-.2);
   bubbles+=step(1.0-.25*dens,hash(cell+float(k)*13.1))*(1.0-smoothstep(.05,.16,r))*(.6-.15*float(k));
  }
  bubbles*=min(1.0,.012/max(pixel,1e-4));
  float methane=0.0;
  if(tarn_mode>.5&&fjord_mode<.5){ // sea ice traps brine, not methane columns

   for(int k=0;k<5;k++){
    float depth=.03+float(k)*.075;
    vec2 pm=p+down.xz*(depth/dy);
    vec2 mc=floor(pm*2.2);
    float col_on=step(.62,hash(mc+19.3));
    vec2 drift=vec2(hash(mc+float(k)*4.1)-.5,hash(mc+float(k)*9.7)-.5)*.14;
    vec2 centre=vec2(hash(mc+1.7),hash(mc+6.3))*.62+.19+drift;
    float disc_r=(.055+.085*hash(mc+float(k)*2.9+2.1))*(1.0-.11*float(k));
    float d=length(fract(pm*2.2)-centre);
    float pocket=(1.0-smoothstep(disc_r*.65,disc_r,d))*col_on*(.78-.12*float(k));
    methane=max(methane,pocket);
   }
   methane*=min(1.0,.05/max(pixel,1e-4));
  }
  // Diegetic methane bubble guide rings beneath the glass ice (no neon HUD toruses on the tarn).
  float ring_bubbles=0.0;
  float ring_active=0.0;
  for(int bi=0;bi<4;bi++){
   if(bi>=bubble_ring_count) break;
   vec4 br=bubble_rings[bi];
   for(int k=0;k<3;k++){
    float depth=.035+float(k)*.07;
    vec2 pr=p+down.xz*(depth/dy);
    float dist=abs(length(pr-br.xy)-br.z);
    if(dist<.52){
     float band=1.0-smoothstep(.04,.38,dist);
     vec2 rc=floor(pr*9.5);
     vec2 rpos=vec2(hash(rc+float(k)*3.7),hash(rc+float(k)*7.9))*.55+.225;
     float rr=.16+.16*hash(rc+float(k)*5.3+1.1);
     float disc=1.0-smoothstep(rr*.55,rr,length(fract(pr*9.5)-rpos));
     float fine=smoothstep(.45,.88,noise(pr*18.0+float(k)*4.0))*(1.0-smoothstep(.02,.18,dist));
     float layer=(disc*.82+fine*.42)*band*(.9-.2*float(k));
     if(layer>ring_bubbles){ ring_bubbles=layer; ring_active=br.w; }
    }
   }
  }
  vec2 pc=p+down.xz*(.06/dy);
  vec4 cr=pebbles((pc+(vec2(noise(pc*1.3),noise(pc*1.3+9.0))-.5)*.9)*.3);
  float crack=(1.0-smoothstep(0.0,.006+pixel*.25,cr.w*3.33))*step(.72,hash(cr.xy+11.0))*min(1.0,.03/max(pixel,1e-4))*.4;
  // Long sweeping crystalline pressure fractures inside deep glacial black ice (two parallax depths).
  float fault=0.0;
  if(tarn_mode>.5||aurora_mode>.5){

   for(int fk=0;fk<2;fk++){
    vec2 pf=p+down.xz*((.04+float(fk)*.09)/dy);
    vec2 wpf=pf+(vec2(noise(pf*.22+float(fk)*7.0),noise(pf*.22+19.0+float(fk)*7.0))-.5)*2.4;
    vec4 fc=pebbles(wpf*.09+float(fk)*3.1);
    float fl=(1.0-smoothstep(0.0,.008+pixel*.22,fc.w*11.0))*step(.52,hash(fc.xy+float(fk)*5.7))*min(1.0,.05/max(pixel,1e-4));
    fault=max(fault,fl*(.75-.25*float(fk)));
   }
  }
  // Round every boulder: the ice split in spokes where it froze against the rock, and snow drifted in.
  float radial=0.0,stone_drift=0.0;
  for(int si=0;si<4;si++){
   if(si>=stone_count) break;
   vec3 sc=stone_centres[si], sr=max(stone_radii[si],vec3(.01));
   float r_ice=sr.x*sqrt(max(0.0,1.0-pow(sc.y/sr.y,2.0)));
   vec2 rel=p-sc.xz;
   float from_edge=length(rel)-r_ice;
   float ang=atan(rel.y,rel.x);
   float s=ang*9.0/6.2832;
   float id=floor(s)+float(si)*13.0;
   // Wandering, hairline, each dying out at its own length, and some never ran at all.
   float wander=(noise(rel*1.1+id)-.5)*.5/max(length(rel),.5)+(noise(rel*4.0)-.5)*.04;
   float spoke=abs(fract(s+wander)-(.2+.6*hash(vec2(id,3.0))))*6.2832/9.0*length(rel);
   float reach=1.2+2.6*hash(vec2(id,8.0));
   float rad_i=(1.0-smoothstep(0.0,.005+pixel*.3,spoke))*pow(clamp(1.0-from_edge/reach,0.0,1.0),1.5)
    *step(0.0,from_edge)*step(.3,hash(vec2(id,5.0)));
   radial=max(radial,rad_i);
   // Snow banked against the rock by the wind: deep on one side, ragged, scoured to ice in places.
   float lee=.5+.5*cos(ang-2.2);
   float bank=.12+.5*lee*noise(vec2(ang*3.0+float(si),2.0))+.25*noise(rel*2.6);
   float drift_i=(1.0-smoothstep(bank*.4,bank,from_edge))*smoothstep(.25,.55,noise(rel*5.0)+.35*(1.0-smoothstep(0.0,.25,from_edge)));
   stone_drift=max(stone_drift,drift_i);
  }
  // Snow lies on the ice past the shovelled sheet (wind-scoured on the river, continuous mantle on the tarn).
  float cleared=1.0-smoothstep(8.9,9.6,rink_sdf);
  float drift=noise(p*.25)*.6+noise(p*1.3)*.4;
  float mantle=max(tarn_mode,aurora_mode)*(1.0-fjord_mode); // fjord sea ice is wind-scoured, not mantled
 float outer_snow=mix(smoothstep(.17,.28,drift),smoothstep(.02,.11,drift),mantle);
  float snow_cover=max((1.0-cleared)*outer_snow,stone_drift*cleared);
  vec3 ring_tint=mix(vec3(.78,.89,.95),vec3(1.0,.91,.74),ring_active*.55);
  vec3 ice_col=under+vec3(.80,.86,.90)*(bubbles*.55+crack*.6+radial*.4)+vec3(.74,.90,.98)*(fault*.65)+vec3(.80,.90,.96)*(methane*.56)+ring_tint*(ring_bubbles*.78);
  // Skating frosts black ice white: her blade work, a few old arcs, the worn patches.
  float frost=clamp(skate_wear*.7+traced*.75+scuff*.04,0.0,1.0)*cleared;
  ice_col=mix(ice_col,vec3(.84,.89,.92),frost);
  vec3 snow_col=mix(vec3(.86,.89,.94),vec3(.92,.88,.84),tarn_mode*.35*(1.0-fjord_mode))*(.93+.07*noise(p*3.0));
  float clear_ice=1.0-snow_cover;
  // Black ice is a mirror: the sky at every angle, golden sun glint path, and live skater/stone mirror.
  float sky_ref=fresnel*mix(.85,.92,max(tarn_mode,aurora_mode))*(1.0-frost*.6)*clear_ice;
  vec3 sun_dir=normalize(vec3(.76,.20,.62));
  float sun_glint=pow(max(dot(reflect(-to_eye,wavy),sun_dir),0.0),42.0)*tarn_mode*(1.0-fjord_mode)*(1.0-frost*.7)*clear_ice;
  vec3 fjord_sun=normalize(vec3(.50,.28,.82)); // AUTHORED low Arctic sun, key light (-16,-34)
  float fjord_glint=pow(max(dot(reflect(-to_eye,wavy),fjord_sun),0.0),42.0)*fjord_mode*(1.0-frost*.7)*clear_ice;
  vec3 aurora_sheen=mix(vec3(.24,.96,.77),vec3(.54,.49,1.0),.5+.5*sin(p.x*.05+p.y*.04))*fresnel*aurora_mode*.12; // AUTHORED
 vec3 fjord_glint_col=vec3(1.0,.94,.82); // AUTHORED warm-white Arctic glint
  ALBEDO=mix(ice_col*(1.0-mirrored*clear_ice)*(1.0-sky_ref),snow_col,snow_cover);
  EMISSION=sky_tint*sky_ref*1.1+vec3(1.0,.82,.58)*(sun_glint*.85)+fjord_glint_col*(fjord_glint*.85)+aurora_sheen+held.rgb*mirrored*clear_ice+ring_tint*(ring_bubbles*ring_active*.32*clear_ice);

  ROUGHNESS=mix(clamp(.05+frost*.4+scuff*.05,0.0,.7),.9,snow_cover);
  SPECULAR=mix(.5,.3,snow_cover);
  NORMAL_MAP=vec3(.5+(noise(p*24.0)-.5)*(.02+snow_cover*.25+frost*.05),.5+(grain-.5)*(.02+snow_cover*.25),1.0);
 }
 if(circuit_mode>.5){
  // Deep glossy FR-4 fiberglass emerald solder mask with fine woven glass-epoxy micro-grid.
  float weave=(sin(p.x*18.0)*sin(p.y*18.0))*.5+.5;
  float micro_weave=(sin(p.x*54.0)*sin(p.y*54.0))*.5+.5;
  vec3 fr4=mix(vec3(.014,.082,.062),vec3(.026,.132,.094),weave*.52+micro_weave*.16+cloud*.32);
  // Copper ground-plane pours beneath the solder mask with crisp etched thermal-relief borders.
  vec2 pour_cell=p/5.2;
  float pour_n=noise(floor(pour_cell)*1.37+2.0);
  vec2 pour_edge=abs(fract(pour_cell)-.5);
  float pour_gap=smoothstep(.44,.49,max(pour_edge.x,pour_edge.y));
  float pour=step(.44,pour_n)*(1.0-pour_gap);
  fr4*=mix(.80,1.16,pour);
  // Multi-scale ENIG gold PCB routing: parallel differential bus bundles, Manhattan traces,
  // 45-degree chamfered diagonals, BGA micro-pad arrays, and IC fanout traces around U1/C1/U2/L1.
  float pw=max(pixel*.45,.012);
  vec2 bus_grid=abs(fract(p/3.6+.5)-.5)*3.6;
  float trace_x=1.0-smoothstep(.042,.042+pw,bus_grid.x);
  float trace_y=1.0-smoothstep(.042,.042+pw,bus_grid.y);
  // 6-lane differential high-speed bus highways along centre X and Z axes.
  float lane_x=step(abs(p.x),4.8)*(1.0-smoothstep(.026,.026+pw,abs(fract(p.x*1.35+.5)-.5)/1.35));
  float lane_y=step(abs(p.y),4.8)*(1.0-smoothstep(.026,.026+pw,abs(fract(p.y*1.35+.5)-.5)/1.35));
  // Secondary parallel micro-bus bundles running outside the main lanes.
  float sub_bus_x=step(abs(abs(p.x)-14.5),2.2)*(1.0-smoothstep(.024,.024+pw,abs(fract(p.x*1.6+.5)-.5)/1.6));
  float sub_bus_y=step(abs(abs(p.y)-12.0),2.2)*(1.0-smoothstep(.024,.024+pw,abs(fract(p.y*1.6+.5)-.5)/1.6));
  // 45-degree chamfered routing bundles gated by region so the board reads as real PCB layout.
  float diag_a=1.0-smoothstep(.038,.038+pw,abs(fract((p.x+p.y)/7.2+.5)-.5)*7.2);
  float diag_b=1.0-smoothstep(.038,.038+pw,abs(fract((p.x-p.y)/7.2+.5)-.5)*7.2);
  float diag_region=step(.58,hash(floor(p/7.2)+3.1));
  float diag=max(diag_a*diag_region,diag_b*(1.0-diag_region)*step(.62,hash(floor(p/7.2)+9.4)));
  // Radial IC fanout traces & silkscreen courtyard rings anchored under U1, C1, U2, L1.
  vec2 c0=p-vec2(-11.0,0.0), c1=p-vec2(11.0,0.0), c2=p-vec2(-7.5,-14.0), c3=p-vec2(7.5,-14.0);
  float d_min=min(min(length(c0),length(c1)),min(length(c2),length(c3)));
  vec2 c_near=length(c0)<length(c1)?(length(c0)<length(c2)?(length(c0)<length(c3)?c0:c3):(length(c2)<length(c3)?c2:c3)):(length(c1)<length(c2)?(length(c1)<length(c3)?c1:c3):(length(c2)<length(c3)?c2:c3));
  float fan_ang=atan(c_near.y,c_near.x);
  float fan_spokes=(1.0-smoothstep(.03,.03+pw,abs(fract(fan_ang*12.0/6.2832)-.5)*6.2832/12.0*max(d_min,.5)))*smoothstep(1.3,1.8,d_min)*(1.0-smoothstep(4.2,5.0,d_min));
  float courtyard=(1.0-smoothstep(.035,.035+pw,abs(d_min-2.45)))*step(.35,fract(fan_ang*8.0/6.2832));
  // BGA gold micro-pad arrays tucked into selected copper-free cells.
  vec2 bga_cell=floor(p/7.2);
  float bga_on=step(.78,hash(bga_cell+21.7))*step(3.2,d_min);
  vec2 bga_local=fract(p/7.2)-.5;
  float bga_box=step(max(abs(bga_local.x),abs(bga_local.y)),.24);
  float bga_dot=(1.0-smoothstep(.16,.16+pw*2.5,length(fract(p*1.8)-.5)))*bga_on*bga_box*min(1.0,.05/max(pixel,1e-4));
  float cell_gate=step(.44,hash(floor(p/3.6)+5.7));
  float copper=max(max(trace_x*cell_gate,trace_y*(1.0-cell_gate*.45)),max(diag*.80,max(max(lane_x,lane_y),max(sub_bus_x,sub_bus_y)*.82)));
  copper=max(copper,max(fan_spokes*.92,bga_dot*.88));
  // Plated gold via pads with dark drill-hole centers at trace intersections.
  float via_d=length(bus_grid);
  float via_on=step(.52,hash(floor(p/3.6+.5)+11.3));
  float via_ring=(1.0-smoothstep(.16,.16+pw,via_d))*smoothstep(.07,.07+pw,via_d)*via_on;
  float via_hole=(1.0-smoothstep(.07,.07+pw,via_d))*via_on;
  // Gold perimeter guard trace & silkscreen ruler ticks along the skating boundary (rink_sdf == 9.0).
  float guard_trace=1.0-smoothstep(.095,.095+pw,abs(rink_sdf-8.85));
  float silk_ticks=(1.0-smoothstep(.03,.03+pw,abs(rink_sdf-8.1)))*step(.65,fract((p.x+p.y)*.5));
  float silkscreen=clamp(max(silk_ticks*.60,courtyard*.75),0.0,1.0);
  float gold_mask=clamp(max(max(copper,via_ring),guard_trace),0.0,1.0);
  // Calm gliding electron data pulses along active bus traces (photosensitivity-safe slow sine).
  float pulse_x=pow(.5+.5*sin(p.y*.52-TIME*2.1),3.5)*max(trace_x*cell_gate,lane_x);
  float pulse_y=pow(.5+.5*sin(p.x*.52+TIME*1.8),3.5)*max(trace_y*(1.0-cell_gate*.45),lane_y);
  float pulse_d=pow(.5+.5*sin((p.x-p.y)*.38-TIME*1.55),4.0)*max(diag,fan_spokes);
  float data_flow=clamp((pulse_x+pulse_y+pulse_d)*circuit_pulse,0.0,1.0);
  // Smooth radial board-edge horizon fade so the outer motherboard merges seamlessly into cleanroom mist.
  float board_dist=length(p);
  float horizon_fade=smoothstep(76.0,152.0,board_dist);
  // Live skating blade wear glows as an electrified cyan-gold plasma trace across the circuit board!
  float charge_arc=clamp(skate_wear*1.40,0.0,1.0);
  float charge_glow=clamp(circuit_charge,0.0,1.0);
  vec3 arc_col=mix(vec3(.12,.94,1.0),vec3(1.0,.88,.46),smoothstep(.15,.78,charge_arc));
  vec3 pulse_col=mix(vec3(.08,.90,1.0),vec3(1.0,.90,.52),smoothstep(.35,1.0,charge_glow)*.62);
  vec3 gold_col=vec3(.90,.70,.26);
  vec3 board_col=mix(fr4,gold_col,gold_mask*.90);
  board_col=mix(board_col,vec3(.01,.02,.02),via_hole);
  board_col=mix(board_col,vec3(.88,.96,.92),silkscreen);
  vec3 mist_col=vec3(.026,.086,.092);
  float pcb_mirror=clamp(fresnel*.78+.06,0.0,.52)*mirror_strength*held.a*(1.0-horizon_fade);
  ALBEDO=mix(mix(board_col*(1.0-pcb_mirror),arc_col,charge_arc*.48),mist_col,horizon_fade);
  // Voltage Overload: high charge dramatically energizes bus pulses, fanout traces, and guard rails.
  float overload=smoothstep(.25,1.0,charge_glow);
  vec3 trace_energy=pulse_col*(data_flow*(.62+overload*1.45)+fan_spokes*(.18+overload*.85)+guard_trace*(.16+overload*.72));
  vec3 board_glow=trace_energy+gold_col*(via_ring*(.20+overload*.45)+guard_trace*(.22+overload*.42)+copper*overload*.28)+arc_col*(charge_arc*(1.18+overload*.55))+vec3(.02,.10,.09)*pour*overload*.32;
  EMISSION=mix(board_glow,mist_col*.35,horizon_fade)+held.rgb*pcb_mirror+vec3(.02,.09,.08)*fresnel*.38*(1.0-horizon_fade*.6);
  METALLIC=mix(.06,.90,gold_mask)*(1.0-horizon_fade*.8);
  ROUGHNESS=mix(mix(.15,.22,gold_mask)*(1.0-charge_arc*.42),.68,horizon_fade);
  SPECULAR=mix(.58,.25,horizon_fade);
  NORMAL_MAP=vec3(.5+(weave-.5)*.032*(1.0-horizon_fade),.5+(gold_mask-.5)*.055*(1.0-horizon_fade),1.0);
  NORMAL_MAP_DEPTH=.24*(1.0-horizon_fade*.7);
 }
}

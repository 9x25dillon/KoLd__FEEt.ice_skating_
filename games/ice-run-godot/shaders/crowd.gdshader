shader_type spatial;
// One seated body per instance: its coat in the instance colour, its head and
// neck in the skin tone carried by the instance's custom data, whose alpha gives
// each person their own timing. They watch the skater and react to the program;
// none of it is individually simulated, and nothing reads it back.
uniform vec3 skater = vec3(0.0);
uniform float cheer = 0.0;
uniform float flash_strength = 0.0;
uniform float ovation = 0.0;
uniform float ovation_phase = 0.0;
// From tools/build_spectator.py's printed measurements, metres above the floor.
const float NECK = .998;
const float HIP = .457;
const float CROWN = 1.1;
const vec3 SHOULDER = vec3(.168,.933,-.015);
varying vec3 skin;
varying float bare;
varying float legs;
varying float shoes;
varying float hair;
varying vec3 hair_colour;
varying vec3 leg_colour;
varying float seat_own;
varying float seat_roused;
varying float seat_hand;
varying float collar;
varying float seat_world_y;
varying vec3 seat_coat_var;
mat3 turn_y(float a) { float c=cos(a),s=sin(a); return mat3(vec3(c,0.,-s),vec3(0.,1.,0.),vec3(s,0.,c)); }
mat3 turn_x(float a) { float c=cos(a),s=sin(a); return mat3(vec3(1.,0.,0.),vec3(0.,c,s),vec3(0.,-s,c)); }
void vertex() {
 skin=INSTANCE_CUSTOM.rgb;
 float own=INSTANCE_CUSTOM.a;
 seat_own=own;
 bare=smoothstep(NECK-.04,NECK-.005,VERTEX.y)+UV.x*smoothstep(.72,.8,UV.y);
 legs=(1.-step(.5,UV.x))*(1.-smoothstep(HIP-.03,HIP+.05,VERTEX.y));
 shoes=(1.-step(.5,UV.x))*(1.-smoothstep(.05,.09,VERTEX.y));
 seat_hand=UV.x*smoothstep(.65,.85,UV.y);
 // Hair sweeps from the crown down the back of the head; the face, forward (+Z), stays bare.
 hair=smoothstep(CROWN-.02,CROWN+.01,VERTEX.y-VERTEX.z*.55+max(0.,-VERTEX.z)*.25);
 float own_hair=fract(INSTANCE_CUSTOM.a*31.7);
 hair_colour=own_hair<.45?vec3(.05,.035,.03):own_hair<.75?vec3(.16,.09,.05):own_hair<.9?vec3(.42,.29,.14):vec3(.34,.33,.33);
 float own_legs=fract(INSTANCE_CUSTOM.a*17.3);
 leg_colour=own_legs<.5?vec3(.025,.03,.045):own_legs<.8?vec3(.06,.055,.05):vec3(.12,.11,.09);
 // Short collars and taller scarves break up the matching shirt silhouettes.
 float high_neck=step(.66,fract(own*21.7));
 collar=(1.0-step(.5,UV.x))*smoothstep(.89,.96,VERTEX.y)
       *(1.0-smoothstep(.98,1.025,VERTEX.y))*high_neck;
 seat_world_y=MODEL_MATRIX[3].y;
 // Mostly dark winter coats, with some lighter and warmer knitwear among them.
 float own_ward=fract(own*53.1);
 seat_coat_var=own_ward<.10?vec3(.52,.14,.18):own_ward<.20?vec3(.16,.32,.52):own_ward<.28?vec3(.62,.58,.52):own_ward<.36?vec3(.34,.42,.38):COLOR.rgb;
 vec3 p=VERTEX;
 // Not everyone is on their feet for the same landing, or at the same moment.
 float joins=step(fract(own*7.3),.82);
 // 360-degree traveling standing-ovation wave sweeping around the stadium bowl.
 float seat_az=atan(MODEL_MATRIX[3].z,MODEL_MATRIX[3].x);
 float wave_dist=abs(atan(sin(seat_az-ovation_phase),cos(seat_az-ovation_phase)));
 float wave_crest=(1.0-smoothstep(0.0,1.15,wave_dist))*ovation;
 float roused=clamp(max(cheer*1.25,wave_crest*1.35)-fract(own*13.7)*.22,0.,1.)*joins;
 seat_roused=roused;
 // An arm is its own rigid piece (UV.x): up off the lap about its shoulder, then
 // the hands come together toward the middle, further the nearer the fingertips.
 if(UV.x>.5) {
  vec3 shoulder=SHOULDER*vec3(sign(p.x),1.,1.);
  mat3 raise=turn_x(-2.1*roused);
  p=shoulder+raise*(p-shoulder);
  NORMAL=raise*NORMAL;
  float clap=.5+.5*sin(TIME*11.+own*40.);
  p.x-=sign(p.x)*.16*UV.y*(.5+.5*clap)*roused;
 }
 // The head follows the skater, a little behind and each in their own way.
 vec3 toward=(inverse(MODEL_MATRIX)*vec4(skater,1.)).xyz;
 float look=clamp(atan(toward.x,toward.z),-1.15,1.15)+sin(TIME*.31+own*50.)*.14;
 float head=smoothstep(NECK-.04,NECK+.03,VERTEX.y)*(1.0-step(.5,UV.x));
 vec3 neck=vec3(0.,NECK,0.);
 mat3 nod=turn_y(look*head*(1.-roused*.4));
 p=neck+nod*(p-neck);
 NORMAL=nod*NORMAL;
 // Everyone shifts in their seat; a roused crowd bounces in it.
 float rock=sin(TIME*(.35+own*.5)+own*30.)*.018+sin(TIME*7.+own*25.)*.03*roused;
 // Rotate about the seat. The legs stay planted and the arms share the torso's lean.
 float upper=smoothstep(HIP-.04,HIP+.12,VERTEX.y);
 float lean=(fract(own*49.3)-.68)*.29*(1.0-roused);
 mat3 posture=turn_x(-lean*upper);
 mat3 watch=turn_y(look*.16);
 vec3 hip=vec3(0.,HIP,0.);
 p=watch*(hip+posture*(p-hip));
 NORMAL=watch*posture*NORMAL;
 p.x+=rock*p.y;
 p.y+=abs(sin(TIME*5.5+own*20.))*.05*roused+.06*roused+.22*wave_crest*joins;
 VERTEX=p;
}
void fragment() {
 vec3 worn=mix(mix(COLOR.rgb,seat_coat_var,.55),leg_colour,legs);
 worn=mix(worn,vec3(.02),shoes);
 // Mute the stalls under the overhang so the skater stays in the key light. The upper rows fall
 // further into shadow than the ones by the boards; the average stays where it was.
 vec3 scarf=mix(vec3(.48,.11,.065),vec3(.08,.29,.38),step(.5,fract(seat_own*32.1)));
 vec3 cloth=mix(worn,scarf,collar);
 float lower_row=1.0-smoothstep(.4,6.4,seat_world_y);
 float house=(mix(.35,.58,fract(seat_own*23.7))+.09*seat_roused)*mix(.84,1.14,lower_row);
 // Mute the stalls under the overhang so the skater stays in the key light.
 vec3 scarf=mix(vec3(.48,.11,.065),vec3(.08,.29,.38),step(.5,fract(seat_own*32.1)));
 vec3 cloth=mix(worn,scarf,collar);
 float house=mix(.35,.58,fract(seat_own*23.7))+.09*seat_roused;
 ALBEDO=mix(mix(cloth,skin,clamp(bare-collar,0.,1.)),hair_colour,hair)*house;
 ROUGHNESS=.82;
 SPECULAR=.25;
 // Here and there a phone screen glows in somebody's hand.
 float phone_pick=step(.986,fract(seat_own*113.7));
 float phone_pulse=.65+.35*sin(TIME*1.1+seat_own*41.0);
 vec3 emit=vec3(.78,.86,1.0)*phone_pick*step(.45,seat_hand)*phone_pulse*.55*(1.0-lower_row*.35);
 // Deterministic stadium camera flashbulbs in competition venues, flaring on cheers.
 if(flash_strength>.01) {
  float clock=TIME*1.8+seat_own*97.0;
  float slot=floor(clock);
  vec3 tp=fract(vec3(slot,seat_own,slot+seat_own)*0.1031);
  tp+=dot(tp,tp.yzx+33.33);
  float trigger=fract((tp.x+tp.y)*tp.z);
  float rate=.0015+seat_roused*.014;
  float decay=pow(max(0.0,1.0-fract(clock)*6.5),2.0);
  float flash=step(1.0-rate,trigger)*decay*step(.35,seat_hand);
  emit+=vec3(.92,.96,1.0)*flash*flash_strength*4.0;
 }
 EMISSION=emit;
}

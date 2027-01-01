// Records forward stroking as the game plays it, every tick, for tools/stride_lab.gd: the real engine
// (bridge/engine.mjs) under the controls a player's hands would send, and the frames the client would get.
// Nothing here pushes the skater along: every push is one the engine asked the solver for.
//   node games/ice-run-godot/tools/stride_clip.mjs <scene> <out.json>
//   node games/ice-run-godot/tools/stride_clip.mjs --list
import {writeFileSync} from 'node:fs';
import {IceEngine} from '../bridge/engine.mjs';
import {createState} from '../runtime/sim/solver.js';
import {rotate} from '../runtime/sim/math.js';
import {SKINS} from '../runtime/game/appearance.js';

const TICKS=120;
/** The stick held `off` radians to the left of where they face: steering's own way to hold one curve. */
const steer=(s,off)=>{const d=rotate(s.heading,off);return {lx:d.x,ly:d.y};};
/** A pad on a named setup: A tapped for four ticks every `every`, and how far over the left stick and the right are. */
const pad=(tick,every,lean=0,right=0)=>{const buttons=new Array(16).fill(0);if(tick%every<4)buttons[0]=1;return {hardware:{axes:[lean,0,right,0],buttons,keys:[],connected:true}};};
/** The keyboard on one: the keys that are down, by the names scripts/main.gd gives them. */
const keys=(...down)=>({hardware:{axes:[0,0,0,0],buttons:new Array(16).fill(0),keys:down,connected:false}});
/** The pad with A held down. */
const held=lean=>pad(0,1,lean);
/** As the owner plays it. */
const COACHED={setup:'repertoire',configure:{assistance:1,beginner:true,cruise:false,easy:true,steady:'off'}};

// start: where on the sheet and how fast. hands: what the player does on a tick. setup: which one they play, if not
// assisted steering, which is what the engine starts in (Beginner, cruise on). The game itself opens in Blade Explorer.
const SCENES={
 // Nobody touching it.
 cruise:{about:'assisted steering, hands off',start:{x:-26,y:18,speed:1.2},seconds:11,hands:()=>({})},
 // Push held: a stroke on every beat whatever the speed.
 fast:{about:'assisted steering, push held, already quick',start:{x:-26,y:18,speed:5.2},seconds:8,hands:()=>({pushHeld:true})},
 slow:{about:'assisted steering from almost a standstill',start:{x:-20,y:18,speed:.15},seconds:5,hands:()=>({pushHeld:true})},
 // Standing still first, as a run begins.
 stand:{about:'standing still, then away',start:{x:-20,y:18,speed:0},seconds:7,hands:i=>({pushHeld:i>300}),engine:{cruise:false}},
 // One push and then nothing: what is left must not look like stroking.
 coast:{about:'one push, then a long glide',start:{x:-26,y:18,speed:4.6},seconds:6,hands:i=>({push:i===30}),engine:{cruise:false}},
 // Curves inside a stroke's lean (sim crossoverLean), both ways.
 left:{about:'a wide curve to the left',start:{x:-6,y:2,speed:4.2},seconds:9,hands:(i,s)=>({pushHeld:true,...steer(s,.42)})},
 right:{about:'a wide curve to the right',start:{x:-6,y:34,speed:4.2},seconds:9,hands:(i,s)=>({pushHeld:true,...steer(s,-.42)})},
 // Deep enough that the solver calls the pushes crossovers.
 cross:{about:'crossovers to the left',start:{x:-4,y:8,speed:4.6},seconds:8,hands:(i,s)=>({pushHeld:true,...steer(s,1.1)})},
 crossright:{about:'crossovers to the right',start:{x:-4,y:28,speed:4.6},seconds:8,hands:(i,s)=>({pushHeld:true,...steer(s,-1.1)})},
 // Into them and out of them, and from one side straight to the other.
 eight:{about:'straight, crossovers to the left, straight, crossovers to the right, straight',start:{x:-20,y:14,speed:4.6},seconds:13,hands:(i,s)=>({pushHeld:true,...(i<150?{}:i<620?steer(s,1.1):i<800?{}:i<1330?steer(s,-1.1):{})})},
 snake:{about:'crossovers to the left, to the right, and so on',start:{x:-18,y:12,speed:4.6},seconds:12,hands:(i,s)=>({pushHeld:true,...steer(s,Math.floor(i/300)%2?-1.1:1.1)})},
 // Hard over all the time: assisted steering has her on one foot, and still pushes her round on crossovers.
 hard:{about:'assisted steering, a stick held square to her, to the left and then to the right',start:{x:-4,y:10,speed:5},seconds:12,hands:(i,s)=>i>60?steer(s,i<750?1.57:-1.57):{}},
 // The setups lean her by hand and have no cruise. In Blade Explorer a push that is held comes again and again; in the
 // others each is asked for.
 explorer:{about:'Blade Explorer on the keyboard: Space held, A as well, and then D',start:{x:-8,y:18,speed:4.6},seconds:12,setup:'explorer',engine:{cruise:false},hands:i=>keys(' ',...(i>60&&i<560?['a']:i>680&&i<1240?['d']:[]))},
 over:{about:'Blade Explorer on a pad: A held, the stick all the way over',start:{x:-4,y:18,speed:4.6},seconds:8,setup:'explorer',engine:{cruise:false},hands:i=>pad(0,1,i>60?1:0)},
 held:{about:'Blade Explorer on the keyboard: Space and A held, and E too for a while, to stay on her right foot',start:{x:-4,y:18,speed:4.6},seconds:9,setup:'explorer',engine:{cruise:false},hands:i=>keys(' ',...(i>60?['a']:[]),...(i>400&&i<760?['e']:[]))},
 simulation:{about:'Simulation setup: both sticks leaned in, A tapped in time',start:{x:-4,y:18,speed:4.6},seconds:9,setup:'simulation',hands:i=>pad(i,96,i>60?.6:0,i>60?.6:0)},
 // The Simulation setup, played on a pad: it glides on one foot in the solver too.
 onefoot:{about:'Simulation setup, A tapped in time',start:{x:-26,y:18,speed:3.6},seconds:9,setup:'simulation',hands:i=>pad(i,84)},
 // Full Repertoire with the landing coach, on Easy: a held push comes again twice a second, from a deep knee.
 coached:{about:'Full Repertoire, coached: A held from a slow glide',start:{x:-26,y:18,speed:1.2},seconds:9,...COACHED,hands:()=>held(0)},
 coachcurve:{about:'Full Repertoire, coached: A held, the stick all the way over, to one side and then the other',start:{x:-4,y:18,speed:4.6},seconds:10,...COACHED,hands:i=>held(i<60?0:i<620?1:-1)},
 // The boost takes a push for her every half second (game/boost.ts), and drives the arms.
 boost:{about:'the boost held, then let go',start:{x:-26,y:18,speed:4},seconds:7,hands:i=>({boost:i>150&&i<560})},
 // The stick thrown over: assisted steering lifts a foot by itself for as long as it asks for a deep edge.
 swerve:{about:'assisted steering, hard to the right, then hard to the left',start:{x:-22,y:11,speed:4.6},seconds:7,hands:(i,s,m)=>{if(i===120||i===450)m.to=rotate(s.heading,i===120?-1.7:2.3);return m.to?{lx:m.to.x,ly:m.to.y}:{};}},
 // Kept on one foot (Q or E, LB or RB) with nothing pushing her: an edge, and no stroke.
 edge:{about:'strokes, then held on the left foot, then on the right, then strokes',start:{x:-20,y:12,speed:4.6},seconds:10,hands:(i,s)=>({pushHeld:i<300||i>920,weight:i<330||i>880?.5:i<610?0:1,...steer(s,i<330||i>880?0:i<610?.5:-.5)}),engine:{cruise:false}},
 // Kept on one foot and pushing: the solver moves her only by the foot that is down, every other time it is asked.
 oneleg:{about:'push held, on the left foot alone from 2 s to 7 s',start:{x:-26,y:18,speed:3.4},seconds:9,hands:i=>({pushHeld:true,weight:i<240||i>840?.5:0})},
 // Down in the middle of a stroke, and up again: the lean is put past the limit, and the solver calls the fall. One
 // fresh push gets her up, and then she strokes away.
 fall:{about:'a fall in a stroke, and getting up',start:{x:-26,y:18,speed:4.6},seconds:9,hands:(i,s)=>{if(i===405)s.lean=1.2;return {push:i===560,pushHeld:i<405||i>620};}},
 // Out of time: pushes as a thumb gives them, early, late and left out.
 uneven:{about:'pushes out of time',start:{x:-26,y:18,speed:3.4},seconds:9,hands:i=>({push:[20,74,190,236,400,452,498,700,900].includes(i)}),engine:{cruise:false}},
 // In and out of everything the stride must give way to.
 tour:{about:'strokes, a jump, strokes, a three-turn, strokes, a spin',start:{x:-26,y:18,speed:4},seconds:16,hands:i=>({pushHeld:i<330||i>620&&i<900||i>1150&&i<1400,cycleJump:i===372,turn:i>=930&&i<960,spin:i>=1420&&i<1640,...(i>=1380?{weight:0}:{})})},
};

const [scene,out]=process.argv.slice(2);
if(scene==='--list'||!SCENES[scene]||!out){
 for(const [id,s] of Object.entries(SCENES))console.log(`${id.padEnd(8)} ${s.about}`);
 process.exit(scene==='--list'?0:1);
}
const plan=SCENES[scene];
const e=new IceEngine();
if(plan.setup)e.configure({setup:plan.setup,...plan.configure});
for(const [k,v] of Object.entries(plan.engine??{}))e[k]=v;
e.start({mode:'free'});
e.state=createState(e.params,plan.start.speed);
e.state.pos={x:plan.start.x,y:plan.start.y};
for(const b of e.state.blade)b.contact={...e.state.pos};

const blade=b=>({contact:b.contact,tangent:b.tangent,tilt:b.tilt,weight:b.weight,normalLoad:b.normalLoad,inContact:b.inContact,latSlipAccel:b.latSlipAccel,longSpeed:b.longSpeed,demandRatio:b.demandRatio,code:b.code});
const frames=[],pushes=[],memory={};
let was=0;
for(let i=0;i<plan.seconds*TICKS;i++){
 const f=e.advance(plan.hands(i,e.state,memory),1),s=f.state;
 const speed=Math.hypot(s.vel.x,s.vel.y);
 if(s.strokeTime>was)pushes.push({tick:i,foot:s.strokeFoot,speed:+speed.toFixed(3),crossover:s.crossover});
 was=s.strokeTime;
 // What the bridge sends that a skater is drawn from; the rest of a frame is menus and scores.
 frames.push(JSON.parse(JSON.stringify({low:f.low,motion:f.motion,armStyle:f.armStyle,support:f.support,footPrep:f.footPrep,style:f.style,
  beat:f.beat??null,...('kept' in f?{kept:f.kept}:{}),pack:f.pack?{pose:f.pack.pose??null,line:f.pack.line??null}:null,
  boost:f.boost?{level:f.boost.level,breath:f.boost.breath}:null,
  state:{tick:s.tick,pos:s.pos,vel:s.vel,heading:s.heading,yawRate:s.yawRate,lean:s.lean,comZ:s.comZ,knee:s.knee,intAccel:s.intAccel,balanceError:s.balanceError,latAccel:s.latAccel,armsL:s.armsL,strokeTime:s.strokeTime,strokeFoot:s.strokeFoot,strokeScale:s.strokeScale,crossover:s.crossover,crossSide:s.crossSide,twist:s.twist,freeSwing:s.freeSwing,freeRaise:s.freeRaise,freeKnee:s.freeKnee,fallen:s.fallen,wind:s.wind,move:s.move,supportMode:s.supportMode,supportFoot:s.supportFoot,
   landed:s.landed?{tick:s.landed.tick,fall:s.landed.fall,stepOut:s.landed.stepOut,twoFoot:s.landed.twoFoot,revolutions:s.landed.revolutions,landingQuality:s.landed.landingQuality,direction:s.landed.direction,shortBy:s.landed.shortBy,height:s.landed.height}:null,
   jump:{phase:s.jump.phase,z:s.jump.z,vz:s.jump.vz,rotation:s.jump.rotation,inertia:s.jump.inertia,kind:s.jump.kind,t:s.jump.t,pushFrom:s.jump.pushFrom,direction:s.jump.direction},
   spin:{position:s.spin.position,inertia:s.spin.inertia,omega:s.spin.omega,variation:s.spin.variation},blade:s.blade.map(blade)}})));
}
const end=frames.at(-1).state;
writeFileSync(out,JSON.stringify({scene,about:plan.about,skin:SKINS.find(k=>k.name==='Northlight')??SKINS[0],pushes,frames}));
console.log(JSON.stringify({scene,ticks:frames.length,pushes:pushes.length,from:plan.start.speed,to:+Math.hypot(end.vel.x,end.vel.y).toFixed(2),end:{x:+end.pos.x.toFixed(1),y:+end.pos.y.toFixed(1)},
 bothBladesDown:+(frames.filter(f=>f.state.blade.every(b=>b.inContact)).length/frames.length).toFixed(3),leanPeak:+Math.max(...frames.map(f=>Math.abs(f.state.lean))).toFixed(3),fallen:frames.filter(f=>f.state.fallen).length}));

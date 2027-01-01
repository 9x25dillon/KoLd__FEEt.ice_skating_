// The owner's playtest of 2026-12-31: slow, held back in turns, spins that never started, a toe loop too hard to do,
// and nothing on screen to say why. Full Repertoire on Easy with the landing coach, through the engine.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {IceEngine} from '../bridge/engine.mjs';
import {RINK} from '../runtime/game/rink.js';

const pad=(stick=0,buttons={},arms=0)=>({hardware:{axes:[stick,0,arms,0],buttons:Array.from({length:17},(_,i)=>buttons[i]??0),keys:[],connected:true}});
const speed=e=>Math.hypot(e.state.vel.x,e.state.vel.y);
const A=0,Y=3,R3=11;
/** Gliding straight from mid-rink at `v` m/s. */
function gliding(v,options={}){
 const e=new IceEngine();
 e.configure({setup:'repertoire',assistance:1,beginner:true,cruise:false,easy:true,steady:'off',...options});
 e.start({mode:'free'});
 for(let k=0;k<60;k++)e.advance(pad(),1);
 e.state.pos.x=(RINK.minX+RINK.maxX)/2;e.state.pos.y=(RINK.minY+RINK.maxY)/2;
 const q=v/speed(e);e.state.vel.x*=q;e.state.vel.y*=q;
 return e;
}

test('holding push gets her to skating speed in seconds, and keeps some leg for later',()=>{
 const e=gliding(1);let at=null;
 for(let k=0;k<120*12&&at===null;k++){
  if(k%240===0){e.state.pos.x=(RINK.minX+RINK.maxX)/2;e.state.pos.y=(RINK.minY+RINK.maxY)/2;}
  e.advance(pad(.25,{[A]:1}),1);if(speed(e)>=4)at=k/120;
 }
 assert.ok(at!==null&&at<7,`4 m/s after ${at} s (17.5 before)`);
 assert.ok(e.state.legs>.9,`legs ${e.state.legs}`);
});

test('a full stick turns tighter than half a stick at speed',()=>{
 const quarter=stick=>{
  const e=gliding(5);let turned=0,last=Math.atan2(e.state.vel.y,e.state.vel.x);
  for(let k=0;k<1200;k++){e.advance(pad(stick,{[A]:1}),1);const c=Math.atan2(e.state.vel.y,e.state.vel.x);turned+=Math.atan2(Math.sin(c-last),Math.cos(c-last));last=c;if(Math.abs(turned)>=Math.PI/2)return k/120;}
  return Infinity;
 };
 const full=quarter(1),half=quarter(.5);
 assert.ok(full<3,`full stick: a quarter turn in ${full} s`);
 assert.ok(full<half*.7,`half a stick: ${half} s`);
});

/** Degrees her body is off the line she travels, forward or back. */
const off=e=>{const h=e.state.heading,v=e.state.vel,d=Math.abs(Math.atan2(h.x*v.y-h.y*v.x,h.x*v.x+h.y*v.y))*180/Math.PI;return Math.min(d,180-d);};

test('pushing round a curve, her body stays with her travel, and she stays up',()=>{
 for(const stick of [1,-1,.5]){
  const e=gliding(4.6);let worst=0;
  for(let k=0;k<1200;k++){
   if(k%200===0){e.state.pos.x=(RINK.minX+RINK.maxX)/2;e.state.pos.y=(RINK.minY+RINK.maxY)/2;}
   e.advance(pad(stick,{[A]:1}),1);worst=Math.max(worst,off(e));
  }
  assert.equal(e.state.fallen,false,`stick ${stick}`);
  assert.ok(worst<6,`stick ${stick}: ${worst.toFixed(0)} degrees off (it was 55, and then a fall)`);
 }
});

test('off the boards she comes round to skate along them, and a replay does the same',()=>{
 const e=gliding(3.5);
 e.start({mode:'free'});
 let hit=null;
 for(let k=0;k<120*20&&hit===null;k++){e.advance(pad(.12,{[A]:1}),1);if(off(e)>15)hit=k;}
 assert.ok(hit!==null,'she reaches the boards at an angle');
 for(let k=0;k<90;k++)e.advance(pad(0,{[A]:1}),1);
 assert.ok(off(e)<8,`${off(e).toFixed(0)} degrees off three quarters of a second later`);
 const clip=e.exportReplay(),end={pos:{...e.state.pos},heading:{...e.state.heading}};
 const r=new IceEngine();r.replay(clip);
 while(!r.finished&&!r.player.done)r.advance(pad(),1);
 assert.equal(r.player.divergence,null);
 assert.deepEqual({pos:r.state.pos,heading:r.state.heading},end);
});

test('a spin starts from a slow glide and goes round more than once; slower still, she is told why not',()=>{
 const e=gliding(1.6);let turned=0,last=Math.atan2(e.state.heading.y,e.state.heading.x);
 for(let k=0;k<480;k++){e.advance(pad(0,{[Y]:1}),1);const h=Math.atan2(e.state.heading.y,e.state.heading.x);turned+=Math.atan2(Math.sin(h-last),Math.cos(h-last));last=h;}
 assert.ok(Math.abs(turned)/(2*Math.PI)>3,`${(Math.abs(turned)/(2*Math.PI)).toFixed(1)} turns`);
 const slow=gliding(.8);
 slow.advance(pad(0,{[Y]:1}),4);
 assert.match(slow.snapshot().says,/^Spin needs more speed/);
 for(let k=0;k<60;k++)slow.advance(pad(),1);
 assert.match(slow.snapshot().says,/^Spin needs more speed/,'it outlasts the press');
 for(let k=0;k<400;k++)slow.advance(pad(),1);
 assert.equal(slow.snapshot().says,null);
});

test('one click of the toe pick on a glide is a toe loop, and with the arms wound up a double',()=>{
 for(const [v,stick] of [[3.3,0],[3.3,.6],[4.5,-.6],[6,0]])for(const arms of [0,1]){
  const e=gliding(v),where=`${v} m/s, stick ${stick}, arms ${arms}`;
  for(let k=0;k<30;k++)e.advance(pad(stick,{},arms),1);
  let kind=null,was=0,landed=null;
  for(let k=0;k<420;k++){
   e.advance(pad(stick,k<8?{[R3]:1}:{},k<20?arms:0),1);
   const phase=e.state.jump.phase;
   if(phase===2&&was!==2)kind=e.state.jump.kind;
   if(was===2&&phase!==2)landed??=e.state.landed.revolutions;
   was=phase;
  }
  assert.equal(kind,0,`${where}: a toe loop`);
  assert.equal(Math.round(landed),arms?2:1,where);
  assert.equal(e.state.fallen,false,where);
 }
 const slow=gliding(1.5);
 slow.advance(pad(0,{[R3]:1}),4);
 assert.match(slow.snapshot().says,/toe loop needs/i);
});

test('without the coach the toe pick is only a toe pick',()=>{
 const e=gliding(4,{beginner:false});
 for(let k=0;k<300;k++){e.advance(pad(0,k<8?{[R3]:1}:{}),1);assert.equal(e.state.jump.phase,0);}
});

test('her strokes have her arms in everyday skating, and a dance style waits for a glide',()=>{
 const e=gliding(4,{danceStyle:'modern'});let pushed=0;
 for(let k=0;k<120*6;k++){
  if(k%200===0){e.state.pos.x=(RINK.minX+RINK.maxX)/2;e.state.pos.y=(RINK.minY+RINK.maxY)/2;}
  e.advance(pad(.3,{[A]:1}),1);
  if(k<120||k%10)continue;
  const f=e.snapshot();pushed++;
  assert.equal(f.motion,null,`${k/120} s: ${f.motion?.clip}`);
  assert.equal(f.choreo.base,null,`${k/120} s: ${f.choreo.base?.label}`);
 }
 assert.ok(pushed>50);
 let danced=false;
 for(let k=0;k<120*4;k++){e.advance(pad(),1);danced||=e.snapshot().motion?.layer==='arms';}
 assert.ok(danced,'on a glide the style has her arms');
});

test('a jump taken off forward is a hop, and she is told how to make it a jump',()=>{
 const e=gliding(4);let was=0,said=null;
 for(let k=0;k<360&&!said;k++){
  e.advance({hardware:{axes:[0,0,0,0],buttons:Array.from({length:17},(_,i)=>i===7&&k<50?1:0),keys:[],connected:true}},1);
  if(was===2&&e.state.jump.phase!==2){e.advance(pad(),2);said=e.snapshot().says;}
  was=e.state.jump.phase;
 }
 assert.match(said,/hop.*backward/i);
});

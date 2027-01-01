// Glacier crossing (game/glacier.ts) through the Godot bridge: its venue, its frame, solid icebergs, a course a
// steady Beginner can finish, and the client wiring.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {IceEngine} from '../bridge/engine.mjs';
import {memoryFiles} from '../bridge/own-ghost.mjs';
import {GLACIER_GATES} from '../runtime/game/glacier.js';
import {venueById} from '../runtime/game/venues.js';
import {STONE_BODY} from '../runtime/game/rink.js';
import {NEUTRAL_INPUT} from '../runtime/sim/types.js';

const FJORD=venueById('glacier-fjord');

test('glacier mode opens on the Glacier Fjord with its icebergs, course and catalog',()=>{
 const e=new IceEngine(),snap=e.start({mode:'glacier'}),c=e.catalog();
 assert.equal(snap.venue,'glacier-fjord');
 assert.deepEqual(e.stones,FJORD.stones);
 assert.equal(snap.glacier.total,10);
 assert.equal(snap.glacier.index,0);
 assert.equal(c.glacierGates.length,10);
 assert.ok(c.glacierHazards.length&&c.glacierZones.length);
 assert.equal(e.start({mode:'free'}).glacier,null);
});

test('the iceberg on the route is solid, and she is warned before it',()=>{
 const berg=FJORD.stones[2],e=new IceEngine();
 e.configure({setup:'simulation'});e.start({mode:'glacier'});
 const s=e.state,reach=berg.r+STONE_BODY;
 s.pos={x:berg.x-reach-3,y:berg.y};s.heading={x:1,y:0};s.vel={x:6,y:0};
 for(const b of s.blade){b.tangent={x:1,y:0};b.contact={...s.pos};}
 assert.equal(e.snapshot().ahead,'stone');
 let closest=Infinity;
 for(let k=0;k<120;k++){e.tick({...NEUTRAL_INPUT,lean:0,weight:.5,knee:.4});closest=Math.min(closest,Math.hypot(e.state.pos.x-berg.x,e.state.pos.y-berg.y));}
 assert.ok(e.state.fallen);
 assert.ok(closest>=reach-.03,`skated into the ice: ${closest.toFixed(2)} of ${reach}`);
});

// Which way she leaves the start and each gate, as their angles say.
const WAY=[[1,0],[1,0],[0,1],[-1,0],[-1,0],[-1,0],[0,1],[1,0],[1,0],[1,0],[.88,.48]];
// A smooth line through the gates, followed with the stick alone. No trig: the same on every machine.
function skate(look,gain,files=null){
 const e=new IceEngine();if(files)e.ghostFiles=files;
 e.configure({beginner:true,setup:null,scheme:1,cruise:true});e.start({mode:'glacier'});
 const n=[{x:0,y:0},...GLACIER_GATES],end=n.at(-1),line=[];
 for(let i=0;i<n.length-1;i++)for(let j=0;j<40;j++){
  const t=j/40,a=n[i],b=n[i+1],l=Math.hypot(b.x-a.x,b.y-a.y),p={x:WAY[i][0]*l,y:WAY[i][1]*l},q={x:WAY[i+1][0]*l,y:WAY[i+1][1]*l},h=t*t*(3-2*t),u=t*(1-t)*(1-t),w=t*t*(t-1);
  line.push({x:a.x+(b.x-a.x)*h+p.x*u+q.x*w,y:a.y+(b.y-a.y)*h+p.y*u+q.y*w});
 }
 for(let j=0;j<12;j++)line.push({x:end.x+j*.4,y:end.y+j*.2});
 let at=0,falls=0,down=false;
 for(let k=0;k<60*30&&!e.glacier.done;k++){
  const s=e.state,from=i=>Math.hypot(line[i].x-s.pos.x,line[i].y-s.pos.y);
  for(let i=at;i<Math.min(line.length,at+60);i++)if(from(i)<from(at))at=i;
  let to=at;while(to<line.length-1&&from(to)<look)to++;
  const v=Math.hypot(s.vel.x,s.vel.y)||1,fx=s.vel.x/v,fy=s.vel.y/v,d=from(to)||1;
  const lx=line[to].x-s.pos.x,ly=line[to].y-s.pos.y,side=(fx*ly-fy*lx)/d;
  // Held further over the more she has to turn; hard over when the line is behind her.
  const off=fx*lx+fy*ly<0?4*Math.sign(side||1):Math.max(-4,Math.min(4,gain*side));
  const gate=e.glacier.target,near=gate.jump&&Math.hypot(gate.x-s.pos.x,gate.y-s.pos.y)<3.4;
  if(s.fallen&&!down)falls++;down=s.fallen;
  const m=Math.hypot(1,off);
  e.advance({lx:(fx-fy*off)/m,ly:(fy+fx*off)/m,push:s.fallen&&k%10===0,cycleJump:near&&s.jump.phase===0&&k%5===0},4);
 }
 return {done:e.glacier.done,cleared:e.glacier.cleared,index:e.glacier.index,falls,seconds:e.elapsed,race:e.snapshot().raceGhost,key:e.ownGhost.key};
}

test('a steady Beginner can finish the course, jumps and all',()=>{
 // Two readings of the line, short and long: the route forgives how it is steered.
 for(const look of [4,6]){
  const run=skate(look,4);
  assert.ok(run.done,`stopped at gate ${run.index} after ${run.seconds.toFixed(0)} s, looking ${look} m ahead`);
  assert.ok(run.cleared>=9,`cleared ${run.cleared} of 10`);
  assert.ok(run.falls<=1,`${run.falls} falls`);
 }
});

test('the best crossing skates beside the next one, gate by gate, and only a quicker one replaces her',()=>{
 const files=memoryFiles(),a=skate(4,4,files),b=skate(6,4,files);
 assert.equal(a.race.best,null);assert.ok(a.done&&b.done);
 assert.equal(b.race.message,'','she stopped matching her recording');
 const first=JSON.parse(files.read(a.key)).entries[a.key],gap=b.race.gap.value;
 assert.equal(first.timeline.length,GLACIER_GATES.length+1);
 // The gap at the last gate is the difference between the two finishes, and the quicker run is the one kept.
 assert.ok(Math.abs(b.seconds-a.seconds-gap)<.05,`gap ${gap}, times ${a.seconds} and ${b.seconds}`);
 assert.ok(Math.abs(first.finishTime-Math.min(a.seconds,b.seconds))<.05);
 assert.match(b.race.verdict,gap<0?/A new best/:/Your best is still/);
});

test('the Godot client has a door to it, draws it, coaches it and shows the warning',()=>{
 const read=f=>readFileSync(new URL('../scripts/'+f,import.meta.url),'utf8'),main=read('main.gd'),arena=read('arena.gd');
 assert.match(main,/start_game\("glacier"\)/);
 assert.match(main,/frame\.mode == "glacier"/);
 assert.match(main,/frame\.get\("ahead"/);
 assert.match(arena,/catalog\.get\("glacierGates",\[\]\) if mode == "glacier"/);
 assert.match(arena,/func add_glacier_course\(/);
});


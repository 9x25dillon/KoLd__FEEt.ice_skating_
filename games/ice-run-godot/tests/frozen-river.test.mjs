// The frozen river (game/venues.ts "frozen-river"; owner, 2026-12-11) through the Godot bridge:
// free skating may choose it, nothing else may, and its boulder stops her in live play.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {IceEngine} from '../bridge/engine.mjs';
import {venueById} from '../runtime/game/venues.js';
import {STONE_BODY,CRASH_SPEED} from '../runtime/game/rink.js';
import {EVENT,NEUTRAL_INPUT} from '../runtime/sim/types.js';

const STONE=venueById('frozen-river').stones[0];

test('free skating can choose the frozen river; it carries its stone, and the lakeside rink none',()=>{
 const e=new IceEngine();
 e.start({mode:'free',venue:'frozen-river'});
 assert.equal(e.snapshot().venue,'frozen-river');
 assert.equal(e.stones.length,1);
 e.start({mode:'free'});
 assert.equal(e.snapshot().venue,'outdoor-night','without a choice, free skating is where it always was');
 assert.deepEqual(e.stones,[]);
});

test('only free skating chooses its ice, and only a venue that exists',()=>{
 const e=new IceEngine();
 assert.throws(()=>e.start({mode:'lesson',venue:'frozen-river'}),/Unknown venue/);
 assert.throws(()=>e.start({mode:'free',venue:'no-such-river'}),/Unknown venue/);
});

test('gliding at the boulder in live play, she stops at its face and never inside it',()=>{
 const e=new IceEngine();
 e.start({mode:'free',venue:'frozen-river'});
 const s=e.state,reach=STONE.r+STONE_BODY;
 s.pos={x:STONE.x-reach-1,y:STONE.y};s.heading={x:1,y:0};s.vel={x:2.5,y:0};
 for(const b of s.blade){b.tangent={x:1,y:0};b.contact={...s.pos};}
 let closest=Infinity;
 for(let k=0;k<120;k++){
  e.advance({},2);
  closest=Math.min(closest,Math.hypot(e.state.pos.x-STONE.x,e.state.pos.y-STONE.y));
 }
 assert.ok(closest>=reach-.03,`came within ${closest.toFixed(3)} m of the stone's centre (reach ${reach})`);
 assert.ok(closest<reach+.05,'and she did reach it');
 assert.ok(e.state.vel.x<=0,'she comes back off it, or stands against it');
 assert.ok(!e.state.fallen,'Beginner mode takes her off the stone on her feet');
});

test('in Simulation nothing catches her: into the boulder at 6 m/s is a fall, at its face',()=>{
 const e=new IceEngine();
 e.configure({setup:'simulation'});
 e.start({mode:'free',venue:'frozen-river'});
 assert.equal(e.params.boardsAssistMode,0);
 const s=e.state,reach=STONE.r+STONE_BODY;
 s.pos={x:STONE.x-reach-1.5,y:STONE.y};s.heading={x:1,y:0};s.vel={x:6,y:0};
 for(const b of s.blade){b.tangent={x:1,y:0};b.contact={...s.pos};}
 assert.ok(6>CRASH_SPEED);
 let closest=Infinity;
 // A setup reads raw controller input in advance(); tick() takes the sim's own input, as pose_clip does.
 for(let k=0;k<120;k++){
  e.tick({...NEUTRAL_INPUT,lean:0,weight:.5,knee:.4});
  closest=Math.min(closest,Math.hypot(e.state.pos.x-STONE.x,e.state.pos.y-STONE.y));
 }
 assert.ok(e.state.fallen,'she is down');
 assert.ok(e.events.some(v=>v.type===EVENT.Fall),'and the sim called it a fall');
 assert.ok(closest>=reach-.03,`came within ${closest.toFixed(3)} m of the stone's centre (reach ${reach})`);
});

// Live play: advance() with the controller as the game sends it (Simulation and Explorer read the raw pad;
// the Beginner default takes the plain controls). The test above drives tick(); these drive what players do.
const FALL_COLLISION=5; // runtime/sim/types.js FALL.Collision: the boards, or a stone
const pad=(a=0)=>({hardware:{connected:true,axes:[0,0,0,0],buttons:[a,...Array(15).fill(0)],keys:[]}});
function liveAt(setup,{speed,miss=0,gap=1.5}){
 const e=new IceEngine();
 if(setup!=='beginner')e.configure({setup});
 e.start({mode:'free',venue:'frozen-river'});
 const s=e.state,reach=STONE.r+STONE_BODY;
 // Heading east, `miss` metres off the line through its centre: 0 is head-on, near `reach` a graze.
 s.pos={x:STONE.x-reach-gap,y:STONE.y+miss};s.heading={x:1,y:0};s.vel={x:speed,y:0};
 for(const b of s.blade){b.tangent={x:1,y:0};b.contact={...s.pos};}
 const controls=setup==='beginner'?()=>({}):pad;
 const run={e,reach,closest:Infinity,step(a=0){
  e.advance(controls(a),2);
  run.closest=Math.min(run.closest,Math.hypot(e.state.pos.x-STONE.x,e.state.pos.y-STONE.y));
 }};
 return run;
}

test('live play, Simulation: into the boulder at 6 m/s with the raw pad is a fall at its face, as tick() found',()=>{
 for(const setup of ['simulation','explorer']){
  const run=liveAt(setup,{speed:6});
  assert.equal(run.e.params.boardsAssistMode,0,`${setup}: nothing catches her`);
  for(let k=0;k<120;k++)run.step();
  assert.ok(run.e.state.fallen,`${setup}: she is down`);
  assert.equal(run.e.state.fallReason,FALL_COLLISION,`${setup}: and the stone put her there`);
  assert.ok(run.closest>=run.reach-.01,`${setup}: came within ${run.closest.toFixed(3)} m of its centre (reach ${run.reach})`);
 }
});

test('glancing or head-on, slow or fast, in every setup she never ends up inside the boulder (live play)',()=>{
 const reach=STONE.r+STONE_BODY;
 for(const setup of ['beginner','explorer','simulation'])for(const share of [0,.33,.61,.82,.92])for(const speed of [2,4,6,8]){
  const run=liveAt(setup,{speed,miss:reach*share});
  for(let k=0;k<120;k++)run.step();
  const at=`${setup}, ${speed} m/s, ${(reach*share).toFixed(2)} m off centre`;
  assert.ok(run.closest>=reach-.01,`${at}: came within ${run.closest.toFixed(3)} m of its centre (reach ${reach})`);
  assert.ok(run.closest<reach+(share>.9?.1:.05),`${at}: and did reach it`);
  // Only the part of her speed into the stone counts, and only past the boards' crash speed.
  if(run.e.state.fallReason===FALL_COLLISION)assert.ok(speed>CRASH_SPEED,`${at}: a collision fall below crash speed`);
  if(setup==='beginner')assert.ok(!run.e.state.fallen,`${at}: Beginner keeps her on her feet`);
 }
});

test('down at the boulder, one fresh press of A stands her up, and she skates on outside it (live play)',()=>{
 for(const setup of ['simulation','explorer']){
  const run=liveAt(setup,{speed:6});
  for(let k=0;k<200&&!run.e.state.fallen;k++)run.step();
  assert.ok(run.e.state.fallen,`${setup}: she went down`);
  for(let k=0;k<30;k++)run.step();
  assert.ok(run.e.state.fallen,`${setup}: and stays down until she chooses to get up`);
  run.step(1);
  assert.ok(run.e.events.some(v=>v.type===EVENT.Recovered),`${setup}: A stood her up`);
  assert.ok(!run.e.state.fallen);
  // Still facing the stone: her strokes take her into it at stroke speed, a bounce, never a fall or inside it.
  run.closest=Infinity;
  for(let k=0;k<300;k++)run.step(k%45<6?1:0);
  assert.ok(!run.e.state.fallen,`${setup}: she stays up`);
  assert.ok(run.closest>=run.reach-.01,`${setup}: came within ${run.closest.toFixed(3)} m of its centre`);
  assert.ok(Math.hypot(run.e.state.pos.x-STONE.x,run.e.state.pos.y-STONE.y)>run.reach+1,`${setup}: and skated off it`);
 }
});

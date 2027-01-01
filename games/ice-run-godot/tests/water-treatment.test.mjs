// The Water Treatment Works (game/venues.ts "water-treatment") through the Godot bridge: free skating may
// choose it, its four concrete stones are physical, and the arena has a dressing for each of them.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {IceEngine} from '../bridge/engine.mjs';
import {venueById} from '../runtime/game/venues.js';
import {STONE_BODY} from '../runtime/game/rink.js';
import {NEUTRAL_INPUT} from '../runtime/sim/types.js';

const WORKS=venueById('water-treatment');
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');

test('free skating can choose the works; it carries its four stones, and the lakeside rink none',()=>{
 const e=new IceEngine();
 e.start({mode:'free',venue:'water-treatment'});
 assert.equal(e.snapshot().venue,'water-treatment');
 assert.equal(e.stones.length,4);
 e.start({mode:'free'});
 assert.equal(e.snapshot().venue,'outdoor-night','without a choice, free skating is where it always was');
 assert.deepEqual(e.stones,[]);
 assert.throws(()=>e.start({mode:'lesson',venue:'water-treatment'}),/Unknown venue/);
});

test('gliding at the mixer pylon in live play, she stops at its face and never inside it',()=>{
 const e=new IceEngine();
 e.start({mode:'free',venue:'water-treatment'});
 const stone=WORKS.stones.find(s=>s.kind==='mixer');
 const s=e.state,reach=stone.r+STONE_BODY;
 s.pos={x:stone.x-reach-1,y:stone.y};s.heading={x:1,y:0};s.vel={x:2.5,y:0};
 for(const b of s.blade){b.tangent={x:1,y:0};b.contact={...s.pos};}
 let closest=Infinity;
 for(let k=0;k<120;k++){
  e.advance({},2);
  closest=Math.min(closest,Math.hypot(e.state.pos.x-stone.x,e.state.pos.y-stone.y));
 }
 assert.ok(closest>=reach-.03,`came within ${closest.toFixed(3)} m of the pylon's centre (reach ${reach})`);
 assert.ok(closest<reach+.05,'and she did reach it');
 assert.ok(!e.state.fallen,'Beginner mode takes her off the pylon on her feet');
});

test('every stone is a catwalk pier, the mixer or the aerator, and the sim treats each the same',()=>{
 const e=new IceEngine();
 e.start({mode:'free',venue:'water-treatment'});
 for(const stone of WORKS.stones){
  const s=e.state;
  const reach=stone.r+STONE_BODY;
  s.pos={x:stone.x,y:stone.y+reach+.9};s.heading={x:0,y:-1};s.vel={x:0,y:-2};
  for(const b of s.blade){b.tangent={x:0,y:-1};b.contact={...s.pos};}
  let closest=Infinity;
  for(let k=0;k<90;k++){e.tick({...NEUTRAL_INPUT,lean:0,weight:.5,knee:.4});closest=Math.min(closest,Math.hypot(e.state.pos.x-stone.x,e.state.pos.y-stone.y));}
  assert.ok(closest>=reach-.05,`${stone.kind} at ${stone.x},${stone.y}: came within ${closest.toFixed(3)} (reach ${reach.toFixed(3)})`);
 }
});

test('the arena dresses the works: a menu entry, a dusk branch, and one builder for each stone kind',()=>{
 const main=read('../scripts/main.gd'),arena=read('../scripts/arena.gd'),works=read('../scripts/treatment_works.gd');
 assert.match(main,/"venue":"water-treatment"/,'the exhibition page offers it');
 assert.match(arena,/bool\(v\.get\("works",false\)\)/,'apply_venue reads the works flag');
 assert.match(arena,/TreatmentWorks\.new\(self,dressing\)\.build\(/,'and builds the dressing');
 const bed=arena.match(/var count := mini\(stones\.size\(\), 4\) if (.*)/);
 assert.ok(bed,"the ice shader's boulder bed is chosen by venue");
 assert.doesNotMatch(bed[1],/on_works/,'its concrete piers are not boulders under the ice');
 for(const kind of new Set(WORKS.stones.map(s=>s.kind))) assert.match(works,new RegExp(`"${kind}":`),`a builder for ${kind}`);
 assert.doesNotMatch(works,/(?:pre)?load\("res:\/\/[^"]*sim\//,'presentation only: it loads nothing from sim/');
});

// The Glacial Tarn (game/venues.ts "alpine-tarn", game/padcourse.ts "glacial-tarn")
// through the Godot bridge: venue selection in free skate and lesson mode, all three granite
// erratics wired into collision, diegetic bubble-ring targets, and shader/arena parity.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {IceEngine} from '../bridge/engine.mjs';
import {venueById} from '../runtime/game/venues.js';
import {STONE_BODY,CRASH_SPEED} from '../runtime/game/rink.js';
import {EVENT,NEUTRAL_INPUT} from '../runtime/sim/types.js';

const TARN=venueById('alpine-tarn');

test('free skating can choose The Glacial Tarn with all three granite erratics',()=>{
 const e=new IceEngine();
 e.start({mode:'free',venue:'alpine-tarn'});
 assert.equal(e.snapshot().venue,'alpine-tarn');
 assert.equal(e.stones.length,3);
 assert.deepEqual(e.stones,TARN.stones);
});

test('glacial-tarn lesson automatically selects alpine-tarn venue, stones, and 5 bubble-ring stages',()=>{
 const e=new IceEngine();
 e.configure({setup:'explorer'});
 const snap=e.start({mode:'lesson',course:'glacial-tarn'});
 assert.equal(snap.venue,'alpine-tarn');
 assert.equal(e.stones.length,3);
 assert.equal(snap.tutorial.course,'glacial-tarn');
 assert.equal(snap.tutorial.total,5);
 assert.equal(snap.tutorial.title,'Read the Black Ice');
 // Advance one tick so place() populates the central methane bubble ring target.
 const next=e.advance({hardware:{axes:[0,0,0,0],buttons:Array(22).fill(0),keys:[],connected:true}},1);
 assert.equal(next.tutorial.targets.length,1);
 assert.equal(next.tutorial.targets[0].kind,'bubble');
 assert.equal(next.tutorial.targets[0].x,0);
 assert.equal(next.tutorial.targets[0].y,18);
});

test('all three granite erratics stop her in Beginner mode and cause a fall at 6 m/s in Simulation',()=>{
 for(const stone of TARN.stones){
  const e=new IceEngine();
  e.configure({setup:'simulation'});
  e.start({mode:'free',venue:'alpine-tarn'});
  const s=e.state,reach=stone.r+STONE_BODY;
  s.pos={x:stone.x-reach-1.5,y:stone.y};s.heading={x:1,y:0};s.vel={x:6,y:0};
  for(const b of s.blade){b.tangent={x:1,y:0};b.contact={...s.pos};}
  assert.ok(6>CRASH_SPEED);
  let closest=Infinity;
  for(let k=0;k<120;k++){
   e.tick({...NEUTRAL_INPUT,lean:0,weight:.5,knee:.4});
   closest=Math.min(closest,Math.hypot(e.state.pos.x-stone.x,e.state.pos.y-stone.y));
  }
  assert.ok(e.state.fallen,`stone at (${stone.x},${stone.y}) should cause a fall at 6 m/s`);
  assert.ok(e.events.some(v=>v.type===EVENT.Fall));
  assert.ok(closest>=reach-.03,`never penetrated stone at (${stone.x},${stone.y}): closest ${closest.toFixed(3)} vs ${reach}`);
 }
});

test('ice.gdshader and arena.gd support 4-stone uniform arrays, alpine tarn mode, and bubble guide rings',()=>{
 const shader=readFileSync(new URL('../shaders/ice.gdshader',import.meta.url),'utf8');
 const arena=readFileSync(new URL('../scripts/arena.gd',import.meta.url),'utf8');
 assert.match(shader,/uniform int stone_count = 0;/);
 assert.match(shader,/uniform vec3 stone_centres\[4\];/);
 assert.match(shader,/uniform vec3 stone_radii\[4\];/);
 assert.match(shader,/uniform float tarn_mode = 0\.0;/);
 assert.match(shader,/uniform int bubble_ring_count = 0;/);
 assert.match(shader,/uniform vec4 bubble_rings\[4\];/);
 assert.match(arena,/func add_tarn\(stones: Array\)/);
 assert.match(arena,/func add_alpine_ridges\(\)/);
 assert.match(arena,/func add_tarn_diamond_dust\(\)/);
 assert.match(arena,/bubble_ring_count/);
});

test('exportPoster on alpine-tarn uses the tarn theme and includes all three granite erratics',()=>{
 const e=new IceEngine();
 e.start({mode:'free',venue:'alpine-tarn'});
 e.advance({},2);
 const p=e.exportPoster();
 assert.equal(p.theme,'tarn');
 assert.equal((p.svg.match(/data-stone="true"/g)??[]).length,3);
});

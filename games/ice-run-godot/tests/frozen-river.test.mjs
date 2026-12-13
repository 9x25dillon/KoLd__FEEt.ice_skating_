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

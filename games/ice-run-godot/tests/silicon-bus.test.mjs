// The Silicon Bus (game/venues.ts "silicon-bus", game/circuit.ts) through the Godot bridge:
// circuit mode + Free Skate venue selection, 4 physical PCB components wired into collision,
// PCB poster theme, and shader/arena/ribbon contract checks.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {IceEngine} from '../bridge/engine.mjs';
import {venueById} from '../runtime/game/venues.js';
import {STONE_BODY,CRASH_SPEED} from '../runtime/game/rink.js';
import {EVENT,NEUTRAL_INPUT} from '../runtime/sim/types.js';

const BUS=venueById('silicon-bus');

test('circuit mode opens on The Silicon Bus with 4 PCB components, 6 copper pads, and live electrical telemetry',()=>{
 const e=new IceEngine();
 const snap=e.start({mode:'circuit'});
 assert.equal(snap.venue,'silicon-bus');
 assert.equal(e.stones.length,4);
 assert.deepEqual(e.stones,BUS.stones);
 assert.equal(snap.circuit.total,6);
 assert.equal(snap.circuit.cleared,0);
 assert.equal(snap.circuit.target.code,'PAD-01 · VCC');
 assert.ok(e.catalog().circuitNodes.length===6);
});

test('free skating can choose The Silicon Bus and export a PCB-themed SVG poster with IC footprints',()=>{
 const e=new IceEngine();
 e.start({mode:'free',venue:'silicon-bus'});
 assert.equal(e.snapshot().venue,'silicon-bus');
 e.advance({},2);
 const p=e.exportPoster();
 assert.equal(p.theme,'pcb');
 assert.equal((p.svg.match(/data-component="true"/g)??[]).length,4);
});

test('in Simulation skating into Processor U1 at 6 m/s causes a collision fall without penetrating the IC package',()=>{
 const chip=BUS.stones[0];
 const e=new IceEngine();
 e.configure({setup:'simulation'});
 e.start({mode:'circuit'});
 const s=e.state,reach=chip.r+STONE_BODY;
 s.pos={x:chip.x-reach-1.5,y:chip.y};s.heading={x:1,y:0};s.vel={x:6,y:0};
 for(const b of s.blade){b.tangent={x:1,y:0};b.contact={...s.pos};}
 assert.ok(6>CRASH_SPEED);
 let closest=Infinity;
 for(let k=0;k<120;k++){
  e.tick({...NEUTRAL_INPUT,lean:0,weight:.5,knee:.4});
  closest=Math.min(closest,Math.hypot(e.state.pos.x-chip.x,e.state.pos.y-chip.y));
 }
 assert.ok(e.state.fallen,'colliding with Processor U1 at 6 m/s is a fall');
 assert.ok(e.events.some(v=>v.type===EVENT.Fall));
 assert.ok(closest>=reach-.03,`never penetrated IC package: closest ${closest.toFixed(3)} vs ${reach}`);
});

test('ice.gdshader, arena.gd, ribbon.gd, and pose_lab.gd wire circuit_mode, macro PCB hardware, and cyan/gold traces',()=>{
 const shader=readFileSync(new URL('../shaders/ice.gdshader',import.meta.url),'utf8');
 const arena=readFileSync(new URL('../scripts/arena.gd',import.meta.url),'utf8');
 const ribbon=readFileSync(new URL('../scripts/ribbon.gd',import.meta.url),'utf8');
 const audio=readFileSync(new URL('../scripts/soundscape_audio.gd',import.meta.url),'utf8');
 const lab=readFileSync(new URL('../tools/pose_lab.gd',import.meta.url),'utf8');
 assert.match(shader,/uniform float circuit_mode = 0\.0;/);
 assert.match(shader,/uniform float circuit_pulse = 1\.0;/);
 assert.match(shader,/uniform float circuit_charge = 0\.25;/);
 assert.match(shader,/charge_arc/);
 assert.match(shader,/horizon_fade/);
 assert.match(shader,/fan_spokes/);
 assert.match(arena,/func add_circuit_board\(stones: Array\)/);
 assert.match(arena,/func add_circuit_bezel\(/);
 assert.match(arena,/func add_circuit_skyline\(/);
 assert.match(arena,/func add_circuit_charge_sparks\(/);
 assert.match(arena,/spark_mat\.billboard_keep_scale = true/);
 assert.match(arena,/TorusMesh\.new\(\)/);
 assert.match(arena,/DDR5/);
 assert.match(arena,/axial resistor/i);
 assert.match(arena,/circuit_trace_mat/);
 assert.match(arena,/if frame\.mode == "circuit":/);
 assert.match(ribbon,/on_circuit/);
 assert.match(lab,/setup_circuit_course/);
 assert.match(lab,/camera\.far = 260/);
 assert.match(audio,/venue_id == "silicon-bus"/);
 assert.match(audio,/arc_snap/);
 assert.doesNotMatch(audio,/var\s+\w+\s*:=\s*\w+\.get\(/);
});

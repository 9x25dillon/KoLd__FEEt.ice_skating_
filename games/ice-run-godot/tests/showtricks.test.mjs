import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {IceEngine} from '../bridge/engine.mjs';

const pad=(keys=[],on=[])=>({axes:[0,0,0,0],buttons:Array.from({length:16},(_,i)=>on.includes(i)?1:0),keys,connected:true});
// Free skate, pushing up to speed: with M held and let go every second and a half, or never.
function skate(setup,tricks){
 const e=new IceEngine();if(setup)e.configure({setup});e.start({mode:'free'});
 const digest=createHash('sha256'),names=new Set(),lines=[];
 for(let i=0;i<240;i++){
  const m=tricks&&i%36<4,push=i<120&&i%12===0;
  const f=e.advance(setup?{hardware:pad(m?['m']:[],push?[0]:[])}:{push,trick:m},6);
  digest.update(JSON.stringify(e.state));
  if(f.motion?.name){names.add(f.move);assert.equal(f.motion.layer,'full');if(f.motion.off&&f.motion.t>.1)lines.push(...f.trace.flat());}
 }
 return {digest:digest.digest('hex'),names,lines,replay:e.exportReplay()};
}
for(const setup of [null,'simulation','explorer','experimental','repertoire'])test(`${setup??'the original schemes'}: the trick button draws tricks and changes no tick of the run or its replay`,()=>{
 const off=skate(setup,false),on=skate(setup,true);
 assert.ok(on.names.size>=3,[...on.names].join(', '));assert.equal(off.names.size,0);
 assert.equal(on.digest,off.digest);assert.equal(on.replay,off.replay);
 assert.ok(on.lines.every(p=>!p.contact),'no line on the ice while her blades are off it');
});
test('a program that has ended, and a pair, take no tricks',()=>{
 const e=new IceEngine();e.start({mode:'pairs'});
 assert.equal(e.advance({trick:true},6).motion?.name,undefined);
 e.start({mode:'free'});assert.ok(e.advance({trick:true},6).motion.name);
 e.finished=true;assert.equal(e.snapshot().motion?.name,undefined);
});

// What the player's client gets, through bridge/host.mjs as Godot and Unreal both start it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

async function play(setup,mode,{keys=[],x=0,seconds}){
 const host=spawn(process.execPath,['--no-warnings',fileURLToPath(new URL('../bridge/host.mjs',import.meta.url)),mkdtempSync(join(tmpdir(),'edgework-steer-'))],{stdio:['pipe','pipe','inherit']});
 const waiting=[];createInterface({input:host.stdout}).on('line',l=>waiting.shift()?.(JSON.parse(l)));
 const ask=m=>new Promise((yes,no)=>{waiting.push(r=>r.error?no(Error(JSON.stringify(r.error))):yes(r.data));host.stdin.write(JSON.stringify(m)+'\n');});
 try{
  await ask({op:'configure',options:{setup,easy:true,beginner:true,cruise:true,scheme:3}});
  let f=await ask({op:'start',options:{mode}}),from=f.state.pos;
  for(let i=0;i<seconds*60;i++){f=await ask({op:'frame',ticks:2,controls:{hardware:{axes:[x,0,0,0],buttons:Array(16).fill(0),keys,connected:!keys.length}}});if(f.state.fallen)break;}
  return {f,from};
 }finally{host.stdin.end();host.kill();}
}

test('Rookie says "Hold A / left to follow the curve", and A follows it',async()=>{
 const a=await play('repertoire','rookie',{keys:['a'],seconds:3}),d=await play('repertoire','rookie',{keys:['d'],seconds:3});
 // The lane starts along +x and curves toward +y, her left and the screen's.
 assert.ok(a.f.state.pos.y-a.from.y>1,`A went ${(a.f.state.pos.y-a.from.y).toFixed(1)} m to the left`);
 assert.ok(d.f.state.pos.y-d.from.y<-1,`D went ${(d.f.state.pos.y-d.from.y).toFixed(1)} m to the left`);
});

test('a stick to the right goes to the screen\'s right in free skate',async()=>{
 const r=await play('repertoire','free',{x:.6,seconds:3});
 const side=(r.f.state.pos.y-r.from.y);
 assert.ok(side<-1,`${side.toFixed(1)} m to the left`);
});

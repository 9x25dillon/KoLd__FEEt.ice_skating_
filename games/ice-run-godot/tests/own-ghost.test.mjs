// Race your own ghost (bridge/own-ghost.mjs): the best run is kept, comes back after the game closes, skates exactly as
// it was skated, never touches the player's run, and is dropped with a message when it no longer matches.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {mkdtempSync,readdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {gzipSync,gunzipSync} from 'node:zlib';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {IceEngine} from '../bridge/engine.mjs';
import {memoryFiles} from '../bridge/own-ghost.mjs';
import {projectTrack,seracTrack} from '../runtime/game/serac-race.js';

const root=fileURLToPath(new URL('..',import.meta.url));
const hardware=(push,x=0)=>({connected:true,axes:[x,0,0,0],buttons:[push?1:0,...Array(16).fill(0)],keys:[]});
const track=seracTrack();
/** Down the mountain on the pad: aim at the middle a little ahead, and push while it works. `from` holds the pushes back.
 *  A script's stick is on the sim's side (left is plus); the host's is on the screen's. */
function steer(s,k,from,side=-1){
 const look=projectTrack(track,{x:s.pos.x+s.vel.x*.9,y:s.pos.y+s.vel.y*.9});
 return {hardware:hardware(k>=from&&k%40===0,Math.max(-1,Math.min(1,side*look.lateral*.6)))};
}
function descend(files,{from=0,race=true}={}){
 const e=new IceEngine();e.ghostFiles=files;
 e.configure({setup:'simulation',beginner:false,cruise:false,raceGhost:race});
 e.start({mode:'serac'});
 const frames=[];
 for(let k=0;k<120*90/2&&!e.finished;k++){const f=e.advance(steer(e.state,k,from),2);frames.push({pos:{...f.state.pos},gap:f.raceGhost.gap,ghost:f.ghost?{pos:{...f.ghost.state.pos},alpha:f.ghost.alpha}:null});}
 return {e,frames,last:e.snapshot()};
}

test('a first finish on the mountain is kept, and skates beside the next run exactly as it was',()=>{
 const files=memoryFiles(),first=descend(files);
 assert.ok(first.e.finished&&first.e.serac.ghostable,'the scripted run did not finish cleanly');
 assert.equal(first.last.ghost,null);
 assert.equal(first.last.raceGhost.best,null);
 assert.match(first.last.result.detail,/Your ghost will skate this run/);

 const second=descend(files,{from:150});
 assert.ok(second.e.finished&&second.e.serac.ghostable);
 const both=Math.min(first.frames.length,second.frames.length);
 for(let i=0;i<both;i++)assert.deepEqual(second.frames[i].ghost.pos,first.frames[i].pos,`tick ${2*i+2}`);
 assert.ok(second.e.serac.finishTime>first.e.serac.finishTime);
 assert.equal(second.last.raceGhost.gap.behind,true);
 assert.ok(Math.abs(second.last.raceGhost.gap.value-(second.e.serac.finishTime-first.e.serac.finishTime))<.02,`${second.last.raceGhost.gap.label}`);
 assert.match(second.last.result.detail,/Your best is still/);
 // On the start line she is inside the player, and only a hint.
 assert.ok(second.frames[0].ghost.alpha<.2);

 // The slower run did not replace her.
 assert.equal(JSON.parse(files.read(second.e.ownGhost.key)).entries[second.e.ownGhost.key].finishTime,first.e.serac.finishTime);
});

test('the ghost changes nothing about the run: same states with her on, off and absent',()=>{
 const files=memoryFiles();descend(files);
 const key=files.read,frozen={read:key,write(){}};
 const on=descend(frozen,{from:60}),off=descend(frozen,{from:60,race:false}),alone=descend(memoryFiles(),{from:60});
 assert.ok(on.frames[40].ghost);assert.equal(off.frames[40].ghost,null);
 assert.equal(on.e.recorder.lastDigest,off.e.recorder.lastDigest);
 assert.equal(on.e.recorder.lastDigest,alone.e.recorder.lastDigest);
});

test('a ghost that stops matching is taken off the ice with a message, and a finish replaces her',()=>{
 const files=memoryFiles(),first=descend(files),key=first.e.ownGhost.key,bent=JSON.parse(files.read(key));
 const frame=bent.entries[key].seracGhost.replay.frames[300];frame.digest=(frame.digest^1)>>>0;
 files.write(key,JSON.stringify(bent));
 const next=descend(files,{from:150});
 assert.ok(next.frames[140].ghost);
 assert.equal(next.frames[160].ghost,null);
 assert.equal(next.frames[160].gap,null);
 assert.match(next.last.raceGhost.message,/taken off the ice/);
 assert.equal(JSON.parse(files.read(key)).entries[key].finishTime,next.e.serac.finishTime);
});

test('Ice Run races on points, touches the boards, and each setup and Easy choice keeps its own ghost',()=>{
 const files=memoryFiles();
 const skate=(lean,easy=false)=>{
  const e=new IceEngine();e.ghostFiles=files;e.configure({beginner:true,setup:null,scheme:1,cruise:true,easy});e.start({mode:'timed'});
  let seen=0;
  for(let k=0;k<60*95&&!e.finished;k++){const f=e.advance({lean,lx:lean},2);if(f.ghost)seen++;}
  return {e,seen,last:e.snapshot()};
 };
 const first=skate(.16);
 assert.equal(first.seen,0);assert.ok(first.e.run.score>100);
 const again=skate(-.1);
 assert.ok(again.seen>60*89,`seen ${again.seen}: ${again.last.raceGhost.message}`);
 assert.equal(again.last.raceGhost.message,'');
 assert.equal(again.last.raceGhost.best,first.e.run.score);
 assert.equal(again.last.raceGhost.gap.value,again.e.run.score-first.e.run.score);
 const easy=new IceEngine();easy.ghostFiles=files;easy.configure({beginner:true,setup:null,scheme:1,cruise:true,easy:true});
 assert.equal(easy.start({mode:'timed'}).ghost,null,'an Easy run raced the standard ghost');
});

test('no ghost outside the races, and none beside a replay',()=>{
 const e=new IceEngine();
 for(const mode of ['free','rookie','circuit','floating'])assert.equal(e.start({mode}).raceGhost,null,mode);
 const run=descend(memoryFiles());
 const r=new IceEngine();r.replay(run.e.exportReplay());
 assert.equal(r.snapshot().raceGhost,null);assert.equal(r.snapshot().ghost,null);
});

/** The real host over its pipe, as the game runs it. */
async function host(dir,talk){
 const child=spawn(process.execPath,[join(root,'bridge/host.mjs'),dir],{stdio:['pipe','pipe','ignore']});
 const waiting=new Map();let id=0;
 createInterface({input:child.stdout}).on('line',l=>{const m=JSON.parse(l);waiting.get(m.id)?.(m);});
 const ask=req=>new Promise((done,fail)=>{id++;waiting.set(id,m=>m.ok?done(m.data):fail(Error(m.error)));child.stdin.write(JSON.stringify({id,...req})+'\n');});
 try{return await talk(ask);}finally{const gone=new Promise(r=>child.on('exit',r));child.stdin.end(JSON.stringify({id:0,op:'quit'})+'\n');await gone;}
}
test('she is there after the game closes, and a broken file says so',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'edgework-ghost-'));
 try{
  const open=ask=>ask({op:'configure',options:{setup:'simulation',beginner:false,cruise:false}}).then(()=>ask({op:'start',options:{mode:'serac'}}));
  const time=await host(dir,async ask=>{
   let f=await open(ask);
   for(let k=0;k<120*90/2&&!f.finished;k++)f=await ask({op:'frame',ticks:2,controls:steer(f.state,k,0,1)});
   assert.ok(f.finished);return f.serac.finishTime;
  });
  const files=readdirSync(join(dir,'best-ghosts'));
  assert.equal(files.length,1);assert.match(files[0],/^serac_.*\.json\.gz$/);
  await host(dir,async ask=>{const f=await open(ask);assert.equal(f.raceGhost.best,time);assert.ok(f.ghost);});
  const path=join(dir,'best-ghosts',files[0]),good=readFileSync(path);
  writeFileSync(path,good.subarray(0,good.length>>1));
  await host(dir,async ask=>{const f=await open(ask);assert.equal(f.ghost,null);assert.match(f.raceGhost.message,/damaged/);});
  const old=JSON.parse(gunzipSync(good));for(const x of Object.values(old.entries))x.simVersion='ice-lab-f64/1';
  writeFileSync(path,gzipSync(JSON.stringify(old)));
  await host(dir,async ask=>{const f=await open(ask);assert.equal(f.ghost,null);assert.match(f.raceGhost.message,/older physics/);});
 }finally{rmSync(dir,{recursive:true,force:true});}
});

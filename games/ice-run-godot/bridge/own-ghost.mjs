// Race your own ghost: the player's best run of a timed course, skated again beside them from its recorded inputs.
// The store (tools/ice-lab/game/race-ghost-store.ts) says what may be kept and loaded; this plays it and counts the gap.
// Presentation only: nothing here reaches the player's state, ice, score or replay.
import {ReplayPlayer} from '../runtime/sim/replay.js';
import {SIM_DT} from '../runtime/sim/params.js';
import {crc32} from '../runtime/sim/math.js';
import {act1Surface} from '../runtime/game/serac-act1v2.js';
import {SeracRace} from '../runtime/game/serac-race.js';
import {GlacierCourse,GLACIER_GATES} from '../runtime/game/glacier.js';
import {IceRun,LIGHTS,LIGHT_RADIUS,RUN_SECONDS} from '../runtime/game/run.js';
import {resolveRinkCollision} from '../runtime/game/rink.js';
import {emptyBestGhostStore,getBestGhost,ghostNamespaceKey,parseBestGhostStore,recordBestGhost,serializeBestGhostStore,computeSplitDelta} from '../runtime/game/race-ghost-store.js';

const version=value=>crc32(new TextEncoder().encode(JSON.stringify(value))).toString(16).padStart(8,'0');
const GATES=version(GLACIER_GATES),LIGHT_COURSE=version([LIGHTS,LIGHT_RADIUS,RUN_SECONDS]);
/** Nearer than this she would be drawn inside the player: there she is only a hint. m. */
const NEAR=.9,CLEAR=2.6,FAINT=.12;
/** s the ghost stays after her run ends. */
const LINGER=1.5;

/** What a race is: its course, and how far along it a run is. `points` races are won on score, the rest on time. */
const RACES={
 serac:{points:false,track:(_,id)=>({trackId:'serac-descent',trackVersion:id}),course:()=>new SeracRace(),
  start:(c,s)=>c.start(s),sample:(c,s)=>void c.step(s,SIM_DT),progress:c=>Math.floor(c.distance),time:c=>c.time,done:c=>c.finished},
 glacier:{points:false,track:()=>({trackId:'glacier-crossing',trackVersion:GATES}),course:()=>new GlacierCourse(),
  start:()=>{},sample:(c,s)=>c.sample(s,SIM_DT),progress:c=>c.index,time:null,done:c=>c.done},
 timed:{points:true,track:()=>({trackId:'ice-run',trackVersion:LIGHT_COURSE}),course:()=>new IceRun(),
  start:()=>{},sample:(c,s)=>void c.sample(s,SIM_DT),progress:c=>c.score,time:c=>RUN_SECONDS-c.seconds,done:c=>c.done},
};
export const GHOST_RACES=Object.keys(RACES);

/** Keeps files for the engine: `read(key)` gives the text or null, `write(key,text)` replaces it. In memory unless the host gives a disk. */
export const memoryFiles=()=>{const kept=new Map();return {read:k=>kept.get(k)??null,write:(k,v)=>void kept.set(k,v)};};

export class OwnGhostRace {
 /** `course` is the player's own course object, already started; the run is read from it and never changed. */
 constructor({mode,trackId,setup,easy,course,stones,files,enabled}){
  this.race=RACES[mode];this.mode=mode;this.course=course;this.stones=stones;this.files=files;this.enabled=enabled;
  this.namespace={mode,...this.race.track(null,trackId),setup:setup??'classic',easy};
  this.key=ghostNamespaceKey(this.namespace);
  this.ticks=0;this.timeline=[{progress:0,time:0}];this.ended=false;this.message='';this.news=null;this.gap=null;
  this.entry=null;this.player=null;
  this.load();
 }
 load(){
  const text=this.files.read(this.key);
  if(text===null)return;
  const {store,dropped}=parseBestGhostStore(text,{verify:false});
  this.entry=getBestGhost(store,this.namespace,{verify:false});
  const why=dropped[0]??this.entry.dropped;
  if(!this.entry.entry){this.entry=null;if(why)this.message=why.message;return;}
  this.best=this.race.points?this.entry.entry.score:this.entry.entry.finishTime;
  this.player=new ReplayPlayer(this.entry.replay,this.mode==='serac'?act1Surface():undefined);
  this.ghostCourse=this.race.course();this.race.start(this.ghostCourse,this.player.state);
  this.over=0;
 }
 get time(){return this.race.time?this.race.time(this.course):this.ticks*SIM_DT;}
 /** After the player's own tick and course. `recorder` is the run's replay so far, or null once it cannot be repeated. */
 tick(recorder){
  this.ticks++;
  this.skateGhost();
  if(this.ended)return;
  const progress=this.race.progress(this.course),last=this.timeline.at(-1);
  if(progress>last.progress)this.timeline.push({progress,time:this.time});
  this.measure(progress>last.progress,progress);
  if(this.race.done(this.course)){this.ended=true;this.keep(recorder);}
 }
 skateGhost(){
  const p=this.player;
  if(!p)return;
  if(p.done){this.over+=SIM_DT;return;}
  p.advance();
  // Never shown wrong: the first tick that is not the recorded one takes her off the ice and out of the race.
  if(p.divergence){this.player=null;this.gap=null;this.message='Your saved ghost no longer skates the way it did, so it was taken off the ice. Your next finish makes a new one.';this.stale=true;return;}
  // The boards and stones answer after a tick is recorded (bridge/engine.mjs recordTick), so they do here too.
  if(this.mode!=='serac')resolveRinkCollision(p.state,p.events,p.params,this.stones);
  this.race.sample(this.ghostCourse,p.state);
 }
 measure(moved,progress){
  if(!this.player)return;
  if(this.race.points){const d=this.course.score-this.ghostCourse.score;this.gap={ahead:d>0,behind:d<0,label:d===0?'level':`${d>0?'+':'−'}${Math.abs(d)} points`,value:d};return;}
  const line=this.entry.entry.timeline;
  if(moved){const s=computeSplitDelta(line,progress,this.time);if(s)this.split=s.deltaSeconds;}
  // Between marks the loss still shows: past the ghost's time for the next mark, she is at least that far behind.
  const next=line.find(m=>m.progress>progress),late=next?this.time-next.time:-Infinity;
  if(this.split===undefined&&late<=0)return;
  const d=Math.max(this.split??-Infinity,late),shown=Math.abs(d)<.005?0:d;
  this.gap={ahead:shown<0,behind:shown>0,label:shown===0?'level':`${shown>0?'+':'−'}${Math.abs(shown).toFixed(2)} s`,value:shown};
 }
 keep(recorder){
  const replay=recorder&&recorder.ticks===this.ticks?JSON.parse(recorder.toJson()):null;
  const mine=this.race.points?this.course.score:this.time;
  if(!replay||!(mine>0))return;
  const store=this.entry&&!this.stale?{...emptyBestGhostStore(),entries:{[this.key]:this.entry.entry}}:emptyBestGhostStore();
  const kept=recordBestGhost(store,{namespace:this.namespace,finishTime:this.time,...(this.race.points?{score:mine}:{}),replay,timeline:this.timeline,ghostable:true,savedAtUtc:new Date().toISOString()},{verify:false});
  if(!kept.updated)return;
  this.news={first:this.best===undefined,gain:this.best===undefined?0:Math.abs(this.best-mine)};
  this.files.write(this.key,serializeBestGhostStore(kept.store));
 }
 /** What the result says about it: one short sentence, or nothing. */
 verdict(){
  if(!this.ended)return '';
  if(this.news?.first)return 'Your ghost will skate this run beside you next time.';
  if(this.news)return this.race.points?`A new best, by ${this.news.gain} points.`:`A new best, by ${this.news.gain.toFixed(2)} s.`;
  return this.best===undefined?'':this.race.points?`Your best is still ${this.best} points.`:`Your best is still ${this.best.toFixed(2)} s.`;
 }
 /** How solid she is drawn at `pos`'s distance from her. */
 alpha(pos){
  const g=this.player.state.pos,d=Math.hypot(g.x-pos.x,g.y-pos.y),u=Math.min(1,Math.max(0,(d-NEAR)/(CLEAR-NEAR)));
  return (FAINT+(1-FAINT)*u*u*(3-2*u))*Math.max(0,1-this.over/LINGER);
 }
 status(){
  return {enabled:this.enabled,racing:Boolean(this.player),points:this.race.points,best:this.best??null,gap:this.enabled?this.gap:null,message:this.enabled?this.message:'',verdict:this.verdict()};
 }
}

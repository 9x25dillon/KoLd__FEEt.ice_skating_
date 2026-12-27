// bridge/pack.mjs — the fx pack on the bridge: the blade route, how they carry themselves, the characters'
// flourishes, the trick book (tools/ice-lab/game/pack.ts), and the catalogue its screens read.
//
// GUARDED. Every part is imported on its own and may be missing or broken: a runtime/ prepared before these
// modules existed, a mistake in one of them. The engine then skates exactly as it does without the pack, and
// `problems` says why. A tick that throws switches the pack off for the rest of the run instead of ending it.
//
// It reads the solver's state and never writes it. It asks for one thing: the breath a flourish costs, taken
// from the boost's reserve (game/breath.ts spend).
import {SIM_DT} from '../runtime/sim/params.js';

/** What could not be loaded or stopped working, in words. */
export const problems=[];
const part=async name=>{
 try{return await import(`../runtime/game/${name}.js`);}
 catch(error){problems.push(`${name}: ${error.message}`);return null;}
};
const [packed,books]=await Promise.all([part('pack'),part('pack-catalogue')]);

/** The modes the blade route is laid in. A lesson, a course and a drill have lines of their own to follow. */
const ROUTED=['free','career','composer','arcade','exhibition'];

export class PackRun {
 constructor(saved=null){
  this.pack=null;this.taken=0;
  // What outlives a run: whose way of moving the player chose, the route's rung, the trick record.
  this.keep={v:1,character:null,rung:0,ledger:null};
  try{
   const k=JSON.parse(saved??'null');
   if(k&&k.v===1)this.keep={v:1,character:typeof k.character==='string'?k.character:null,rung:Number.isInteger(k.rung)?k.rung:0,ledger:k.ledger??null};
  }catch{}
 }
 get here(){return packed!==null;}
 /** A fresh pack for the run `engine` has just laid. */
 start(engine){
  this.gather();this.pack=null;this.taken=0;
  if(!packed||['showcase','pairevent'].includes(engine.mode))return;
  try{
   const who=engine.who?.id??'',chosen=this.keep.character??'';
   const rival=who.startsWith('rival:')?who.slice(6):!who&&chosen.startsWith('rival:')?chosen.slice(6):null;
   const origin=rival?null:who.startsWith('created:')?engine.who.origin??null:chosen.startsWith('origin:')?chosen.slice(7):engine.career?.skater?.origin??null;
   const style=!who&&chosen.startsWith('style:')?chosen.slice(6):engine.style;
   this.pack=new packed.Pack({style,rival,origin,rung:this.keep.rung,ledger:this.keep.ledger});
   this.pack.route.on=ROUTED.includes(engine.mode);
  }catch(error){this.fail(error);}
 }
 /** After each solver tick, live or replayed. */
 tick(engine,params){
  if(!this.pack)return;
  try{
   const r=engine.routine,t=engine.beatGrid();
   this.pack.tick(engine.state,params,{
    boost:engine.boost.view(),element:r&&!r.done?r.current??null:null,stones:engine.stones,time:engine.elapsed,beat:t,
    expression:engine.armStyle??1,combo:engine.comboLinked??'',finished:Boolean(engine.finished),taken:this.taken,
   },SIM_DT);
   if(this.pack.breathOwed>0&&!engine.player)engine.boost.breath.spend(this.pack.breathOwed);
  }catch(error){this.fail(error);}
 }
 /** For the frame. `motion` is what the motion library is playing: a dance or a step clip has the arms already. */
 view(motion=null){
  this.taken=motion&&motion.pose?1:0;
  if(!this.pack)return null;
  try{return this.pack.view();}catch(error){this.fail(error);return null;}
 }
 /** Whose way of moving to skate with from the next run: an id from characters.ts, or null for the skater's own. */
 choose(id){
  if(id!==null&&(typeof id!=='string'||id.length>64||!books?.characterExists(id)))throw Error('Unknown character');
  this.keep.character=id;
 }
 /** Lay the line for one trick (game/trickbook.ts) until another is asked for; null goes back to the ladder. */
 practise(id){
  const want=id===null?null:books?.routeFor(id)??null;
  if(id!==null&&!want)throw Error('There is no line to lay for that one');
  this.pack?.route.ask(want);
 }
 /** One shelf of the catalogue: "tricks", "cast", "pairs" or "lines". */
 book(name){
  if(!books)throw Error('The fx pack is not in this runtime: run tools/prepare.mjs');
  this.gather();
  return books.shelf(name,{ledger:this.keep.ledger,character:this.keep.character});
 }
 gather(){if(this.pack){try{this.keep.rung=this.pack.route.ladder.rung;this.keep.ledger=this.pack.ledger.serialize();}catch{}}}
 serialize(){this.gather();return JSON.stringify(this.keep);}
 fail(error){problems.push(`run: ${error.message}`);this.pack=null;process.stderr.write(`fx pack off for this run: ${error.stack??error}\n`);}
}

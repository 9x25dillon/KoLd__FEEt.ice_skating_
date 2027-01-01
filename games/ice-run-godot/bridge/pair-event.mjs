// Optional pairs event adapter. Source runtime must be prepared before this mode is offered.
import {supportSignal} from '../runtime/sim/support.js';
import {footPrep} from '../runtime/game/footprep.js';
import {SIM_DT} from '../runtime/sim/params.js';
import {MOVE} from '../runtime/sim/types.js';
import {newSchemeState,screenTurns} from '../runtime/app/schemes.js';
let event,controls,devices,programs,elements,motion;
try {
 [event,controls,devices,programs,elements,motion]=await Promise.all([
  import('../runtime/game/pair-event.js'),import('../runtime/game/pair-controls.js'),import('../runtime/game/devices.js'),
  import('../runtime/game/pair-program.js'),import('../runtime/game/pair-elements.js'),import('../runtime/game/motion/pairs.js'),
 ]);
} catch(error) { process.stderr.write('Pairs event unavailable: '+error.message+'\n'); }
export class PairRun {
 static get available(){return Boolean(event&&controls&&devices&&programs&&elements&&motion);}
 static catalogue(){
  if(!this.available)throw Error('Prepare the current engine runtime to enable the pairs event.');
  return {elements:elements.PAIR_ELEMENTS,clips:motion.PAIR_CLIPS,programs:[programs.starterProgram('pairs'),programs.starterProgram('dance')],devices:devices.DEVICES};
 }
 static program(raw){if(!this.available)throw Error('Pairs event unavailable');return programs.parseProgram(raw);}
 static validate(raw){
  if(raw===undefined)return;
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Invalid pairs seats');
  for(const key of ['lead','partner','coach'])if(raw[key]!==null&&raw[key]!==undefined&&!devices.validPad(raw[key]))throw Error('Invalid '+key+' controller');
 }
 constructor(lead,params,options){
  if(!PairRun.available)throw Error('Pairs event unavailable: prepare the current runtime.');
  const discipline=options.discipline??'pairs';
  if(!['pairs','dance'].includes(discipline))throw Error('Unknown pairs discipline');
  this.event=new event.PairEvent({lead,params,discipline,program:options.pairProgram??null});
  this.maps=[new controls.PairControls(),new controls.PairControls(),new controls.PairControls()];
  this.seats=null;this.steer=[newSchemeState(),newSchemeState()];
 }
 input(fallback,lead,raw,screen=false){
  PairRun.validate(raw);
  const samples=['lead','partner','coach'].map(k=>raw?.[k]??devices.quietPad());
  const mapped=samples.map((p,i)=>this.maps[i].read(p,devices.settingsFor(p.settings)));
  // Each skater's stick by the screen, as the single skater's is (app/schemes.ts screenTurns).
  if(screen)[lead,this.event.partner].forEach((s,i)=>{const k=mapped[i].skate;mapped[i].skate=screenTurns(k,this.steer[i],s.flips,s.vel.x*s.heading.x+s.vel.y*s.heading.y,s.move!==MOVE.None);});
  this.seats={lead:mapped[0].intent,partner:samples[1].connected?mapped[1].intent:null,
   partnerSkate:samples[1].connected?mapped[1].skate:null,coach:samples[2].connected?mapped[2].coach:null};
  return this.event.leadInput(samples[0].connected?mapped[0].skate:fallback,lead,this.seats);
 }
 tick(lead){if(this.seats)this.event.tick(lead,this.seats,SIM_DT);}
 get done(){return this.event.done;}
 result(){return this.event.result();}
 view(){return this.event.view();}
 partner(){
  const state=this.event.partner,support=supportSignal(state),view=this.view();
  return {state,support,footPrep:footPrep(state,support),low:false,motion:view.bodies.partner,armStyle:1};
 }
}

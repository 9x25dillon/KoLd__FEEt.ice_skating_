// Assisted pairs performance, separate from recorded PairsSession. No replay or federation-score claim.
import { step } from "../sim/solver.ts";
import { IceGrid } from "../sim/ice.ts";
import type { Params } from "../sim/params.ts";
import { SIM_DT } from "../sim/params.ts";
import { NEUTRAL_INPUT, MOVE } from "../sim/types.ts";
import type { SkaterState, SkatingInput, EdgeEvent } from "../sim/types.ts";
import { JUMP_PHASE } from "../sim/jump.ts";
import { clamp, len, atan2 } from "../sim/math.ts";
import { Breath, breathWork } from "./breath.ts";
import { resolveRinkCollision, rinkHit } from "./rink.ts";
import { elementsFor, PAIR_ELEMENT_BY_ID, readiness } from "./pair-elements.ts";
import { parseProgram } from "./pair-program.ts";
import { PAIR_CLIP_BY_ID, samplePair } from "./motion/pairs.ts";
import { IDLE_INTENT } from "./pair-types.ts";
import type { PairSeats, PairIntent, PairElement, PairEventView, PairProgram, Discipline, CueGrade, Couple, WheelDir } from "./pair-types.ts";
const DIRS:WheelDir[]=["up","right","down","left"];
const free=(s:SkaterState)=>!s.fallen&&s.jump.phase===JUMP_PHASE.None&&s.move===MOVE.None;
const grade=(gap:number):CueGrade=>gap<=.05?"as one":gap<=.11?"together":gap<=.2?"close":"apart";
const idle=():PairSeats=>({lead:{...IDLE_INTENT,shape:{x:0,y:0}},partner:null,partnerSkate:null,coach:null});
interface Active { e:PairElement; elapsed:number; quality:number; samples:number; steady:number; level:number; grade:CueGrade; failed:boolean; slot:number }
export class PairEvent {
  readonly partner:SkaterState;
  readonly params:Params;
  readonly ice:IceGrid;
  readonly discipline:Discipline;
  readonly program:PairProgram|null;
  readonly breaths=[new Breath(),new Breath()];
  events:EdgeEvent[]=[];
  elapsed=0;
  private lead:SkaterState;
  private seats:PairSeats=idle();
  private active:Active|null=null;
  private selected:string;
  private page=0;
  private cueTimes:[number|null,number|null]=[null,null];
  private previous:[boolean,boolean]=[false,false];
  private automaticWas=true;
  private leadCommand:SkatingInput={...NEUTRAL_INPUT};
  private points=0;
  private unisonTime=0;
  private harmony=1;
  private holding=0;
  private slotIndex=0;
  private slotPoints:Map<number,number>=new Map();
  private missed:Set<number>=new Set();
  private last:PairEventView["last"]=null;
  private lastUntil=0;
  private message="Offer hands with LB. Press A together when ready.";
  private coachWait=0;
  constructor(o:{lead:SkaterState;params:Params;discipline?:Discipline;program?:unknown}){
    this.lead=o.lead;this.partner=structuredClone(o.lead);this.params={...o.params};
    this.ice=new IceGrid(o.params.rinkHalfLength,o.params.rinkHalfWidth);
    this.discipline=o.discipline??"pairs";this.program=o.program==null?null:parseProgram(o.program);
    if(this.program&&this.program.discipline!==this.discipline)throw Error("Programme discipline does not match the event.");
    this.selected=elementsFor(this.discipline)[0].id;
    const dx=o.lead.heading.y*1.25,dy=-o.lead.heading.x*1.25;
    this.partner.pos.x+=dx;this.partner.pos.y+=dy;
    for(const b of this.partner.blade){b.contact.x+=dx;b.contact.y+=dy;}
  }
  get done():boolean{return this.program!==null&&this.elapsed>=this.program.seconds;}
  leadInput(input:SkatingInput,_lead:SkaterState,seats:PairSeats=this.seats):SkatingInput{
    this.leadCommand={...input};
    // During a partnered element A is a cue, not an unrelated push or jump.
    return this.active||seats.lead.join ? {...input,push:false,toe:false,turn:false,bracket:false,twizzle:false,spin:false,inaBauer:false,knee:.35,windup:0} : input;
  }
  private automatic():PairIntent{
    return {...this.seats.lead,shape:{...this.seats.lead.shape},wheel:null,change:0,tension:.55};
  }
  private couple(e:PairElement):Couple{
    const a=this.lead,b=this.partner,other=this.seats.partner??this.automatic();
    return {hold:this.seats.lead.join&&other.join?e.entry.holds[0]:"none",holdQuality:this.holding,
      speed:len(a.vel),partnerSpeed:len(b.vel),gap:len({x:a.pos.x-b.pos.x,y:a.pos.y-b.pos.y}),
      leadForward:a.vel.x*a.heading.x+a.vel.y*a.heading.y>=0,partnerForward:b.vel.x*b.heading.x+b.vel.y*b.heading.y>=0,
      curve:a.yawRate/Math.max(.2,len(a.vel)),leadFree:free(a),partnerFree:free(b)};
  }
  private follow():SkatingInput{
    const a=this.lead,b=this.partner;
    if(b.fallen)return {...NEUTRAL_INPUT,push:b.tick%120===0};
    const target={x:a.pos.x+a.heading.y*1.25,y:a.pos.y-a.heading.x*1.25};
    const hit=rinkHit(target.x,target.y);if(hit){target.x-=hit.nx*(hit.penetration+.6);target.y-=hit.ny*(hit.penetration+.6);}
    const ex=target.x-b.pos.x,ey=target.y-b.pos.y;
    const along=ex*b.heading.x+ey*b.heading.y,across=-b.heading.y*ex+b.heading.x*ey;
    const angle=atan2(b.heading.x*a.heading.y-b.heading.y*a.heading.x,b.heading.x*a.heading.x+b.heading.y*a.heading.y);
    const desired=clamp(len(a.vel)+along*.65,0,7),v=len(b.vel);
    return {...NEUTRAL_INPUT,lean:clamp(this.leadCommand.lean+across*.07+angle*.25,-.28,.28),knee:.35,
      push:v<desired-.15&&b.tick%60===0,pushPower:clamp((desired-v)*.55,.18,.7),brake:v>desired+.7||a.fallen};
  }
  private selection():PairElement|null{
    if(this.program){
      while(this.slotIndex<this.program.slots.length){
        const s=this.program.slots[this.slotIndex],e=PAIR_ELEMENT_BY_ID.get(s.element)!;
        if(this.elapsed>s.at+8&&!this.active){this.missed.add(this.slotIndex++);continue;}
        return e;
      }
      return null;
    }
    return PAIR_ELEMENT_BY_ID.get(this.selected)??null;
  }
  tick(lead:SkaterState,seats:PairSeats,dt=SIM_DT):void{
    if(this.done)return;
    this.lead=lead;this.seats=seats;this.elapsed+=dt;this.coachWait=Math.max(0,this.coachWait-dt);
    const automatic=seats.partner===null;
    if(automatic!==this.automaticWas){this.cueTimes=[null,null];this.previous=[seats.lead.cue,(seats.partner??IDLE_INTENT).cue];this.automaticWas=automatic;}
    const partnerIntent=seats.partner??this.automatic(),intents=[seats.lead,partnerIntent];
    this.events=[];
    step(this.partner,seats.partnerSkate??this.follow(),this.params,dt,this.events,this.ice);
    resolveRinkCollision(this.partner,this.events,this.params);
    const gap=len({x:lead.pos.x-this.partner.pos.x,y:lead.pos.y-this.partner.pos.y});
    this.harmony=clamp(1-Math.abs(len(lead.vel)-len(this.partner.vel))*.15-Math.abs(gap-1.25)*.2,0,1);
    this.holding=clamp(this.holding+(seats.lead.join&&partnerIntent.join&&gap<2.4&&free(lead)&&free(this.partner)?dt:-dt*4),0,1);
    if(len(lead.vel)>.7&&!lead.fallen&&!this.partner.fallen)this.unisonTime+=this.harmony*dt;
    for(let i=0;i<2;i++){
      const work=breathWork(i?this.partner:lead,this.params);work.boost=intents[i].boost&&this.breaths[i].canBoost?1:0;
      this.breaths[i].tick(work,dt);
    }
    if(seats.coach?.cheer&&this.coachWait===0){for(const b of this.breaths)b.reserve=Math.min(1,b.reserve+.025);this.coachWait=8;}
    const call=seats.lead.wheel??seats.coach?.call;
    const choices=elementsFor(this.discipline);
    if(!this.active&&!this.program){
      if(seats.lead.change)this.page=(this.page+seats.lead.change+Math.ceil(choices.length/4))%Math.ceil(choices.length/4);
      if(call){this.selected=choices[(this.page*4+DIRS.indexOf(call))%choices.length].id;this.cueTimes=[null,null];}
    }
    const e=this.selection();
    const fresh=intents.map((v,i)=>v.cue&&!this.previous[i]);
    this.previous=[seats.lead.cue,partnerIntent.cue];
    if(!this.active&&e){
      const ready=readiness(e,this.couple(e));
      const due=!this.program||this.elapsed>=this.program.slots[this.slotIndex].at-2;
      this.message=!due?"Follow the programme to the next entry.":ready.why||"Ready · press A together";
      if(ready.ready===1&&due&&this.breaths.every(b=>b.reserve>=e.breath)){
        for(let i=0;i<2;i++)if(fresh[i])this.cueTimes[i]=this.elapsed;
        if(automatic&&fresh[0])this.cueTimes[1]=this.elapsed;
        const [a,b]=this.cueTimes;
        const window=seats.coach?.count ? .5 : .45;
        if(a!==null&&b!==null){
          if(Math.abs(a-b)<=window){
            this.active={e,elapsed:0,quality:0,samples:0,steady:0,level:0,grade:grade(Math.abs(a-b)),failed:false,slot:this.slotIndex};
            this.breaths.forEach(x=>{x.reserve=Math.max(0,x.reserve-e.breath);});this.message=e.name;
          }else this.message="Press together · release A and try again";
          this.cueTimes=[null,null];
        }else for(let i=0;i<2;i++)if(this.cueTimes[i]!==null&&this.elapsed-this.cueTimes[i]!>window)this.cueTimes[i]=null;
      }else this.cueTimes=[null,null];
    }
    const a=this.active;
    if(a){
      a.elapsed+=dt;
      const band=a.e.band,steady=intents.every(i=>i.tension>=band[0]&&i.tension<=band[1]);
      const requiresHands=!a.e.entry.holds.includes("none")&&a.e.family!=="throw";
      if(lead.fallen||this.partner.fallen||(requiresHands&&(!seats.lead.join||!partnerIntent.join))){
        a.failed=true;a.elapsed=Math.max(a.elapsed,a.e.seconds.enter+a.e.seconds.hold);
      }
      a.steady+=steady?dt:0;a.quality+=(steady?.65:.2)+this.harmony*.35;a.samples++;
      const planned=this.program?.slots[a.slot]?.level??4;
      a.level=Math.min(planned,4,Math.floor(a.steady/Math.max(.3,(a.e.seconds.enter+a.e.seconds.hold)/4)));
      if(a.elapsed>=a.e.seconds.enter+a.e.seconds.hold+a.e.seconds.exit)this.finishElement(a);
    }
  }
  private finishElement(a:Active):void{
    const q=a.failed?0:clamp(a.quality/Math.max(1,a.samples),0,1),timing=a.grade==="as one"?1:a.grade==="together"?.9:a.grade==="close"?.75:.5;
    const points=Math.round(a.e.worth*(1+.12*a.level)*q*timing*100)/100;
    this.points+=points;this.last={code:a.e.code,name:a.e.name,points,grade:a.grade,level:a.level,say:a.failed?"Hands released · reset together":"Together · "+a.grade};
    this.lastUntil=this.elapsed+3;
    if(this.program){this.slotPoints.set(a.slot,points);this.slotIndex=a.slot+1;}
    this.active=null;this.cueTimes=[null,null];
  }
  view():PairEventView{
    const a=this.active,e=a?.e??this.selection(),partnerIntent=this.seats.partner??this.automatic();
    const phase=a?(a.elapsed<a.e.seconds.enter?"enter":a.elapsed<a.e.seconds.enter+a.e.seconds.hold?"hold":"exit"):null;
    const clip=a?PAIR_CLIP_BY_ID.get(a.e.clip):null,sample=a&&clip?samplePair(clip,a.elapsed):null;
    const ready=e?readiness(e,this.couple(e)):{ready:0,why:"Programme complete"};
    const choices=elementsFor(this.discipline);
    const viewSeat=(i:number,intent:PairIntent)=>({by:(i===0||this.seats.partner?"player":"event") as "player"|"event",join:intent.join,tension:intent.tension,boost:intent.boost,breath:this.breaths[i].view()});
    return {discipline:this.discipline,seats:{lead:viewSeat(0,this.seats.lead),partner:viewSeat(1,partnerIntent),coach:this.seats.coach!==null},
      hold:e&&this.holding>.2?e.entry.holds[0]:"none",holdQuality:this.holding,unison:this.harmony,
      offers:DIRS.map((dir,i)=>{const x=choices[(this.page*4+i)%choices.length],r=readiness(x,this.couple(x));return {dir,id:x.id,name:x.name,code:x.code,...r};}),
      element:e?{id:e.id,code:e.code,name:e.name,family:e.family,phase:phase==="hold"&&(e.family==="throw"||e.family==="twist")?"air":phase==="exit"&&e.family==="twist"?"catch":phase??(ready.ready===1?"cue":"approach"),
        t:a?phase==="enter"?a.elapsed:phase==="hold"?a.elapsed-e.seconds.enter:a.elapsed-e.seconds.enter-e.seconds.hold:0,
        of:phase==="enter"?e.seconds.enter:phase==="hold"?e.seconds.hold:phase==="exit"?e.seconds.exit:0,
        level:a?.level??0,features:e.features.map((name,i)=>({name,done:i<(a?.level??0)})),
        cue:{inSeconds:0,width:.45,lead:this.cueTimes[0],partner:this.cueTimes[1],grade:a?.grade??null},
        tension:{lead:this.seats.lead.tension,partner:partnerIntent.tension,band:e.band,steady:a?.steady??0},quality:a?a.quality/Math.max(1,a.samples):0}:null,
      bodies:{lead:sample?{layer:"arms",pose:sample.lead}:null,partner:sample?{layer:"full",pose:sample.partner}:null,place:sample?.place??null,links:sample?.links??[]},
      program:this.program?{name:this.program.name,clock:this.elapsed,seconds:this.program.seconds,index:this.slotIndex,slots:this.program.slots.map((s,i)=>{const x=PAIR_ELEMENT_BY_ID.get(s.element)!;return {name:x.name,code:x.code,at:s.at,state:this.missed.has(i)?"missed":this.slotPoints.has(i)?"done":a?.slot===i?"now":i===this.slotIndex?"next":"todo",points:this.slotPoints.get(i)??null};})}:null,
      score:{elements:this.points,unison:Math.round(this.unisonTime)/10,total:this.points+Math.round(this.unisonTime)/10},
      last:this.elapsed<this.lastUntil?this.last:null,say:this.message};
  }
  result(){return {title:"Pairs performance",detail:"Assisted choreography · "+this.points.toFixed(2)+" element points",score:this.view().score.total,unrecorded:true};}
}

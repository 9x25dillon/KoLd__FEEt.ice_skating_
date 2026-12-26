// Bounded, portable programme files. Rules below are authored game rules.
import type { PairProgram, ProgramSlot, Discipline, SegmentId } from "./pair-types.ts";
import { PAIR_ELEMENT_BY_ID, elementsFor } from "./pair-elements.ts";
export interface ProgramIssue {slot:number|null;message:string}
export function programIssues(raw:unknown):ProgramIssue[]{
  const errors:ProgramIssue[]=[];
  if(!raw||typeof raw!=="object")return [{slot:null,message:"A programme must be an object."}];
  const p=raw as PairProgram;
  const add=(message:string,slot:number|null=null)=>errors.push({slot,message});
  if(p.version!==1)add("Unsupported programme version.");
  if(typeof p.name!=="string"||!p.name.trim()||p.name.length>80)add("Name must contain 1–80 characters.");
  if(!["pairs","dance"].includes(p.discipline))add("Choose pairs or ice dance.");
  if(!["short","free","rhythm","freeDance","open"].includes(p.segment))add("Unknown segment.");
  if((p.discipline==="pairs"&&["rhythm","freeDance"].includes(p.segment))||(p.discipline==="dance"&&["short","free"].includes(p.segment)))add("Segment does not belong to this discipline.");
  if(!Number.isInteger(p.track)||p.track<0||p.track>999)add("Invalid music selection.");
  if(!Number.isFinite(p.seconds)||p.seconds<15||p.seconds>600)add("Duration must be 15–600 seconds.");
  if(typeof p.character!=="string"||p.character.length>64)add("Invalid character.");
  if(!Array.isArray(p.slots)||p.slots.length>32)return [...errors,{slot:null,message:"At most 32 elements are allowed."}];
  let ends=0;const seen=new Map<string,number>();
  p.slots.forEach((s,i)=>{
    if(!s||typeof s!=="object"){add("Invalid slot.",i);return;}
    const e=PAIR_ELEMENT_BY_ID.get(s.element);
    if(!e){add("Unknown element.",i);return;}
    if(e.discipline!=="both"&&e.discipline!==p.discipline)add("Element belongs to the other discipline.",i);
    if(!Number.isFinite(s.at)||s.at<ends-.0001)add("Elements must be ordered without overlapping.",i);
    ends=s.at+e.seconds.enter+e.seconds.hold+e.seconds.exit;
    if(ends>p.seconds)add("Element ends after the programme.",i);
    if(!Number.isInteger(s.level)||s.level<0||s.level>4)add("Level must be 0–4.",i);
    if(!Number.isFinite(s.x)||!Number.isFinite(s.y)||Math.abs(s.x)>18||s.y<0||s.y>36)add("Keep planned entries in the central ice.",i);
    seen.set(s.element,(seen.get(s.element)??0)+1);
    if(p.segment!=="open"&&(seen.get(s.element)??0)>2)add("Use more variety: at most two of each element.",i);
  });
  return errors;
}
export function parseProgram(raw:unknown):PairProgram{
  const errors=programIssues(raw);
  if(errors.length)throw Error(errors.map(e=>(e.slot===null?"":"Element "+(e.slot+1)+": ")+e.message).join(" "));
  const p=raw as PairProgram;
  return {version:1,name:p.name.trim(),discipline:p.discipline,segment:p.segment,track:p.track,seconds:p.seconds,character:p.character,
    slots:p.slots.map(s=>({element:s.element,at:s.at,level:s.level,x:s.x,y:s.y}))};
}
export function programWorth(p:PairProgram):number{
  return p.slots.reduce((sum,s)=>sum+(PAIR_ELEMENT_BY_ID.get(s.element)?.worth??0)*(1+.12*s.level),0);
}
export function blankProgram(discipline:Discipline="pairs",segment:SegmentId="open"):PairProgram {
  return {version:1,name:"Our programme",discipline,segment,track:0,seconds:180,character:"",slots:[]};
}
export function starterProgram(discipline:Discipline="pairs"):PairProgram{
  const p=blankProgram(discipline),choices=elementsFor(discipline).filter(e=>e.rung<=5).slice(0,6);
  return {...p,name:discipline==="pairs"?"Together on the ice":"A shared rhythm",slots:choices.map((e,i):ProgramSlot=>({element:e.id,at:8+i*22,level:1,x:i%2?8:-8,y:8+i*4}))};
}
export function snapToBeat(seconds:number,bpm:number,offset=0):number{
  if(!Number.isFinite(seconds)||!Number.isFinite(bpm)||bpm<=0||!Number.isFinite(offset))throw Error("Invalid beat grid.");
  return Math.max(0,Math.round((seconds-offset)*bpm/60)*60/bpm+offset);
}

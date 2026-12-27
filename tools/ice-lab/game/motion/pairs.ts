// Original paired presentation clips. Positions are assisted choreography, never solver forces.
import type { PairClip, PairElement, PairSample, PairKey, Place } from "../pair-types.ts";
import { PAIR_ELEMENTS } from "../pair-elements.ts";
import type { Pose, Vec3, Segment } from "./types.ts";
import { dir } from "./types.ts";
const rest:Pose={seg:{trunk:[0,1,0],head:[0,1,0],upperArmL:dir(-75,-28),forearmL:dir(-60,-18),upperArmR:dir(75,-28),forearmR:dir(60,-18)}};
function shape(e:PairElement):{lead:Pose;partner:Pose;place:Place}{
  const lifting=e.height>0,spiral=e.family==="deathSpiral",spin=e.family==="pairSpin"||e.family==="danceSpin";
  const lead:Pose={seg:{...rest.seg,upperArmR:dir(55,lifting?65:10),forearmR:dir(15,lifting?78:18),
    upperArmL:dir(-55,lifting?65:10),forearmL:dir(-15,lifting?78:18)},twist:8};
  const partner:Pose={pelvis:spiral?.35:.95,seg:{...rest.seg,
    trunk:dir(0,spiral?22:82),upperArmL:dir(-85,spin?15:8),forearmL:dir(-85,spin?35:18),
    upperArmR:dir(85,spin?15:8),forearmR:dir(85,spin?35:18),
    ...(lifting?{thighL:dir(-160,-24),shinL:dir(-160,-12),footL:dir(-160,0)}:{})}};
  return {lead,partner,place:{x:spiral?1.65:lifting?.45:1.15,y:.95+e.height,z:lifting?-.25:0,yaw:spin?180:0}};
}
function make(e:PairElement):PairClip{
  const shaped=shape(e),duration=e.seconds.enter+e.seconds.hold+e.seconds.exit;
  const home:Place={x:1.25,y:.95,z:0,yaw:0};
  const keys:PairKey[]=[
    {t:0,lead:rest,partner:rest,place:home},
    {t:e.seconds.enter,...shaped},
    {t:e.seconds.enter+e.seconds.hold,lead:shaped.lead,partner:shaped.partner,place:{...shaped.place,yaw:shaped.place.yaw+e.turns*360}},
    {t:duration,lead:rest,partner:rest,place:{...home,yaw:e.turns*360}},
  ];
  return {id:e.clip,name:e.name,family:e.family,duration,loop:false,keys,
    links:e.entry.holds.includes("none")||e.family==="throw"?[]:[{lead:"handR",to:e.height>0?"hipL":"handL",from:.12,until:.88}],
    note:e.note};
}
export const PAIR_CLIPS:readonly PairClip[]=PAIR_ELEMENTS.map(make);
export const PAIR_CLIP_BY_ID:ReadonlyMap<string,PairClip>=new Map(PAIR_CLIPS.map(c=>[c.id,c]));
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
function blend(a:Pose,b:Pose,t:number):Pose{
  const seg:Partial<Record<Segment,Vec3>>={};
  for(const name of new Set([...Object.keys(a.seg??{}),...Object.keys(b.seg??{})]) as Set<Segment>){
    const x=a.seg?.[name]??b.seg![name]!,y=b.seg?.[name]??x;
    const v=[mix(x[0],y[0],t),mix(x[1],y[1],t),mix(x[2],y[2],t)],length=Math.sqrt(v[0]*v[0]+v[1]*v[1]+v[2]*v[2]);
    seg[name]=length>1e-6?[v[0]/length,v[1]/length,v[2]/length]:x;
  }
  return {seg,twist:mix(a.twist??0,b.twist??0,t),...(a.pelvis!==undefined||b.pelvis!==undefined?{pelvis:mix(a.pelvis??.95,b.pelvis??.95,t)}:{})};
}
export function samplePair(c:PairClip,seconds:number):PairSample{
  const time=Math.max(0,Math.min(c.duration,seconds));
  let i=0;while(i<c.keys.length-2&&c.keys[i+1].t<time)i++;
  const a=c.keys[i],b=c.keys[i+1],u=Math.max(0,Math.min(1,(time-a.t)/Math.max(.001,b.t-a.t))),t=u*u*(3-2*u);
  const fraction=time/c.duration;
  return {lead:blend(a.lead,b.lead,t),partner:blend(a.partner,b.partner,t),
    place:{x:mix(a.place.x,b.place.x,t),y:mix(a.place.y,b.place.y,t),z:mix(a.place.z,b.place.z,t),yaw:mix(a.place.yaw,b.place.yaw,t)},
    links:c.links.filter(l=>fraction>=l.from&&fraction<=l.until)};
}

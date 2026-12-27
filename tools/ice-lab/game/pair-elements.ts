// Game catalogue. Difficulty, durations and points are authored, not a federation scale of values.
import type { PairElement, PairFamily, HoldId, Couple, Discipline } from "./pair-types.ts";
export interface Readiness {ready:number;why:string}
function element(id:string,code:string,name:string,family:PairFamily,discipline:Discipline|"both",rung:number,hold:HoldId="handInHand",turns=0):PairElement {
  const flight=family==="throw"||family==="twist",lift=family==="lift"||family==="danceLift";
  const spin=family==="pairSpin"||family==="danceSpin"||family==="deathSpiral";
  return {id,code,name,family,discipline,rung,turns,worth:2+rung*.65,
    features:lift?["held line","change of position","controlled rotation","soft exit"]:["matched entry","steady tension","clear position","matched exit"],
    entry:{speed:spin?[.2,4]:flight||lift?[2,6.5]:[.5,8],holds:[hold],leadForward:true,partnerForward:true,curve:spin?.06:0},
    seconds:{enter:flight?.65:.8,hold:flight?1.2:spin?4:lift?3:2.5,exit:.8},
    height:flight?1.05:lift?1.35:0,band:[.35,.75],breath:flight?.09:lift?.07:.035,
    clip:"pair."+id,note:"Assisted game choreography; not a validated coupled-body lift or an official judging model."};
}
const list:PairElement[]=[];
for(const [id,code,name,hold,group] of [
  ["lift.1","1Li","Armpit lift","armpit",1],["lift.2","2Li","Waist lift","waist",2],
  ["lift.3","3Li","Hand-to-hip lift","handToHip",3],["lift.4","4Li","Press lift","handToHand",4],
  ["lift.5t","5TLi","Toe lasso lift","lasso",5],["lift.5s","5SLi","Step lasso lift","lasso",5],
  ["lift.5b","5BLi","Backward lasso lift","lasso",5],["lift.5a","5ALi","Axel lasso lift","lasso",5],
  ["lift.5r","5RLi","Reverse lasso lift","lasso",5],
] as const)list.push({...element(id,code,name,"lift","pairs",group+2,hold,2),group});
for(let turns=1;turns<=4;turns++)list.push(element("twist."+turns,turns+"Tw",turns+"-rotation twist","twist","pairs",turns+3,"armToArm",turns));
for(const [slug,code,name] of [["t","T","toe loop"],["s","S","Salchow"],["lo","Lo","loop"],["f","F","flip"],["lz","Lz","Lutz"],["a","A","Axel"]] as const)
  for(let turns=1;turns<=4;turns++)list.push(element("throw."+turns+slug,turns+code+"Th","Throw "+turns+" "+name,"throw","pairs",Math.min(10,turns*2+1),"handInHand",turns));
for(const [id,code,name] of [["bi","BiDs","Backward inside"],["bo","BoDs","Backward outside"],["fi","FiDs","Forward inside"],["fo","FoDs","Forward outside"]] as const)
  list.push(element("ds."+id,code,name+" death spiral","deathSpiral","pairs",6,"pivot",2));
list.push(element("spin.pair","PSp","Pair spin","pairSpin","pairs",4,"embrace",3),element("spin.combo","PCoSp","Combination pair spin","pairSpin","pairs",6,"embrace",4));
for(let n=1;n<=3;n++)list.push(element("sbs.jump."+n,"SBS "+n,"Side-by-side "+n+"-rotation jumps","sideBySide","pairs",n*2,"none",n));
list.push(element("sbs.spin","SBS Sp","Side-by-side spins","sideBySide","pairs",4,"none",3),
  element("steps.pair","StSq","Pair step sequence","steps","pairs",4,"none"),element("choreo.pair","ChSq","Pair choreographic sequence","choreo","pairs",3));
for(const [slug,code,name] of [["stationary","StaLi","Stationary"],["straight","SlLi","Straight-line"],["curve","CuLi","Curve"],["rotational","RoLi","Rotational"]] as const)
  list.push(element("dance.lift."+slug,code,name+" dance lift","danceLift","dance",5,"waist",slug==="rotational"?2:0));
list.push(element("dance.spin","DSp","Dance spin","danceSpin","dance",4,"waltz",3),element("dance.spin.combo","CoDSp","Combination dance spin","danceSpin","dance",6,"waltz",4),
  element("dance.twizzles","SyTw","Synchronised twizzles","twizzles","dance",6,"none",3));
for(const [slug,code] of [["midline","MiSt"],["diagonal","DiSt"],["circular","CiSt"],["serpentine","SeSt"],["onefoot","OFT"]] as const)
  list.push(element("dance.steps."+slug,code,slug+" step sequence","steps","dance",4,"none"));
for(const [name,hold] of [["waltz","waltz"],["foxtrot","foxtrot"],["tango","waltz"],["kilian","kilian"]] as const)
  list.push(element("dance.pattern."+name,"PSt",name+" pattern","pattern","dance",3,hold));
for(const [slug,code,name] of [["lift","ChLi","Choreographic lift"],["slide","ChSl","Sliding movement"],["spin","ChSp","Spinning movement"],["twizzle","ChTw","Twizzling movement"],["hydroblade","ChHy","Hydroblade"],["assisted","ChAJ","Assisted jump"],["character","ChSt","Character steps"]] as const)
  list.push(element("dance.choreo."+slug,code,name,"choreo","dance",3,"handInHand"));
export const PAIR_ELEMENTS:readonly PairElement[]=list;
export const PAIR_ELEMENT_BY_ID:ReadonlyMap<string,PairElement>=new Map(list.map(e=>[e.id,e]));
export function elementsFor(discipline:Discipline):PairElement[]{return list.filter(e=>e.discipline==="both"||e.discipline===discipline);}
export function readiness(e:PairElement,c:Couple):Readiness{
  const checks:[boolean,string][]=[
    [c.leadFree&&c.partnerFree,"Settle on the ice"],
    [c.speed>=e.entry.speed[0]&&c.partnerSpeed>=e.entry.speed[0],"Build a little speed"],
    [c.speed<=e.entry.speed[1]&&c.partnerSpeed<=e.entry.speed[1],"Ease the pace"],
    [c.gap<2.4,"Come closer"],
    [e.entry.holds.includes("none")||e.entry.holds.includes(c.hold),"Offer hands together"],
    [e.entry.holds.includes("none")||c.holdQuality>.45,"Settle the handhold"],
  ];
  const why=checks.find(([ok])=>!ok)?.[1]??"";
  return {ready:checks.filter(([ok])=>ok).length/checks.length,why};
}

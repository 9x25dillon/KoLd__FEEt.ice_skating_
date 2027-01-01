// Character gestures are authored game art, not biographies or measured motion capture.
import type { Character, Motif, Occasion } from "./pack-types.ts";
import type { StyleId } from "./choreo.ts";
import { at, arms, even, line, pose } from "./motion/heritage.ts";
import type { Heritage } from "./motion/heritage.ts";
import type { Clip } from "./motion/types.ts";

type CastRow = readonly [string, string, string, StyleId, Motif, string, string, number];
const rows: readonly CastRow[] = [
  ["style:classical","Classical","A long line","classical","snow","c4e8ff","d8b881",8],
  ["style:contemporary","Contemporary","Across the current","contemporary","ink","74c6ce","f2b4b1",-14],
  ["style:athletic","Athletic","From the blade","athletic","sparks","ffac60","d9f5ff",4],
  ["style:showman","Showman","The final bow","showman","stars","d4a2ff","ffd37b",16],
  ["origin:rink-rat","Rink regular","Home on the ice","athletic","snow","91caff","fff1cc",6],
  ["origin:gymnast","Gymnast","Gather and rise","athletic","ribbons","ffa6be","c1f7ff",10],
  ["origin:ballet","Ballet","Quiet shoulders","classical","feathers","ffe0df","d8b881",-8],
  ["origin:hockey","Hockey","Drive through","athletic","sparks","73b8ed","f4efcf",4],
  ["origin:speed","Speed skater","Low and long","athletic","water","82d9ee","e0f8ff",-4],
  ["origin:roller","Roller skater","Round the corner","contemporary","ribbons","ca97ef","ffcc93",-12],
  ["origin:late-starter","Late starter","Room to breathe","classical","leaves","b9dca7","f9e2aa",6],
  ["rival:Ansa Merrow","Ansa Merrow","The frozen lake","classical","snow","a9d7f2","f8e9c4",-6],
  ["rival:Lio Tarrant","Lio Tarrant","A spark at dusk","showman","embers","ff9b72","ffe3ae",14],
  ["rival:Katya Vell","Katya Vell","Cut glass","athletic","glass","b6d3ed","eee5ff",10],
  ["rival:Noor Ashdown","Noor Ashdown","Ink in water","contemporary","ink","a6d7d0","e6c5f0",-18],
  ["rival:Remi Castellan","Remi Castellan","The open circle","showman","petals","f3a5c5","ffe8a5",18],
  ["rival:Teodora Wynn","Teodora Wynn","A winter branch","classical","leaves","bad6b6","eed3a1",-10],
  ["rival:Signe Ashby","Signe Ashby","Northern lights","contemporary","stars","8fe0c4","b7c4f5",12],
];

function gesture(row: CastRow, finish: boolean): Heritage {
  const [id,name,,style,,,,twist] = row;
  const weights: [number,number,number,number] = [.25,.25,.25,.25];
  weights[["classical","contemporary","athletic","showman"].indexOf(style)] = 1;
  return line({
    id: id.replace(/[^a-z0-9]+/gi,"-").toLowerCase() + (finish ? "-bow" : "-edge"),
    name: name + (finish ? " · closing line" : " · opening line"), era:"authored", turn:0,
    lead: [twist > 0 ? .3 : -.3, finish ? -.2 : .35, .8],
    on: finish ? ["finish","landing"] : ["edge","glide","push"], style:weights, hold:finish ? 2 : 1.1,
    note:"Original gesture: the arms arrive with momentum; support and jump inertia remain solver-owned.",
    keys:[
      at(0,pose([0,86],[0,88],even([80,-38],[65,-30]))),
      at(.55,pose([0,84],[0,88],arms([-85,finish ? -8 : 14],[-65,finish ? -12 : 22],[85,finish ? -12 : 8],[65,finish ? -16 : 18]),twist)),
      at(finish ? 2.4 : 1.6,pose([0,finish ? 78 : 86],[0,88],even([100,-28],[75,-18]),twist*.3)),
    ],
  },"gesture");
}
function make(row: CastRow): Character {
  const [id,name,title,style,motif,main,accent] = row;
  const flourish: Character["flourish"] = {};
  for (const on of ["takeoff","landing","spinIn","spinOut","turn","combo","finish"] as Occasion[])
    flourish[on] = {name:title + (on==="finish" ? " · bow" : " · "+on),power:on==="finish" ? .75 : .48,breath:on==="combo" ? .025 : .012};
  return {
    id,name,title,style,motif,palette:{main,accent,spark:"f1f8ff"},
    note:style==="athletic" ? "Compact arm pumps open into a checked landing." : "A restrained sweep follows the edge before settling into a clear line.",
    air:style==="classical" ? "tano" : style==="showman" ? "rippon" : "tuck",
    lines:[gesture(row,false),gesture(row,true)],flourish,
    trail:{width:style==="athletic" ? .075 : .055,seconds:1.15,wave:style==="contemporary" ? .3 : .12},
  };
}
export const CHARACTERS: readonly Character[] = rows.map(make);
export const CHARACTER_CLIPS: readonly Clip[] = CHARACTERS.flatMap(c=>c.lines.map(h=>h.clip));
const BY_ID = new Map(CHARACTERS.map(c=>[c.id,c]));
export function characterFor(o: {rival?:string|null;origin?:string|null;style?:string|null} = {}): Character {
  return (o.rival ? BY_ID.get("rival:"+o.rival) : undefined)
    ?? (o.origin ? BY_ID.get("origin:"+o.origin) : undefined)
    ?? BY_ID.get("style:"+(o.style??"classical")) ?? CHARACTERS[0];
}

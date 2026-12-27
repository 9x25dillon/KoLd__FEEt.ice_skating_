// Per-seat button edges are owned by one mapper, reset on a reconnect or a new event.
import { NEUTRAL_INPUT } from "../sim/types.ts";
import type { SkatingInput } from "../sim/types.ts";
import type { PairIntent, CoachIntent, WheelDir } from "./pair-types.ts";
import { IDLE_INTENT, IDLE_COACH } from "./pair-types.ts";
import type { PadSample, PadSettings } from "./devices.ts";
import { quietPad, tunePad } from "./devices.ts";
export interface PairControlView { intent:PairIntent; skate:SkatingInput; coach:CoachIntent }
export class PairControls {
  private previous:number[]=[];
  reset():void {this.previous=[];}
  read(raw:PadSample=quietPad(),settings?:PadSettings):PairControlView {
    const p=tunePad(raw,settings),b=p.buttons;
    const held=(i:number)=>(b[i]??0)>.5;
    const fresh=(i:number)=>held(i)&&(this.previous[i]??0)<=.5;
    const wheel=([12,15,13,14] as const).map((key,i)=>fresh(key)?(["up","right","down","left"] as WheelDir[])[i]:null).find(Boolean)??null;
    const intent:PairIntent=raw.connected ? {
      join:held(4),cue:held(0),tension:b[7]??0,shape:{x:p.axes[2],y:p.axes[3]},
      wheel,change:fresh(5)?1:fresh(6)?-1:0,boost:held(10),
    } : {...IDLE_INTENT,shape:{x:0,y:0}};
    const skate:SkatingInput={...NEUTRAL_INPUT,lean:p.axes[0]*.65,knee:.25+.55*(b[7]??0),weight:.5,
      push:fresh(2),brake:held(1),spin:held(3),turn:fresh(9),twizzle:fresh(11),
      carriage:Math.max(0,-p.axes[3]),windup:p.axes[2]};
    const coach:CoachIntent=raw.connected ? {
      call:wheel,accent:fresh(0),spot:{x:p.axes[0],y:p.axes[1]},count:held(4),cheer:fresh(3),
      camera:fresh(5)?0:fresh(2)?1:fresh(1)?2:fresh(11)?3:null,
    } : {...IDLE_COACH,spot:{x:0,y:0}};
    this.previous=[...b];
    return {intent,skate,coach};
  }
}

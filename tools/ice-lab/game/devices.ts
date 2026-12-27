// Standardised pad readings. USB identities are from the paused session, not a live hardware probe.
import { clamp } from "../sim/math.ts";
export interface Device {
  id:string; name:string; vendor:number; product:number; paddles:number; independentPaddles:boolean;
}
export const DEVICES: readonly Device[] = [
  {id:"elite-2",name:"Xbox Elite Series 2",vendor:0x045e,product:0x0b00,paddles:4,independentPaddles:true},
  {id:"fusion-pro-4",name:"PowerA FUSION Pro 4",vendor:0x20d6,product:0x400b,paddles:4,independentPaddles:false},
  {id:"standard",name:"Standard gamepad",vendor:0,product:0,paddles:0,independentPaddles:false},
];
export interface PadSettings {
  deadzone:number; outer:number; curve:number; triggerDeadzone:number; rumble:number;
  centre: readonly [number,number,number,number];
}
export const DEFAULT_PAD: PadSettings = {deadzone:.14,outer:.98,curve:1.35,triggerDeadzone:.04,rumble:.65,centre:[0,0,0,0]};
export interface PadSample { connected:boolean; axes:number[]; buttons:number[] }
const finite = (v:unknown): v is number => typeof v==="number" && Number.isFinite(v);
export function deviceFor(vendor:number,product:number): Device {
  return DEVICES.find(d=>d.vendor===vendor&&d.product===product) ?? DEVICES[DEVICES.length-1];
}
export function settingsFor(raw:unknown): PadSettings {
  const o=raw&&typeof raw==="object" ? raw as Partial<PadSettings> : {};
  const number=(v:unknown,fallback:number,lo:number,hi:number)=>finite(v)?clamp(v,lo,hi):fallback;
  const c=Array.isArray(o.centre)?o.centre:[];
  return {deadzone:number(o.deadzone,.14,.03,.4),outer:number(o.outer,.98,.7,1),
    curve:number(o.curve,1.35,1,2),triggerDeadzone:number(o.triggerDeadzone,.04,0,.3),
    rumble:number(o.rumble,.65,0,1),centre:[0,1,2,3].map(i=>number(c[i],0,-.2,.2)) as [number,number,number,number]};
}
export function validPad(raw:unknown): raw is PadSample {
  if (!raw||typeof raw!=="object") return false;
  const p=raw as PadSample;
  return typeof p.connected==="boolean" && Array.isArray(p.axes) && p.axes.length===4 &&
    p.axes.every(v=>finite(v)&&Math.abs(v)<=1) && Array.isArray(p.buttons) &&
    p.buttons.length>=17 && p.buttons.length<=32 && p.buttons.every(v=>finite(v)&&v>=0&&v<=1);
}
export function quietPad(): PadSample { return {connected:false,axes:[0,0,0,0],buttons:Array(17).fill(0)}; }
export function tunePad(raw:PadSample,config:PadSettings=DEFAULT_PAD): PadSample {
  if (!raw.connected) return quietPad();
  const s=settingsFor(config),axes=[0,0,0,0];
  for (let pair=0;pair<4;pair+=2) {
    const x=raw.axes[pair]-s.centre[pair],y=raw.axes[pair+1]-s.centre[pair+1],r=Math.sqrt(x*x+y*y);
    const u=clamp((r-s.deadzone)/(s.outer-s.deadzone),0,1);
    // A polynomial curve, so no engine-dependent power function reaches simulation inputs.
    const power=u*(1+(s.curve-1)*(u-1));
    if(r>0){axes[pair]=x/r*power;axes[pair+1]=y/r*power;}
  }
  const buttons=raw.buttons.map(v=>clamp(v,0,1));
  for(const i of [6,7])buttons[i]=clamp((buttons[i]-s.triggerDeadzone)/(1-s.triggerDeadzone),0,1);
  return {connected:true,axes,buttons};
}
export function remapConflicts(bindings:Readonly<Record<string,number>>): string[] {
  const seen=new Map<number,string>(),errors:string[]=[];
  for(const [action,button] of Object.entries(bindings)){
    if(!Number.isInteger(button)||button<0||button>31){errors.push(action+": invalid button");continue;}
    const other=seen.get(button);
    if(other)errors.push(action+" shares a button with "+other);else seen.set(button,action);
  }
  return errors;
}

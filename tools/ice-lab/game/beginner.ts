import type { Params } from "../sim/params.ts";
import type { SkaterState, SkatingInput } from "../sim/types.ts";
import { MOVE, FOOT } from "../sim/types.ts";
import { JUMP_PHASE, JUMP, JUMP_NONE } from "../sim/jump.ts";
import { GAME_PARAMS } from "./controls.ts";

// Explicit game assists; the lab preset and solver remain unchanged.
export const BEGINNER_PARAMS: Params = {
  ...GAME_PARAMS, fallError: 0.6, fallErrorTime: 0.9,
  landingShock: 0.3, strokePower: 4.4, jumpImpulse: 3.8,
};

/** Ticks between held pushes with the coach on, against 90 without: short strokes, one foot and then the other, like a sprint. */
export const COACH_PUSH_EVERY = 60;
/** The knee a coached push bends to, whatever the trigger asks: a straight-legged push hardly moves her. */
const COACH_PUSH_KNEE = 0.9;
/**
 * The most lean (share of maxLean) the coach passes on: less when slow, where the edge cannot hold it, and more with
 * speed, where it can. It was 0.12 + 0.032 v, up to 0.38, whatever the stick. MEASURED, a clumsy thumb on the owner's
 * settings, 28 minutes each: this one falls 0.6 times a minute. 0.08 + 0.08 v, up to 0.6, turns a fifth quicker and falls
 * six times as often.
 */
const coachLean = (speed: number) => Math.min(0.5, 0.03 + speed * 0.065);
/**
 * The coach's toe loop: at least `edge` s on the right foot, and until its blade is `tilt` rad over, or the turn has no
 * edge to start from; then `pick` and `release` s into the knee's bend. SEARCHED 2026-12-31 over both feet, both edges,
 * either way out of the turn and two leans, from 30 starts each (2.6 to 6.5 m/s, stick left, right and straight, pushing
 * or not): these landed 28 as toe loops. At a lean of 0.16 some never found the edge.
 */
const TOE_LOOP = { edge: 0.15, tilt: 0.09, lean: 0.24, pick: 0.3, release: 0.33, giveUp: 1.5 } as const;
/** m/s: below this she has nothing to jump with. */
const TOE_LOOP_SPEED = 2.5;

/** s after a push she is still stroking, and on both feet round a curve: a little over the gap between held pushes. */
const STROKING = 0.75;

/** Predict rotation using the same fixed-step inertia and ballistic equations as the solver. */
function touchdown(s: SkaterState, p: Params, carriage: number) {
  let z=s.jump.z, vz=s.jump.vz, inertia=s.jump.inertia, angle=s.jump.rotation;
  const dt=1/120, wanted=p.jumpInertiaTucked+(p.inertiaOpen-p.jumpInertiaTucked)*carriage;
  for(let i=0;i<240;i++) {
    inertia += Math.sign(wanted-inertia)*Math.min(Math.abs(wanted-inertia),p.inertiaPullRate*dt);
    angle += s.jump.angMomentum/inertia*dt;
    vz -= p.gravity*dt; z += vz*dt;
    if(z<=0) break;
  }
  return angle;
}

/** Owns an input sequence, never writes skater state or injects momentum. */
export class BeginnerCoach {
  /**
   * Full Repertoire's coaching (the owner's playtest, 2026-12-31): a deep knee in every push, lean that opens with speed,
   * and the toe loop on the toe pick. Off, she is coached as Beginner mode and pairs always were.
   */
  full = false;
  private loading = -1;
  /** The toe loop under way: the part she is in, seconds into it, and whether the arms were wound up when it was asked for. */
  private toeLoop: { part: "edge" | "turn" | "load"; t: number; double: boolean } | null = null;
  private wasAir = false;
  /** s since a push that took its turn from foot to foot; Infinity once they stop, or a foot is held. */
  private stroking = Infinity;
  private target = 0;
  message = "Build speed, then tap J / D-pad up for a spin jump";
  apply(raw: SkatingInput, s: SkaterState, p: Params, trick: boolean, dt: number): SkatingInput {
    const input={...raw}, speed=Math.hypot(s.vel.x,s.vel.y);
    if(s.fallen) { this.loading=-1; this.toeLoop=null; this.wasAir=false; this.message="Tap Space / A to get straight back up"; return input; }
    if(trick && this.loading<0 && s.move===MOVE.None && s.jump.phase===JUMP_PHASE.None) {
      if(speed>=2.5) { this.loading=0; this.message="Loading your spin jump…"; }
      else this.message="A little more speed — hold Space / A";
    }
    // The toe pick clicked on a glide, with no jump loading: the coach skates the whole toe loop.
    if(this.full && raw.toe && !this.toeLoop && this.loading<0 && raw.knee<p.jumpLoadKnee && s.move===MOVE.None && s.jump.phase===JUMP_PHASE.None) {
      if(speed>=TOE_LOOP_SPEED) this.toeLoop={ part: "edge", t: 0, double: Math.abs(raw.windup)>=p.windupThreshold };
      else this.message="A toe loop needs a little more speed — hold Space / A";
      input.toe=false;
    }
    if(this.toeLoop && s.jump.phase!==JUMP_PHASE.Air) this.skateToeLoop(input,s,dt);
    if(this.loading>=0 && s.jump.phase!==JUMP_PHASE.Air) {
      this.loading+=dt;
      input.knee=this.loading<0.32 ? 0.95 : 0;
      input.carriage=Math.min(0.95,0.28+speed*0.065);
      input.lean=0; input.pitch=0; input.weight=0.5;
      input.push=false; input.turn=false; input.spin=false; input.twizzle=false; input.inaBauer=false; input.toe=false;
      if(this.loading>=0.32) this.loading=-1;
    }
    const air=s.jump.phase===JUMP_PHASE.Air;
    if(air) {
      this.toeLoop=null;
      if(!this.wasAir) {
        const min=touchdown(s,p,1), max=touchdown(s,p,0);
        const unit=s.jump.kind<0 ? Math.PI : 2*Math.PI;
        const offset=s.jump.kind===JUMP.Axel ? Math.PI : 0;
        this.target=Math.floor((max-offset)/unit)*unit+offset;
        if(this.target<min) this.target=Math.round(((min+max)/2-offset)/unit)*unit+offset;
      }
      // Bisection picks arms-open amount that brings rotation onto a landing angle.
      let lo=0,hi=1;
      for(let i=0;i<12;i++) {
        const mid=(lo+hi)/2;
        if(touchdown(s,p,mid)>this.target) lo=mid; else hi=mid;
      }
      input.carriage=(lo+hi)/2; input.knee=0.9; input.weight=1; input.lean=0; input.pitch=0;
      this.message="Flying! Landing assist is checking your rotation";
    } else if(this.wasAir) this.message=s.landed.fall ? "You went for it. Tap Space / A and try again"
      // 28 of the owner's 35 takeoffs on 2026-12-31 were hops, and nothing said why.
      : this.full && s.landed.kind===JUMP_NONE ? "That was a hop. Turn backward first and it becomes a jump" : "Stuck the landing — build speed for another!";
    else if(this.loading<0 && !this.toeLoop) {
      // Reduce excessive digital lean demands while retaining the blade's real carve.
      const limit=this.full ? coachLean(speed) : Math.min(0.38,0.12+speed*0.032);
      input.lean=Math.max(-limit,Math.min(limit,input.lean));
      this.stroking=!input.push ? this.stroking+dt : input.pushFoot===undefined ? Infinity : 0;
      // Round a curve on one foot between pushes, the edge opens out; on both it holds. MEASURED: a full stick's quarter
      // turn at 4 m/s, 2.78 s to 2.45, and no more falls for it. Not with a bumper holding her on a foot, nor into a jump or a move.
      if(this.full && this.stroking<STROKING && Math.abs(input.lean)>0.05 && raw.knee<p.jumpLoadKnee && s.move===MOVE.None
        && s.jump.phase===JUMP_PHASE.None && !input.turn && !input.bracket && !input.spin && !input.twizzle && !input.inaBauer) input.weight=0.5;
      if(input.push) { input.knee=Math.max(input.knee,0.55); if(this.full) input.pushKnee=Math.max(input.pushKnee??0,COACH_PUSH_KNEE); }
    }
    this.wasAir=air;
    return input;
  }

  /** Right foot, inside edge; a three-turn to backward outside; bend, pick, up. Only inputs: the ice does the rest. */
  private skateToeLoop(input: SkatingInput, s: SkaterState, dt: number): void {
    const T=this.toeLoop!;
    T.t+=dt;
    Object.assign(input,{ push: false, brake: false, toe: false, turn: false, bracket: false, spin: false, twizzle: false, inaBauer: false,
      pitch: 0, knee: 0, carriage: 0, windup: 0, weight: FOOT.Right, lean: TOE_LOOP.lean });
    this.message="Toe loop…";
    const backward=s.vel.x*s.heading.x+s.vel.y*s.heading.y<0;
    const blade=s.blade[FOOT.Right];
    const ready=backward || (s.strokeTime<=0 && s.supportFoot===FOOT.Right && blade.inContact && blade.tilt>TOE_LOOP.tilt);
    if(T.part==="edge" && T.t>=TOE_LOOP.edge && ready) {
      if(!backward) input.turn=true;
      T.part=backward ? "load" : "turn"; T.t=0;
    } else if(T.part==="turn" && T.t>0.05 && s.move===MOVE.None) {
      if(backward) { T.part="load"; T.t=0; } else this.toeLoop=null;   // the turn would not go: hers again
    } else if(T.part==="load") {
      input.knee=T.t<TOE_LOOP.release ? 0.95 : 0; input.carriage=0.5;
      if(T.double && T.t>0.08) input.windup=1;
      input.toe=T.t>=TOE_LOOP.pick && T.t-dt<TOE_LOOP.pick;
    }
    if(T.t>TOE_LOOP.giveUp) this.toeLoop=null;
  }
}

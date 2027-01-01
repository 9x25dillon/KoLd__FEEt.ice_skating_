import {test} from 'node:test';
import assert from 'node:assert/strict';
import {IceEngine,emptyControls} from '../bridge/engine.mjs';
import {setupParams} from '../runtime/game/setups.js';
import {CareerState} from '../runtime/game/career.js';
import {createState,step} from '../runtime/sim/solver.js';
import {IceGrid} from '../runtime/sim/ice.js';
import {NEUTRAL_INPUT,MOVE,TURN_KIND,EVENT} from '../runtime/sim/types.js';
import {verifyReplay,parseReplay} from '../runtime/sim/replay.js';
import {JUMP_PHASE} from '../runtime/sim/jump.js';
import {readFileSync} from 'node:fs';
import {STEPS as STEPS_FOR_TESTS} from '../runtime/game/tutorial.js';
import {createHash} from 'node:crypto';

test('free skate says what happened after a landing or a fall (game/practicenote.ts), once each, and no other mode does',()=>{
 const e=new IceEngine();
 let f=e.start({mode:'free'});
 assert.equal(f.practiceNote,null,'a run starts with nothing to say');
 const t=e.state.tick;
 e.state.landed={...e.state.landed,tick:t+1,turned:1.02,shortBy:0,fall:false,stepOut:false,twoFoot:false};
 f=e.advance(emptyControls(),1);
 assert.deepEqual(f.practiceNote,{tick:t+1,title:'CLEAN LANDING',detail:'1.02 rotations'});
 e.state.fallen=true;e.state.fallReason=3;
 f=e.advance(emptyControls(),1);
 assert.deepEqual(f.practiceNote,{tick:e.state.tick,title:'DOWN',detail:'the toe pick caught the ice'});
 const once=f.practiceNote.tick;
 f=e.advance(emptyControls(),2);
 assert.equal(f.practiceNote.tick,once,'still down is the same fall');
 e.start({mode:'career',event:0});
 e.state.landed={...e.state.landed,tick:e.state.tick+1};
 assert.equal(e.advance(emptyControls(),1).practiceNote,null,'a program is not practice ice');
});

test('Godot host executes the exact Ice Lab solver across 240 input ticks',()=>{
 // A reference sheet of its own, the same shape engine.mjs gives its live
 // one: iceGridMode is on in GAME_PARAMS, so without this the reference path
 // and the engine's own tick() would silently disagree on friction.
 const engine=new IceEngine(),s=createState(engine.params,4.5),ice=new IceGrid(engine.params.rinkHalfLength,engine.params.rinkHalfWidth);
 for(let i=0;i<240;i++){
  const input={...NEUTRAL_INPUT,lean:.18*Math.sin(i*.013),knee:.45,weight:.5,push:i%90===0,carriage:.6};
  step(s,input,engine.params,1/120,[],ice);engine.tick(input);
  assert.deepEqual(engine.state,s,`solver state at tick ${i+1}`);
 }
 assert.equal(verifyReplay(parseReplay(engine.exportReplay())).divergence,null);
});

test('a completed spin reaches snapshot().spinLevel, the free-skate readout game/main.ts already has',()=>{
 // The exact carve-then-hold-then-release recipe tools/ice-lab/test/spin.test.ts
 // itself drives a spin with, fed through engine.tick() the same way the first
 // test in this file drives the solver directly (GAME_PARAMS already carries
 // movesMode 1, so a fresh 'free' engine can spin with no extra setup).
 const e=new IceEngine();
 assert.equal(e.snapshot().spinLevel,-1,'nothing scored yet');
 for(let i=0;i<240+400+120;i++){
  const t=i-240;
  const input={...NEUTRAL_INPUT,weight:0,lean:t<0?.3:0,knee:.45,spin:t>=0&&t<400};
  e.tick(input);
 }
 assert.notEqual(e.state.move,MOVE.Spin,'the spin has been released and exited');
 const level=e.snapshot().spinLevel;
 assert.ok(level>=0&&level<=4,`spinLevel should be a real, scored level, got ${level}`);
});

test('the frame carries game/footprep.ts beside the support signal',()=>{
 // Presentation only: skater.gd poses the free foot from it; nothing reads it back.
 const e=new IceEngine();
 for(let i=0;i<120;i++)e.tick({...NEUTRAL_INPUT,weight:0,lean:.3,knee:.5});
 const snap=e.snapshot();
 assert.ok(Array.isArray(snap.footPrep)&&snap.footPrep.length===2);
 for(const p of snap.footPrep){
  assert.ok(['none','beside','cross','under','held'].includes(p.pose));
  assert.ok(p.weight>=0&&p.weight<=1&&Number.isFinite(p.at.x)&&Number.isFinite(p.at.y)&&Number.isFinite(p.lift));
 }
 // On one foot with nothing pushed, the carrying blade is never prepared.
 assert.equal(snap.footPrep[0].pose,'none');
 const json=JSON.parse(JSON.stringify(snap));
 assert.deepEqual(json.footPrep,snap.footPrep,'survives the wire as plain JSON');
});

test("a turn's own kind reaches snapshot().move — the bridge used to say the bare 'Turn' for all six",()=>{
 // Fourteenth session (this file's own note in engine.mjs): the bridge never
 // broke Turn down the way game/main.ts's free-skate HUD already did. Direct
 // state, not a real entry: isolates the label mapping from turn-entry
 // physics tools/ice-lab/test/turn.test.ts already covers on its own.
 const e=new IceEngine();
 e.state.move=MOVE.Turn;
 e.state.turn.kind=TURN_KIND.ThreeTurn;e.state.turn.against=false;
 assert.equal(e.snapshot().move,'Three-turn');
 e.state.turn.kind=TURN_KIND.Mohawk;
 assert.equal(e.snapshot().move,'Mohawk');
 e.state.turn.kind=TURN_KIND.Bracket;e.state.turn.against=true;
 assert.equal(e.snapshot().move,'Bracket');
 e.state.turn.kind=TURN_KIND.Loop;e.state.turn.against=false;
 assert.equal(e.snapshot().move,'Loop');
 e.state.turn.kind=TURN_KIND.Rocker;
 assert.equal(e.snapshot().move,'Rocker');
 e.state.turn.kind=TURN_KIND.Counter;e.state.turn.against=true;
 assert.equal(e.snapshot().move,'Counter');
});

test('a physical combination reaches the HUD, then the finished Composer protocol without career rewards',()=>{
 // tools/ice-lab/test/combo.test.ts's recipe, at the toe loop's 6.8 m/s, through engine.tick().
 const e=new IceEngine();
 e.start({mode:'composer',sequence:['step']});
 e.state=createState(e.params,-6.8);
 let load=180,n=0,last=-1;const seen=new Set();
 for(let i=0;i<900;i++){
  const air=e.state.jump.phase===JUMP_PHASE.Air,k=i-load,loading=load>=0&&k>=0&&k<36;
  e.tick({...NEUTRAL_INPUT,lean:-.25,weight:1,knee:loading?.95:load>=0&&k>=36&&k<39?0:n===0&&i<180?.35:.8,
   carriage:!air&&(loading||k===36)?1:0,toe:load>=0&&k===34});
  if(e.snapshot().combo)seen.add(e.snapshot().combo);
  if(e.state.landed.tick!==last){last=e.state.landed.tick;load=n<1?i+90:-1;n++;}
 }
 assert.deepEqual([...seen],['4T+3T<'],'the game params rise higher than the lab preset: a quad, then an under-rotated triple');
 assert.equal(e.snapshot().combo,'','the flash must decay rather than stick forever');
 // End the rehearsal at the next sample, after the real physical landings.
 e.routine.elapsed=e.routine.event.seconds-1/120;
 e.tick({...NEUTRAL_INPUT});
 const protocol=e.snapshot().result.protocol;
 assert.equal(e.result.complete,false);
 assert.deepEqual(protocol.lines,['4T+3T<'],'one combination stays one element, with its under-rotation call intact');
 assert.ok(protocol.tes>0);
 assert.equal(protocol.tes,e.routine.sheet.tes);
 assert.equal(protocol.deductions,e.routine.deductions);
 assert.ok(Math.abs(protocol.tes+protocol.pcs-protocol.deductions-protocol.total)<.011);
 assert.equal(e.result.xp,0);
 assert.equal(e.career.profile.xp,0);
 e.start({mode:'free'});
 assert.equal(e.snapshot().result,null,'a fresh skate must not retain the previous sheet');
});

test('a foot change mid-spin reaches snapshot().footChange as a brief flash, then decays',()=>{
 // tools/ice-lab/test/spin.test.ts's own recipe for change_foot_by_jump,
 // driven through engine.tick() the same way the spinLevel test above does.
 const e=new IceEngine();
 let sawFlash=false;
 for(let i=0;i<240+900;i++){
  const t=i-240;
  const input={...NEUTRAL_INPUT,weight:0,lean:t<0?.3:0,knee:.7,toe:t===50,spin:t>=0&&t<900};
  e.tick(input);
  if(e.snapshot().footChange)sawFlash=true;
 }
 assert.ok(e.state.spin.changeCompletedTick>0,'the change must actually have completed');
 assert.ok(sawFlash,'footChange must flash true on the tick(s) right after it completes');
 for(let i=0;i<200;i++)e.tick({...NEUTRAL_INPUT,weight:0,lean:0,knee:.7});
 assert.equal(e.snapshot().footChange,false,'the flash must decay rather than stick forever');
});

test('bridge runs full physical choreography and persists earned progression',()=>{
 const e=new IceEngine();e.start({mode:'career',event:0});
 // A career program runs its full 75 s since 2026-11-02: 9,000 ticks, with room to spare.
 for(let i=0;i<9600&&!e.finished;i++){
  const c=emptyControls();c.kx=e.routine.index===1?-1:0;
  e.advance(c,1,e.routine.index===2);
 }
 assert.equal(e.routine.index,3);assert.equal(e.result.complete,true);assert.equal(e.career.medals[0],3);
 // sim/pcs.ts's own score, never reached the bridge snapshot before this.
 assert.ok(e.snapshot().routine.pcsScore.total>0,'a finished career routine must carry a real PCS score');
 const protocol=e.snapshot().result.protocol;
 assert.deepEqual(protocol.lines,[],'the opening routine has no jumps; presentation must handle an empty sheet');
 assert.equal(protocol.tes,0);
 assert.equal(protocol.pcs,e.routine.pcsScore.total);
 assert.equal(protocol.deductions,0);
 assert.equal(protocol.total,protocol.pcs);
 // Re-spaced floors (2026-11-02): a gold alone no longer opens Club debut; training does.
 const restored=new IceEngine(e.career.serialize());assert.equal(restored.career.unlocked,0);
 restored.train('balance');assert.equal(restored.career.profile.stats.balance,51);
 restored.train('edgeControl');restored.train('edgeControl');assert.equal(restored.career.unlocked,1);
 assert.throws(()=>restored.start({mode:'career',event:3}),/previous/);
});

test('authored programs validate and preserve order without granting career XP',()=>{
 const e=new IceEngine();assert.throws(()=>e.start({mode:'composer',sequence:['teleport']}));
 e.start({mode:'composer',sequence:['glide']});
 for(let i=0;i<200&&!e.finished;i++)e.advance({},2);
 assert.equal(e.finished,true);assert.equal(e.career.profile.xp,0);
 e.start({mode:'free'});assert.equal(e.finished,false);assert.equal(e.state.tick,0);
});

test('a step sequence is a real, composer-authorable element (sim/stepLevel.ts)',()=>{
 const e=new IceEngine();
 const hello=e.catalog();
 assert.ok(Object.hasOwn(hello.elements,'step'),'ELEMENTS.step must reach the catalog the Composer picker reads');
 // Costumes are the browser's own SKINS data, not a Godot copy: scripts/skater.gd recolours from these.
 // The four originals lead the list in order; the collections (#104) follow them.
 assert.deepEqual(hello.skins.slice(0,4).map(k=>k.id),['violet','aurora','solstice','northlight']);
 for(const k of hello.skins)for(const f of ['bodice','skirt','sleeve','trim','hair','skin','tights'])assert.match(k[f],/^#[0-9a-f]{6}$/,`${k.id}.${f}`);
 const snap=e.start({mode:'composer',sequence:['step']});
 assert.equal(snap.routine.sequence[0],'step');
 for(let i=0;i<50&&!e.finished;i++)e.advance({},2);
 assert.equal(e.routine.bestStepLevel,0,'no footwork driven: the honest zero, not an error');
});

test('replay playback does not grant progression or mutate the live recorder',()=>{
 const e=new IceEngine();for(let i=0;i<50;i++)e.advance({},2);
 const replay=e.exportReplay();const save=e.career.serialize();e.replay(replay);
 while(!e.finished)e.advance({},2);
 assert.equal(e.result.title,'Replay verified');assert.equal(e.career.serialize(),save);assert.equal(e.recorder.ticks,0);
});

test('protocol input validation rejects corrupt timing and controls',()=>{
 const e=new IceEngine();
 for(const ticks of [0,13,NaN,1.5])assert.throws(()=>e.advance({},ticks));
 assert.throws(()=>e.advance({kx:NaN}));assert.throws(()=>e.advance({push:'yes'}));assert.equal(e.state.tick,0);
});

test('every prepared module is sourced from the entire current Ice Lab tree',()=>{
 const manifest=JSON.parse(readFileSync(new URL('../runtime/source-manifest.json',import.meta.url),'utf8'));
 assert.ok(Object.keys(manifest).length>=44);
 for(const [path,hash] of Object.entries(manifest)){
  const source=readFileSync(new URL('../../../tools/ice-lab/'+path,import.meta.url));
  assert.equal(createHash('sha256').update(source).digest('hex'),hash,path);
 }
});

// Re-pinned 2026-11-05, deliberately: the bridge hands every mapped input to the steadying hand
// (game/steady.ts) at the setup's default, as the browser does, so the reference does too.
test('Full repertoire uses shared raw mapping in Godot, including batched taps and D replay', async()=>{
 const {gameInput}=await import('../runtime/game/controls.js');
 const {newSchemeState}=await import('../runtime/app/schemes.js');
 const {SteadyHand,steadyStrength,steadyDefault}=await import('../runtime/game/steady.js');
 const e=new IceEngine();e.configure({scheme:3,beginner:false,cruise:false});e.start({mode:'free'});
 const hand=new SteadyHand(steadyStrength(steadyDefault(null)));
 const s=createState(e.params,4.5),st=newSchemeState(),ice=new IceGrid(e.params.rinkHalfLength,e.params.rinkHalfWidth);
 const hardware={connected:true,axes:[-.5,0,0,0],buttons:Array(16).fill(0),keys:[]};hardware.buttons[7]=.38;
 for(let batch=0;batch<180;batch++){
  hardware.buttons[15]=batch===120?1:0;
  for(let i=0;i<2;i++){
   const {input}=gameInput({...emptyControls(),hardware},s,3,st,false,e.params,e.controllerProfile);
   step(s,hand.apply(input,s,e.params),e.params,1/120,[],ice);
  }
  e.advance({hardware},2);
  assert.deepEqual(e.state,s,`raw mapping parity, batch ${batch}`);
 }
 assert.equal(e.state.moveDone.detail,TURN_KIND.Rocker);
 const clip=parseReplay(e.exportReplay());assert.ok(clip.frames.every(f=>f.scheme==='D'));
 assert.equal(verifyReplay(clip).divergence,null);
});
test('controller profiles validate before replacing settings and raw payloads are bounded',()=>{
 const e=new IceEngine(),p=structuredClone(e.controllerProfile);
 p.leanGain=.4;[p.bindings.rocker,p.bindings.loop]=[p.bindings.loop,p.bindings.rocker];
 e.configure({scheme:3,controllerProfile:p});
 assert.equal(e.controllerProfile.leanGain,.4);
 assert.equal(e.snapshot().controllerBindings.find(b=>b.name==='Rocker turn').binding,'D-pad ↑');
 assert.throws(()=>e.configure({controllerProfile:{...p,deadzone:1}}));assert.deepEqual(e.controllerProfile,p);
 assert.throws(()=>e.advance({hardware:{axes:[NaN,0,0,0],buttons:[],keys:[],connected:true}},2));
 assert.throws(()=>e.advance({hardware:{axes:[0,0,0,0],buttons:[],keys:Array(65).fill('x'),connected:true}},2));
 assert.throws(()=>e.advance({},2));
});

for(const setup of ['simulation','explorer','experimental','repertoire']) test(`${setup} raw controls match browser mapping in batched Godot ticks`,async()=>{
 const {setupInput}=await import('../runtime/game/setups.js');
 const {newSchemeState}=await import('../runtime/app/schemes.js');
 const {SteadyHand,steadyStrength,steadyDefault}=await import('../runtime/game/steady.js');
 const e=new IceEngine();e.configure({setup,assistance:.75,beginner:false,cruise:false});e.start({mode:'free'});
 const hand=new SteadyHand(steadyStrength(steadyDefault(setup)));
 const s=createState(e.params,4.5),st=newSchemeState(),ice=new IceGrid(e.params.rinkHalfLength,e.params.rinkHalfWidth);
 const hardware={connected:true,axes:[-.35,0,setup==='simulation'?-.35:0,0],buttons:Array(16).fill(0),keys:[]};hardware.buttons[7]=.38;
 for(let batch=0;batch<120;batch++){
  hardware.buttons[0]=batch===20?1:0;
  hardware.buttons[10]=batch>=50&&batch<60?1:0;
  hardware.axes[2]=batch>=50&&batch<60?.5:setup==='simulation'?-.35:0;
  for(let i=0;i<2;i++){
   const {input}=setupInput({...emptyControls(),hardware},s,setup,st,e.params,e.controllerProfile,.75);
   step(s,hand.apply(input,s,e.params),e.params,1/120,[],ice);
  }
  e.advance({hardware},2);assert.deepEqual(e.state,s,`${setup}, batch ${batch}`);
 }
 assert.equal(e.snapshot().setup,setup);
 assert.equal(verifyReplay(parseReplay(e.exportReplay())).divergence,null);
});

test('simulation rejects extra gameplay assistance and setup validation is nonmutating',()=>{
 const e=new IceEngine();
 e.configure({setup:'simulation',beginner:true,cruise:true});e.start();
 assert.equal(e.beginner,false);assert.equal(e.cruise,false);assert.equal(e.params.jumpAssist,0);assert.equal(e.params.hypeMode,0);
 assert.throws(()=>e.configure({setup:'explorer',assistance:NaN}));assert.equal(e.setup,'simulation');
 assert.throws(()=>e.configure({setup:'unknown'}));assert.equal(e.setup,'simulation');
});

test('experimental keeps trigger-driven strokes when a saved preference requests Cruise',()=>{
 const e=new IceEngine();
 e.configure({setup:'experimental',beginner:true,cruise:true});e.start();
 assert.equal(e.beginner,false);assert.equal(e.cruise,false);
 assert.equal(e.snapshot().setup,'experimental');
});

test('arm focus: career trades balance for line, drills shrink it, every other mode has both',()=>{
 const e=new IceEngine(),base=e.start({mode:'free'});
 const full=e.params.internalMax;
 assert.equal(base.armStyle,1,'free skate carries the line');
 e.setArmFocus(0);e.start({mode:'career',event:0});
 assert.equal(e.params.internalMax,full,'Function is the full authority free skate has');
 assert.equal(e.routine.armExpression,0);assert.equal(e.snapshot().armStyle,0);
 e.setArmFocus(2);e.start({mode:'career',event:0});
 const raw=e.params.internalMax;
 assert.ok(raw<full,'Expression gives up authority');assert.equal(e.routine.armExpression,.5);
 e.career.recordDrill(2,100);e.start({mode:'career',event:0});
 assert.ok(e.params.internalMax>raw&&e.params.internalMax<full,'mastery narrows the trade, never removes it');
 assert.equal(e.routine.armExpression,1);
 e.start({mode:'free'});assert.equal(e.params.internalMax,full,'the choice never reaches free skate');
 const saved=CareerState.restore(e.career.serialize());
 assert.equal(saved.armFocus,2);assert.deepEqual(saved.armBest,[0,0,100]);
 assert.equal(saved.recordDrill(2,60),0,'only an improved drill counts');
 const old=JSON.parse(e.career.serialize());delete old.armFocus;delete old.armBest;
 assert.equal(CareerState.restore(JSON.stringify(old)).armFocus,1,'a save from before the drills still loads');
});

test('an arm drill scores the called line, finishes, and replays with its own params',()=>{
 const e=new IceEngine();e.setArmFocus(2);e.start({mode:'armdrill'});
 let i=0;
 while(!e.finished&&i<46*120){const d=e.drill;e.tick({...NEUTRAL_INPUT,lean:.2,weight:.5,knee:.4,push:i%90===0,carriage:d.done?0:d.wanted});i++;}
 assert.ok(e.finished,'the drill ends by itself');
 assert.ok(e.drill.score>=80,`following every call should score high: ${e.drill.score}`);
 assert.equal(e.career.armBest[2],e.drill.score);
 assert.equal(verifyReplay(parseReplay(e.exportReplay())).divergence,null);
 const f=new IceEngine();f.setArmFocus(2);f.start({mode:'armdrill'});
 for(let j=0;j<46*120&&!f.finished;j++)f.tick({...NEUTRAL_INPUT,lean:.2,weight:.5,knee:.4,push:j%90===0,carriage:f.drill.done?0:1-f.drill.wanted});
 assert.ok(f.drill.score<=20,`doing the opposite should score low: ${f.drill.score}`);
});

test('a lesson runs on its own setup, pays each step once, and a skip pays nothing',()=>{
 const e=new IceEngine();
 assert.throws(()=>e.start({mode:'lesson',course:'nope'}),/Unknown lesson/);
 e.configure({setup:'explorer'});
 assert.throws(()=>e.start({mode:'lesson',course:'experimental'}),/needs its own setup/);
 assert.equal(e.start({mode:'lesson',course:'explorer'}).tutorial.title,'Lean into a curve');
 const hardware={axes:[.5,0,0,0],buttons:Array(16).fill(0),keys:[],connected:true};
 for(let i=0;i<60;i++)e.advance({hardware},12);
 const f=e.snapshot();
 assert.equal(f.tutorial.index,1,'holding the stick passed the edge');
 assert.deepEqual(f.career.lessons,['edge']);
 assert.equal(f.career.xp,25);
 const total=f.tutorial.total;
 for(let i=1;i<total;i++)e.skipStep();
 assert.equal(e.finished,true);
 assert.match(e.result.detail,/skipped/);
 assert.equal(e.result.xp,25,'skips paid nothing');
 assert.equal(e.career.profile.xp,25);
 e.start({mode:'lesson',course:'explorer'});
 for(let i=0;i<60;i++)e.advance({hardware},12);
 assert.equal(e.career.profile.xp,25,'a second pass pays nothing');
});

test('the trust-the-ice lesson runs on every setup, and no lesson leaves a career mode behind it',()=>{
 const e=new IceEngine();
 for(const setup of ['simulation','explorer','experimental','diggate','repertoire']){
  e.configure({setup});
  const f=e.start({mode:'lesson',course:'trust'});
  assert.equal(f.tutorial.title,'Stand tall, let it carry you',setup);
  assert.ok(f.tutorial.how.length>20);
  assert.equal(e.params.internalMax,setupParams(setup).internalMax,'no arm trade-off in a lesson');
 }
 assert.throws(()=>new IceEngine().skipStep(),/No lesson/);
});

test('career prompts follow the setup, and every stat can be trained',()=>{
 const e=new IceEngine();e.configure({setup:'experimental'});
 const f=e.start({mode:'career',event:0});
 assert.match(f.routine.how,/Snap LT and RT/);
 assert.match(f.recover,/Snap a trigger/);
 e.configure({setup:'explorer'});
 assert.match(e.start({mode:'career',event:0}).routine.how,/A \/ Cross/);
 // Re-derived 2026-11-23 with the re-weighted overall (tools/ice-lab/game/career.ts EVENT_FLOORS).
 assert.deepEqual(e.snapshot().career.floors,[0,50.45,51.15,51.65,52.15,52.6,53.1,53.35,53.8,54.3,54.5,55,55.25,55.5,55.95]);
 assert.equal(e.snapshot().career.locks[0],'');
 e.career.profile={...e.career.profile,xp:1000};
 e.train('stamina');assert.equal(e.career.profile.stats.stamina,51);
 assert.throws(()=>e.train('luck'),/Unknown/);
});

test('a routine that ran out says which element stopped it',()=>{
 const e=new IceEngine();e.configure({setup:'experimental'});e.start({mode:'career',event:0});
 e.routine.elapsed=e.routine.event.seconds-.001;
 const hardware={axes:[0,0,0,0],buttons:Array(16).fill(0),keys:[],connected:true};
 e.advance({hardware},2);
 assert.equal(e.result.complete,false);
 assert.equal(e.result.stopped.element,'Opening glide');
 assert.match(e.result.stopped.how,/Snap LT and RT/);
});

test('a career run skates your plan, carries your rust, and shows the field only when finished',()=>{
 const e=new IceEngine();
 assert.throws(()=>e.setPlan(0,['glide']),/leaves out/);
 e.setPlan(0,['edge','glide','pose']);
 const f=e.start({mode:'career',event:0});
 assert.deepEqual(f.routine.sequence,['edge','glide','pose']);
 assert.deepEqual(f.career.plans[0],['edge','glide','pose']);
 assert.equal(f.career.field[0].length,5,'five rivals until you skate');
 e.career.rust={toe:0,edge:1};e.start({mode:'career',event:0});
 assert.equal(e.rusty.rust.edge,1);
 e.start({mode:'free'});assert.equal(e.rusty,null,'no rust outside a career');
 const w=e.career.weeks;e.drillFamily('edge');assert.equal(e.career.weeks,w-1);assert.equal(e.career.rust.edge,.75);
 assert.throws(()=>e.drillFamily('hop'),/Unknown/);
});

test('a worn career run replays exactly: wear reaches the clip as ordinary params',()=>{
 const e=new IceEngine();e.setup='simulation';e.career.wear={hip:.5,knee:.5,shoulder:.5};
 e.start({mode:'career',event:0});
 for(let i=0;i<120;i++)e.tick({...NEUTRAL_INPUT,lean:.2,knee:.4,weight:.5});
 assert.equal(verifyReplay(parseReplay(e.exportReplay())).divergence,null);
});

test('career wear: a fall costs the body as it happens, lowers the next run, and can be rested',()=>{
 const e=new IceEngine();e.setup='simulation';
 e.career.wear={hip:.5,knee:0,shoulder:0};
 e.start({mode:'free'});const free=e.params.balanceKd;
 e.start({mode:'career',event:0});
 assert.notEqual(e.params.balanceKd,free,'a worn hip lowers what career skates with');
 const stats=e.career.profile.stats.balance;
 const before=e.career.wear.hip;
 e.state.lean=e.params.fallLean+.05;
 e.tick({...NEUTRAL_INPUT});
 assert.ok(e.career.wear.hip>before,`wear ${e.career.wear.hip}`);
 assert.equal(e.career.profile.stats.balance,stats,'trained stats untouched');
 const after=e.career.wear.hip;e.tick({...NEUTRAL_INPUT});
 assert.equal(e.career.wear.hip,after,'one fall, once');
 const weeks=e.career.weeks;e.rest('hip');
 assert.equal(e.career.weeks,weeks-1);assert.ok(e.career.wear.hip<after);
 assert.throws(()=>e.rest('elbow'));
 assert.ok(e.catalog().bodyRegions.length===3);
 const snap=e.snapshot();assert.deepEqual(snap.career.wear,e.career.wear);
 e.start({mode:'free'});const w=e.career.wear.hip;e.state.lean=e.params.fallLean+.05;e.tick({...NEUTRAL_INPUT});
 assert.equal(e.career.wear.hip,w,'other modes cost the body nothing');
});

test("the steadying hand: the setup's default unless chosen, at once mid-run, recorded, and its replay verifies",()=>{
 const e=new IceEngine();
 for(const [setup,level] of [['simulation','off'],['experimental','off'],['diggate','off'],['explorer','light'],['repertoire','light']]){
  e.configure({setup});assert.equal(e.snapshot().steady.level,level,setup);
 }
 assert.deepEqual(e.catalog().steady.defaults,{simulation:'off',explorer:'light',experimental:'off',diggate:'off',repertoire:'light'});
 e.configure({steady:'firm'});assert.equal(e.steadyLevel(),'firm');assert.equal(e.hand.strength,1);
 e.configure({setup:'simulation'});assert.equal(e.steadyLevel(),'firm','a choice holds across setups');
 e.configure({steady:null});assert.equal(e.steadyLevel(),'off','back to the setup default');
 assert.throws(()=>e.configure({steady:'tight'}));assert.equal(e.steadyLevel(),'off');
 // Firm, a slow skater, the stick slammed: the hand holds the lean back and the replay records what it handed on.
 e.configure({setup:'explorer',steady:'firm'});e.start({mode:'free'});
 const hardware={connected:true,axes:[1,0,0,0],buttons:Array(16).fill(0),keys:[]};
 let held=0;
 for(let i=0;i<120;i++){const f=e.advance({hardware},2);held=Math.max(held,f.steady.held);}
 assert.ok(held>0,'it held');
 const b=e.snapshot().balance;
 assert.ok(b.edge>0&&b.fallLean>1&&b.limit<=b.edge+1e-9,JSON.stringify(b));
 assert.equal(verifyReplay(parseReplay(e.exportReplay())).divergence,null);
});

test("a lesson's travel steps reach the snapshot with their targets, and the offer comes after falls with the hand off",()=>{
 const e=new IceEngine();e.configure({setup:'simulation'});e.start({mode:'lesson',course:'trust'});
 const lap=STEPS_FOR_TESTS.findIndex(x=>x.id==='lap');
 while(e.lesson.index<lap)e.lesson.skip();
 const f=e.advance({hardware:{connected:true,axes:[0,0,0,0],buttons:Array(16).fill(0),keys:[]}},2);
 assert.equal(f.tutorial.stage,'Travel');
 assert.equal(f.tutorial.targets.length,2);
 assert.deepEqual(f.tutorial.target,f.tutorial.targets[0]);
 assert.equal(f.tutorial.offer,'');
 e.lesson.falls=2;
 assert.match(e.snapshot().tutorial.offer,/steadying hand/);
 e.configure({steady:'light'});
 assert.equal(e.snapshot().tutorial.offer,'','not once it is on');
});

test('the season has its story: chapters in the catalog, the coach in the snapshot, the ending in the result',()=>{
 const e=new IceEngine();
 const story=e.catalog().story;
 assert.equal(story.chapters.length,e.catalog().events.length);
 assert.equal(story.coach.name,'Mara Ellison');
 // Every season's field, best first: the national champion joins in season two, the world champion in season three.
 assert.deepEqual(story.cast.slice(0,3).map(c=>[c.name,c.season]),[['Signe Ashby',3],['Teodora Wynn',2],['Remi Castellan',1]]);
 assert.deepEqual(story.seasons.map(x=>x.title),['Your first season','The Nationals season','The World season']);
 assert.equal(e.snapshot().career.seasonNumber,1);
 const advice=e.snapshot().career.advice;
 assert.ok(Array.isArray(advice)&&advice.length>=1&&advice.length<=2,JSON.stringify(advice));
 // A career run that ends tells its chapter's ending; free skate tells none.
 e.configure({setup:null,scheme:1,beginner:true,cruise:true});e.start({mode:'career',event:0});
 for(let i=0;i<800&&!e.finished;i++)e.advance({...emptyControls(),kx:i>200&&i<500?-1:0},12,i>=500);
 assert.ok(e.finished,'the first event finishes');
 const r=e.snapshot().result;
 assert.ok(r.story.length>40,r.story);
 assert.equal(r.finale,'','no season ending before the championship');
});

test('the choreographer dances on the snapshot: a landing names its exit and the element call, a style is configured, a preview plays',()=>{
 // game/choreo.ts through the bridge: chosen from the landing record, carried in snapshot.choreo.
 const e=new IceEngine();
 e.configure({style:'showman'});
 e.start({mode:'free'});
 assert.equal(e.snapshot().choreo.style,'showman');
 assert.throws(()=>e.configure({style:'disco'}),/Unknown style/);
 assert.deepEqual(e.catalog().choreoStyles.map(s=>s.id),['classical','contemporary','athletic','showman']);
 // A clean triple Lutz, as the solver would leave it: the exit, the call, the GOE.
 e.state.landed={...e.state.landed,tick:e.state.tick+1,kind:4,revolutions:3,turned:3,landingQuality:.92,takeoffQuality:.8,height:.3,airTime:.5};
 e.tick({...NEUTRAL_INPUT});
 const s=e.snapshot();
 assert.equal(s.choreo.top.kind,'landing');
 assert.match(s.choreo.top.label,/^Flowing exit · Triple Lutz · Showman, the counter check/);
 assert.equal(s.element.label,'3Lz');
 assert.equal(s.element.tier,'flow');
 assert.equal(s.element.name,'Triple Lutz');
 assert.ok(Number.isFinite(s.element.goe),'the panel graded it');
 assert.ok(s.element.panel.length>=5&&s.element.panel.every(Number.isFinite),"every judge's mark is there");
 // The menu's preview: a fall onto the hip, no run needed.
 const fall=e.previewChoreo({what:'fall',variant:'boards'}).plan;
 assert.equal(fall.kind,'fall');assert.equal(fall.rel,'fall');assert.ok(fall.keys.length>=2&&fall.dur>1);
 assert.throws(()=>e.previewChoreo({what:'cartwheel'}),/Unknown preview/);
});

test('a replay dances as its run did: the same plans at the same ticks',()=>{
 const e=new IceEngine();
 e.start({mode:'free'});
 const live=[];
 for(let i=0;i<120;i++){const f=e.advance({kx:i%60<30?-.4:.4},6,false);live.push(JSON.stringify([f.choreo.base?.label??null,f.choreo.top?.label??null]));}
 const clip=e.exportReplay();
 e.replay(clip);
 const again=[];
 for(let i=0;i<120;i++){const f=e.advance({},6,false);again.push(JSON.stringify([f.choreo.base?.label??null,f.choreo.top?.label??null]));}
 assert.deepEqual(again,live);
});

test('the instant replay: a program names its highlight, and a replay seeks to its tick',()=>{
 const e=new IceEngine();
 e.start({mode:'free'});
 // A clean triple Lutz and a double toe loop: the Lutz scores more, so it is the highlight.
 for(const [kind,revolutions] of [[4,3],[0,2]]){
  for(let i=0;i<30;i++)e.tick({...NEUTRAL_INPUT});
  e.state.landed={...e.state.landed,tick:e.state.tick+1,kind,revolutions,turned:revolutions,landingQuality:.9,takeoffQuality:.8,height:.3,airTime:.5};
  e.tick({...NEUTRAL_INPUT});
 }
 assert.equal(e.bestElement.label,'3Lz');
 // Seeking runs a replay forward to a tick without a frame for each step. (A run of its own:
 // the landings above were written into the state, which a replay rightly cannot reproduce.)
 const r=new IceEngine();
 r.start({mode:'free'});
 for(let i=0;i<40;i++)r.advance({kx:i%20<10?-.3:.3},6,false);
 const at=r.snapshot().state.tick;
 r.replay(r.exportReplay());
 const s=r.seek(120);
 assert.equal(s.state.tick,120);
 assert.ok(at>120);
 assert.throws(()=>new IceEngine().seek(10),/Start a replay first/);
});
test('season two: the gala places nobody, and its result carries season two\'s last words',()=>{
 const e=new IceEngine();
 // Season one done, and a skater whose overall clears every floor.
 e.career.medals=e.career.medals.map((_,i)=>i<9?2:0);
 e.career.profile={...e.career.profile,stats:{strength:60,spring:60,edgeControl:60,balance:60,stamina:60}};
 assert.equal(e.career.unlocked,9);
 assert.equal(e.snapshot().career.seasonNumber,2);
 assert.equal(e.snapshot().career.season.length,7,'six rivals and you');
 e.configure({setup:null,scheme:1,beginner:true,cruise:true});e.start({mode:'career',event:9});
 // Finished by fiat: every element done, the program's time run out.
 e.routine.index=e.routine.event.routine.length;e.routine.elapsed=e.routine.event.seconds;
 e.advance(emptyControls(),1,false);
 const r=e.snapshot().result;
 assert.equal(r.standings,null,'an exhibition places nobody');
 assert.equal(r.podium,null,'and stands nobody on a podium');
 assert.ok(r.story.length>40);
 assert.match(r.finale,/Grand Prix|Nationals|two seasons/i,r.finale);
});
test('season three: Worlds is placed among all seven rivals, and its result carries the season\'s last words',()=>{
 const e=new IceEngine(),last=e.catalog().events.length-1;
 e.career.medals=e.career.medals.map((_,i)=>i<last?2:0);
 e.career.profile={...e.career.profile,stats:{strength:60,spring:60,edgeControl:60,balance:60,stamina:60}};
 assert.equal(e.career.unlocked,last);
 assert.equal(e.snapshot().career.seasonNumber,3);
 assert.equal(e.snapshot().career.season.length,8,'seven rivals and you');
 e.configure({setup:null,scheme:1,beginner:true,cruise:true});e.start({mode:'career',event:last});
 assert.equal(e.routine.event.id,'worlds');
 e.routine.index=e.routine.event.routine.length;e.routine.elapsed=e.routine.event.seconds;
 e.advance(emptyControls(),1,false);
 const r=e.snapshot().result;
 assert.equal(r.standings.length,8);
 assert.ok(r.podium,'a judged event has a podium');
 assert.match(r.finale,/World season/,r.finale);
});
test('a career result says which written scenes fit it, and what is open next',()=>{
 const scenes=JSON.parse(readFileSync(new URL('../fx/ui/cutscenes.json',import.meta.url),'utf8')).scenes;
 const finish=(event,medals)=>{
  const e=new IceEngine();
  e.career.medals=e.career.medals.map((_,i)=>i<medals?2:0);
  e.career.profile={...e.career.profile,stats:{strength:60,spring:60,edgeControl:60,balance:60,stamina:60}};
  e.configure({setup:null,scheme:1,beginner:true,cruise:true});e.start({mode:'career',event});
  e.routine.index=e.routine.event.routine.length;e.routine.elapsed=e.routine.event.seconds;
  e.advance(emptyControls(),1,false);
  return e.snapshot().result;
 };
 // Until 2026-12-31 no medal was sent, so every gold and silver scene went unseen, and any event
 // without a scene of its own offered the season's last one instead.
 const mid=finish(6,6);
 assert.equal(mid.medal,3,'no falls is gold');
 assert.equal(mid.seasonEnd,null,'the middle of a season is not its end');
 assert.deepEqual([mid.next.event,mid.next.title,mid.next.season],[7,'Northern Cup',2]);
 const end=finish(4,4);
 assert.equal(end.seasonEnd.season,1);
 assert.ok(['champion','podium','field'].includes(end.seasonEnd.place));
 assert.equal(end.next.season,2,'a finished season opens the next');
 const worlds=finish(14,14);
 assert.equal(worlds.next,null,'nothing after Worlds');
 // Every place a season can end on has its scene, and every scene belongs to a real event or season.
 for(const season of [1,2,3])for(const place of ['champion','podium','field'])assert.ok(scenes[`season${season}_finale_${place}`],`${season} ${place}`);
 const events=new IceEngine().catalog().events.length;
 for(const id of Object.keys(scenes))assert.match(id,/^(season[123]_(open|finale_(champion|podium|field))|event_\d+_(before|gold|silver|bronze|short))$/,id);
 for(const id of Object.keys(scenes))if(id.startsWith('event_'))assert.ok(Number(id.split('_')[1])<events,id);
});

test('the warm-up group: the field skates with you, no program runs, and the program starts fresh after',()=>{
 const e=new IceEngine(),still={hardware:{axes:[0,0,0,0],buttons:Array(16).fill(0),keys:[],connected:true}};
 e.configure({setup:'simulation',beginner:false,cruise:false});
 let f=e.start({mode:'career',event:0,warmup:true,warmupSeconds:4});
 assert.equal(f.warmup.skaters.length,5,'season one: five rivals');
 assert.deepEqual(f.warmup.skaters.map(k=>k.name).sort(),['Ansa Merrow','Katya Vell','Lio Tarrant','Noor Ashdown','Remi Castellan']);
 assert.equal(f.routine,null,'no program during the warm-up');
 const at=f.warmup.skaters[0].state.pos;
 f=e.advance(still,12,false);
 assert.notDeepEqual(f.warmup.skaters[0].state.pos,at,'they skate');
 for(let i=0;i<60&&e.warmup;i++)f=e.advance(still,12,false);
 assert.equal(f.warmup,null,'it ends on its own');
 assert.ok(f.routine,'and the program begins');
 assert.equal(e.recorder.ticks,0,'its replay holds none of the warm-up');
 // Season two's field has six, and a skipped warm-up starts the program at once.
 e.career.medals=e.career.medals.map((_,i)=>i<5?2:0);
 e.career.profile={...e.career.profile,stats:{strength:60,spring:60,edgeControl:60,balance:60,stamina:60}};
 f=e.start({mode:'career',event:5,warmup:true});
 assert.equal(f.warmup.skaters.length,6);
 f=e.endWarmup();
 assert.equal(f.warmup,null);assert.ok(f.routine);
 assert.throws(()=>e.endWarmup(),/No warm-up/);
 assert.equal(e.start({mode:'career',event:0}).warmup,null,'off unless asked');
});

test('the motion library reaches the client: its index in the catalog, a clip by id, a style laid over a track',()=>{
 const e=new IceEngine(),m=e.catalog().motion;
 assert.ok(m.counts.fall>=50&&m.counts.total>=300&&m.counts.styles>=15,JSON.stringify(m.counts));
 assert.ok(m.clips.some(c=>c.id==='SP_Camel_Basic'));
 const c=e.motionClip('fall.hip-slide.brace.left');
 assert.ok(c.keys.length>=3&&c.keys.at(-1).pose.pelvis<0.3);
 assert.throws(()=>e.motionClip('nope'),/Unknown motion clip/);
 const laid=e.choreograph({style:'classical',track:0,seconds:150,seed:3});
 assert.equal(laid.style,'classical');
 assert.ok(laid.cues.length>10&&laid.cues.every(x=>m.clips.some(c=>c.id===x.clip)));
 assert.ok(laid.cues.at(-1).at<150);
 assert.equal(laid.suggested.length,5);
 assert.throws(()=>e.choreograph({style:'nope'}),/Unknown dance style/);
});

test('a career result carries its podium: the top three as standing sim states on their blocks',()=>{
 const e=new IceEngine();
 e.configure({setup:null,scheme:1,beginner:true,cruise:true});e.start({mode:'career',event:0});
 e.routine.index=e.routine.event.routine.length;e.routine.elapsed=e.routine.event.seconds;
 e.advance(emptyControls(),1,false);
 const p=e.snapshot().result.podium;
 assert.deepEqual(p.map(x=>x.place),[1,2,3]);
 assert.deepEqual(p.map(x=>x.name),e.snapshot().result.standings.slice(0,3).map(x=>x.name));
 assert.ok(p.every(x=>x.height>0&&!x.state.fallen&&x.state.pos.y===18));
});

test('a career event wears its own dance style over the Settings one, and moves nothing in the sim',()=>{
 const run=(dance)=>{const e=new IceEngine();e.configure({setup:null,scheme:1,beginner:true,cruise:true,danceStyle:'waltz'});
  if(dance!==undefined)e.careerDance(0,dance);
  e.start({mode:'career',event:0});
  for(let i=0;i<60;i++)e.advance({...emptyControls(),ly:-1,knee:.6,push:i%10<5},2,false);
  return e;};
 const settings=run(),own=run('tango'),back=run(null);
 assert.equal(settings.snapshot().runDance,'waltz');
 assert.equal(own.snapshot().runDance,'tango');
 assert.equal(back.snapshot().runDance,'waltz');
 assert.deepEqual(own.state,settings.state);assert.ok(Math.hypot(own.state.vel.x,own.state.vel.y)>0.3,'the skater moved');
 assert.deepEqual(own.snapshot().career.dances.slice(0,2),['tango',null]);
 // Only its own event: a free skate and the next event keep the Settings style.
 own.start({mode:'free'});assert.equal(own.snapshot().runDance,'waltz');
});

test('career dances: refused when unknown, saved with the career, ranked for each event\'s music',()=>{
 const e=new IceEngine();
 assert.throws(()=>e.careerDance(0,'moonwalk'),/Unknown career event or dance style/);
 assert.throws(()=>e.careerDance(99,'tango'),/Unknown career event or dance style/);
 e.careerDance(1,'swing');
 assert.equal(CareerState.restore(e.career.serialize()).dances[1],'swing');
 const c=e.catalog(),snap=e.snapshot().career;
 assert.equal(c.danceFits.length,c.tracks.length);
 assert.ok(c.danceFits.every(r=>r.length===c.motion.styles.length&&r.every((x,i)=>i===0||r[i-1].fit>=x.fit)));
 assert.equal(snap.eventTracks.length,snap.dances.length);
 e.configure({track:1});assert.ok(e.snapshot().career.eventTracks.every(t=>t===1));
});

test('the podium names a clip for each place, and the bridge bakes it for the client',()=>{
 const e=new IceEngine();
 const p=e.podiumPreview(0,30).podium;
 assert.deepEqual(p.map(x=>x.clip),['podium.wave','podium.flowers.mirror','podium.medal']);
 const t=e.motionTrack({id:p[0].clip});
 assert.equal(t.id,'podium.wave');assert.equal(t.loop,true);assert.equal(t.fps,30);
 assert.ok(t.poses.length>=30&&t.poses.every(x=>x.pelvis>0.8&&x.seg.upperArmR));
 assert.throws(()=>e.motionTrack({id:'nope'}),/Unknown motion clip/);
 assert.equal(e.motionTrack({id:'podium.wave',fps:500}).fps,60,'clamped');
});

test('a kiss-and-cry preview for stills: the reaction its place would bring, a state to sit from, and nothing changed',()=>{
 const e=new IceEngine(),before=JSON.stringify(e.snapshot());
 const reaction=place=>e.kissCryPreview(place).kissAndCry.reaction;
 assert.deepEqual([1,2,3,4].map(reaction),['joy','relief','relief','disappointed']);
 const k=e.kissCryPreview().kissAndCry;
 assert.deepEqual(k.sequence.map(x=>x.clip),['kc.wait','kc.joy','kc.wave']);
 assert.deepEqual(k.coachSequence.map(x=>x.seconds),k.sequence.map(x=>x.seconds),'Mara keeps the skater\'s timings');
 assert.ok(Number.isFinite(k.state.pos.x)&&Number.isFinite(k.state.heading.y));
 assert.throws(()=>e.kissCryPreview(0),/A place/);
 assert.equal(JSON.stringify(e.snapshot()),before);
});

test('a career result carries its kiss-and-cry: the wait, a reaction read off the result, and a state to sit from',()=>{
 const e=new IceEngine();
 e.configure({setup:null,scheme:1,beginner:true,cruise:true});e.start({mode:'career',event:0});
 e.routine.index=e.routine.event.routine.length;e.routine.elapsed=e.routine.event.seconds;
 e.advance(emptyControls(),1,false);
 const r=e.snapshot().result,k=r.kissAndCry,you=r.standings.find(x=>x.you).place;
 assert.equal(k.sequence[0].clip,'kc.wait');
 assert.equal(k.reaction,you===1?'joy':you<=3?'relief':'disappointed','a first completion: the place decides');
 assert.equal(k.sequence[1].clip,`kc.${k.reaction}`);
 assert.ok(!k.state.fallen&&k.state.pos.y===18);
 // A free skate has none.
 e.start({mode:'free'});assert.equal(e.snapshot().result,null);
});
test('the double loop lesson places the skater at its entry for each try, and the measured pad lands it',()=>{
 // tools/ice-lab/test/jump-lesson.test.ts's script, through the engine: the edge 1.3 s, a 0.317 s load with B
 // then X, hands off (off the ice at tick 195, down at 265), soft knees, B then X on the landing.
 const e=new IceEngine();
 e.configure({setup:'explorer'});
 assert.throws(()=>e.start({mode:'lesson',course:'doubleloop'}),/needs its own setup/);
 e.configure({setup:'experimental'});
 assert.ok(e.catalog().courses.some(c=>c.id==='doubleloop'));
 assert.equal(e.start({mode:'lesson',course:'doubleloop'}).tutorial.title,'The double loop');
 const h={axes:[0,0,0,0],buttons:Array(16).fill(0),keys:[],connected:true};
 // Placed on the music (the first track, 54.3 bpm: under a beat's wait), keeping the run's clock:
 // a fresh skater at the entry, gliding backward.
 const spawn=e.state;let waited=0;
 while(e.state===spawn&&waited<200){e.advance({hardware:h},1);waited++;}
 assert.ok(waited<=Math.ceil(120*60/54.3),`waited ${waited} ticks`);
 assert.deepEqual([e.state.pos.x,e.state.pos.y,e.state.vel.x,e.state.tick],[10,38,-6.6,waited]);
 const B=1,X=2,LT=6,RT=7;let took=false,landedAt=-1;
 for(let k=0;k<700&&!e.finished;k++){
  const t=k/120;h.buttons.fill(0);h.axes=[0,0,0,0];
  if(landedAt>=0){h.buttons[RT]=0.5;h.buttons[B]=1;if((k-landedAt)/120>=0.15){h.buttons[LT]=0.5;h.buttons[X]=1;}}
  else if(took)h.buttons[RT]=0.7;
  else{
   if(k<2)h.buttons[B]=1;
   h.axes[0]=h.axes[2]=-Math.min(1,t/0.5);
   if(t<1.3+3/120)h.buttons[RT]=0.55;else if(t<1.3+3/120+0.317-1/120){h.buttons[RT]=1;h.buttons[t-(1.3+3/120)<0.1?B:X]=1;}
  }
  e.advance({hardware:h},1);
  took=took||e.events.some(x=>x.type===EVENT.Takeoff);
  if(landedAt<0&&e.state.landed.tick>=0)landedAt=k;
 }
 assert.equal(e.finished,true);
 assert.match(e.result.detail,/^1\/1 steps · without a fall/);
 assert.ok(Math.abs(e.state.landed.turned-2.030)<0.002,`turned ${e.state.landed.turned}`);
 assert.deepEqual(e.career.lessons,['doubleloop']);
 // A placed run is not recorded: a clip starts from the spawn, and this skater did not.
 assert.equal(JSON.parse(e.exportReplay()).frames.length,0);
 // A try that falls (the load held 0.4 s) is put back at the entry a moment later, with nothing pressed.
 e.start({mode:'lesson',course:'doubleloop'});
 h.buttons.fill(0);h.axes=[0,0,0,0];
 const again=e.state;let n=0;
 while(e.state===again&&n<200){e.advance({hardware:h},1);n++;}
 const first=e.state;let fell=false;
 for(let k=0;k<700&&e.state===first;k++){
  const t=k/120;h.buttons.fill(0);h.axes=[0,0,0,0];
  if(!fell){
   if(k<2)h.buttons[B]=1;
   h.axes[0]=h.axes[2]=-Math.min(1,t/0.5);
   if(t<1.3+3/120)h.buttons[RT]=0.55;else if(t<1.3+3/120+0.4){h.buttons[RT]=1;h.buttons[t-(1.3+3/120)<0.1?B:X]=1;}
  }
  e.advance({hardware:h},1);fell=fell||e.state.fallen;
 }
 assert.equal(fell,true);
 assert.notEqual(e.state,first,'a fresh skater');
 assert.deepEqual([e.state.pos.x,e.state.pos.y,e.state.vel.x,e.state.fallen],[10,38,-6.6,false]);
 assert.equal(e.snapshot().tutorial.index,0,'still the same step');
});

test('broadcast commentary stays silent in Free Skate, speaks in Career, and never alters replay digests',()=>{
 const a=new IceEngine(),b=new IceEngine();
 assert.ok(a.catalog().booth.play&&a.catalog().booth.color,'catalog exposes two-person booth');
 assert.ok(a.catalog().posterThemes.length>=4,'catalog exposes poster themes');
 a.start({mode:'free'});
 for(let i=0;i<30;i++)a.advance({push:i%15===0},4);
 assert.equal(a.snapshot().commentary,null,'free skate stays quiet');
 a.configure({commentary:true});b.configure({commentary:false});
 a.start({mode:'career',event:0});b.start({mode:'career',event:0});
 for(let i=0;i<30;i++){a.advance({push:i%15===0},4);b.advance({push:i%15===0},4);}
 const snapA=a.snapshot(),snapB=b.snapshot();
 assert.ok(snapA.commentary&&snapA.commentary.text.length>0,'career mode emits broadcast commentary');
 assert.equal(snapB.commentary,null,'disabling commentary silences the booth');
 assert.deepEqual(a.state,b.state,'commentary never alters solver state');
 assert.equal(a.exportReplay(),b.exportReplay(),'commentary never alters replay recording');
});

test('The Line poster export records real blade travel and emits valid XML-safe SVG',()=>{
 const e=new IceEngine();
 e.start({mode:'career',event:0});
 for(let i=0;i<40;i++)e.advance({lean:0.45,push:i%12===0},6);
 const poster=e.exportPoster({title:'First <Ice> & Line'});
 assert.ok(poster.sampleCount>10,'recorded trace samples');
 assert.ok(poster.coverage.totalDistanceM>5,'measured real travel distance');
 assert.ok(poster.svg.startsWith('<svg ')&&poster.svg.endsWith('</svg>'),'valid SVG document');
 assert.ok(poster.svg.includes('First &lt;Ice&gt; &amp; Line'),'XML-escaped title');
 assert.ok(poster.svg.includes('The ice remembers every line.'),'tagline preserved');
});

test('soundscape director exposes venue acoustics and stays inert to solver state',()=>{
 const e=new IceEngine();
 assert.ok(e.catalog().acoustics.championship.reverbTailSec>3.0,'championship acoustics listed');
 e.start({mode:'free'});
 const freeSnap=e.advance({lean:0.45,push:true},6);
 assert.ok(freeSnap.soundscape,'free skate exposes soundscape');
 assert.equal(freeSnap.soundscape.crowdGain,0,'free skate has zero crowd bed');
 e.start({mode:'career',event:0});
 const careerSnap=e.advance({lean:0.45,push:true},6);
 assert.ok(careerSnap.soundscape&&careerSnap.soundscape.acoustics.id==='dawn-practice');
});

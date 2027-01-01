import {stepClipFrame} from '../runtime/game/motion/stepclips.js';
import {createState,step} from '../runtime/sim/solver.js';
import {IceGrid} from '../runtime/sim/ice.js';
import {SIM_DT,PRESETS} from '../runtime/sim/params.js';
import {MOVE,TURN_KIND,NEUTRAL_INPUT,codeToString} from '../runtime/sim/types.js';
import {JUMP_PHASE,JUMP_CODE} from '../runtime/sim/jump.js';
import {supportSignal} from '../runtime/sim/support.js';
import {footPrep} from '../runtime/game/footprep.js';
import {legsCue} from '../runtime/game/fatigue.js';
import {ElementRecorder} from '../runtime/game/elementstats.js';
import {ReplayRecorder,ReplayPlayer,parseReplay,replayDigest,MAX_REPLAY_BYTES} from '../runtime/sim/replay.js';
import {SessionMeter} from '../runtime/sim/session.js';
import {applyProfile,SAMPLE_PROFILES,xpToRaise,overall,STAT_NAMES} from '../runtime/sim/profile.js';
import {loadTables,scoreJump} from '../runtime/sim/score.js';
import {loadSpinFeatureThresholds,SpinLevelTracker,scoreSpinLevel} from '../runtime/sim/spinLevel.js';
import {loadStepFeatureThresholds} from '../runtime/sim/stepLevel.js';
import {loadSegmentRules} from '../runtime/sim/pcs.js';
import {newSchemeState} from '../runtime/app/schemes.js';
import {SETUPS,isSetup,setupParams,setupInput} from '../runtime/game/setups.js';
import {gameInput,GAME_PARAMS} from '../runtime/game/controls.js';
import {defaultControllerProfile,parseControllerProfile,validHardware,ACTIONS,BUTTON_NAMES,TUNING,bindingLabel,boostHeld,trickHeld,trickPickerBindings,trickPickerHeld} from '../runtime/game/full-controls.js';
import {BeginnerCoach,BEGINNER_PARAMS} from '../runtime/game/beginner.js';
import {CareerState,Choreography,CAREER_EVENTS,ELEMENTS,MEDALS,EVENT_FLOORS,LESSON_XP,PLAN_EXTRA,SEASONS,seasonOf,seasonEnds,eventCompetition,promotionAt} from '../runtime/game/career.js';
import {loadCompetitionFormats} from '../runtime/game/competition.js';
import {Tutorial,STEPS as TRUST_STEPS,STAGES as TRUST_STAGES,entryState,entryOnBeat,tutorialGhost} from '../runtime/game/tutorial.js';
import {Ghost,TRICKS} from '../runtime/game/ghost.js';
import {SteadyHand,STEADY_LEVELS,steadyDefault,isSteadyLevel,steadyStrength,steadyName,safeLean,SAFE_SHARE} from '../runtime/game/steady.js';
import {SEASON,SEASONS_STORY,CHAPTERS,COACH,cast,outcome,finale,coachAdvice,STAT_TITLES} from '../runtime/game/story.js';
// The story that remembers (owner, 2026-12-16): the career's history, and the world's.
import {archive,remember,afterRun,ledger} from '../runtime/game/history.js';
import {COACH_STORY,EVENT_PAST,livesFor,rollOfHonour,rivalSays} from '../runtime/game/lore.js';
import {RustGate,JUMP_FAMILIES} from '../runtime/game/training.js';
import {BODY_REGIONS,FallWatch,wearNote} from '../runtime/game/wear.js';
import {standings,seasonTable,RIVALS} from '../runtime/game/rivals.js';
import {rivalLook} from '../runtime/game/cast.js';
import {libraryIndex,CLIP_BY_ID} from '../runtime/game/motion/library.js';
import {styleById,choreograph,suggestStyles} from '../runtime/game/motion/dance.js';
import {MotionPlayer} from '../runtime/game/motion/player.js';
import {bakeTrack,TRACK_FPS} from '../runtime/game/motion/track.js';
import {ShowTricks,SHOW_TRICKS,TRICK_SETS,trickSetFor} from '../runtime/game/motion/showtricks.js';
import {ICESHOW_SCHEMA,IceShowSession,IceShowTrickRecorder,IceShowTrickPlayer,parseIceShowSave,serializeIceShowSave} from '../runtime/game/iceshow.js';
import {ProgramIntro} from '../runtime/game/motion/intro.js';
import {kissAndCry} from '../runtime/game/kisscry.js';
import {PracticeWatch} from '../runtime/game/practicenote.js';
import {WarmupGroup,WARMUP_SECONDS} from '../runtime/game/warmup.js';
import {podium} from '../runtime/game/podium.js';
import {COURSES,courseById,courseSteps,howContext,elementHow,recoverHow} from '../runtime/game/padcourse.js';
import {ARM_FOCUS,ArmDrill,armParams,armExpression} from '../runtime/game/armfocus.js';
import {Practice,LESSONS} from '../runtime/game/practice.js';
import {IceRun,LIGHTS} from '../runtime/game/run.js';
import {RookieCourse,ROOKIE_GATES} from '../runtime/game/rookie.js';
import {CircuitCourse,CIRCUIT_NODES} from '../runtime/game/circuit.js';
import {GlacierCourse,GLACIER_GATES,GLACIER_HAZARDS,GLACIER_ZONES} from '../runtime/game/glacier.js';
import {AuroraCourse,AURORA_GATES,AURORA_REFERENCE_LIBRARY} from '../runtime/game/aurora.js';
import {parseTierAssists,assistsFor,isRoutedTier,ROUTED_TIERS,DEFAULT_TIER,decide,loadDecisions,pushDecision} from '../runtime/game/tiers.js';
import {easyParams,EASY_STEADY,EASY_ASSISTANCE} from '../runtime/game/easy.js';
import {Boost,NO_HELP,boostHelp} from '../runtime/game/boost.js';
// The fx pack (bridge/pack.mjs): guarded, so an engine without it, or with a broken one, skates as before.
import {PackRun,problems as packProblems} from './pack.mjs';
import {PairRun} from './pair-event.mjs';
import {parseRouter,loadHistory,pushHistory} from '../runtime/app/router.js';
import {tierOffer,tierName,loadPlayed,savePlayed} from '../runtime/game/tieroffer.js';
import {CarveFeelDrill,CARVE_DRILL_TITLE,carveDrillResult} from '../runtime/game/carvefeel-drill.js';
import {CARVE_CENTRES,CARVE_RADIUS} from '../runtime/game/carvefeel.js';
import {FloatingCourse,BEACONS as FLOATING_BEACONS,REACH as FLOATING_REACH,FLOATING_TILT} from '../runtime/game/floating.js';
import {SKINS} from '../runtime/game/appearance.js';
import {SKATES_CATALOG,lookOf,parseSkates} from '../runtime/game/skates.js';
import {Wardrobe,PARTS,FABRICS,CRYSTALS,MAX_DESIGNS,NAME_LIMIT,designFromPreset,designSkin,parseDesign} from '../runtime/game/atelier.js';
import {checkTimeline,cueTimes,spreadTimeline,retime,nudge,addCue,removeCue,requiredCues,sortedCues,barCount,barSeconds,barStart,parseTimeline,MIN_GAP_BARS,CUE_EARLY_BARS,CUE_LATE_BARS} from '../runtime/game/composer.js';
import {ComboTracker} from '../runtime/sim/combo.js';
import {Playground,SNOWFLAKES,TARGETS} from '../runtime/game/playground.js';
import {collisionAhead,resolveRinkCollision,RINK} from '../runtime/game/rink.js';
import {resolveBodyContact,separatePartners,boardsImpact} from '../runtime/game/contact.js';
import {PairsSession,PAIRS_PHRASES} from '../runtime/game/pairs.js';
import {STYLES,styleParams} from '../runtime/game/styles.js';
import {RIVAL_BACKSTORIES,ORIGINS,originById,leanOf} from '../runtime/game/backstories.js';
import {Studio,buildModel,sheetFrom,tradePoint,tradeBlock,parseSheet,sheetOverall,creatorCatalog} from '../runtime/game/creator.js';
import {MODES,ArcadeRun,ArcadeBoard,arcadeRounds,ARCADE_LIVES,rivalCharacter,createdCharacter,characterParams,exhibitionEvent} from '../runtime/game/modes.js';
import {VENUES,venueFor,venueById} from '../runtime/game/venues.js';
import {NATIONAL_VENUES,NATIONAL_ACOUSTICS} from '../runtime/game/venues-national.js';
import {ProgramPilot,showcaseProgram,PILOT_ELEMENTS} from '../runtime/game/pilot.js';
import {CommentaryBooth,BOOTH} from '../runtime/game/commentary.js';
import {LineRecorder,analyzeTrace,renderLinePoster,themeForVenue,POSTER_THEMES} from '../runtime/game/poster.js';
import {SoundscapeDirector,VENUE_ACOUSTICS} from '../runtime/game/soundscape.js';
import {Choreographer,physiqueOf,isStyle,STYLES as CHOREO_STYLES,landingTier,TIER_TITLES,jumpName,styleOf,phraseKeys,landingPlanKeys,fallKeys,FALL_TITLES,riseKeys,RISE_TITLES,bowKeys} from '../runtime/game/choreo.js';
import {noResult} from '../runtime/sim/jump.js';
import {POSITIONS} from '../runtime/game/choreo.js';
/** A position as a style carries it, for a preview's held line (game/choreo.ts's own shaping, at rest). */
const STYLE_SHAPE=(id,style)=>{const p=POSITIONS[id]??POSITIONS.second;return {e:[...p.e],h:[...p.h],w:Math.max(0,Math.min(1,p.w+style.wrist*.3))};};
import {readFileSync} from 'node:fs';

const tables=loadTables(readFileSync(new URL('../runtime/data/scale-of-values.csv',import.meta.url),'utf8'),readFileSync(new URL('../runtime/data/calls-and-deductions.csv',import.meta.url),'utf8'));
const spinThresholds=loadSpinFeatureThresholds(readFileSync(new URL('../runtime/data/spin-features.json',import.meta.url),'utf8'));
const stepThresholds=loadStepFeatureThresholds(readFileSync(new URL('../runtime/data/step-features.json',import.meta.url),'utf8'));
// Competition tiers in career (owner, 2026-12-16): each career event's tier sets its jump ceiling.
const competitionFormats=loadCompetitionFormats(readFileSync(new URL('../runtime/data/competition-formats.json',import.meta.url),'utf8'));
const segmentRules=loadSegmentRules(readFileSync(new URL('../runtime/data/segment-rules.csv',import.meta.url),'utf8'));
export const tracks=JSON.parse(readFileSync(new URL('../runtime/tracks.json',import.meta.url),'utf8'));
// game/tiers.ts: the router's tiers (Club / Novice / Senior) as an assist choice, from data/assist-tiers.json.
const assistTiersText=readFileSync(new URL('../runtime/data/assist-tiers.json',import.meta.url),'utf8');
const tierTable=parseTierAssists(assistTiersText);
// app/router.ts: the bands that read a tier from figure-eight tracings (D4).
const routerCfg=parseRouter(assistTiersText);
/** app/router.ts and game/tiers.ts keep their records through a KeyValue (localStorage in the browser); natively, router-v1.json. */
function keyValueStore(json){
 const m=new Map();
 try{const o=JSON.parse(json??'{}');if(o&&typeof o==='object'&&!Array.isArray(o))for(const[k,v]of Object.entries(o))if(typeof v==='string')m.set(k,v);}catch{}
 return {getItem:k=>m.get(k)??null,setItem:(k,v)=>void m.set(k,String(v)),serialize:()=>JSON.stringify(Object.fromEntries(m))};
}
const PILOT_PROFILE=defaultControllerProfile();
export const emptyControls=()=>({lx:0,ly:0,rx:0,ry:0,lean:0,pitch:0,kx:0,ky:0,kPrimaryX:0,kAltX:0,knee:.35,weight:.5,carriage:0,windup:0,boost:false,trick:false,push:false,brake:false,toe:false,turn:false,bracket:false,twizzle:false,spin:false,inaBauer:false,reset:false,pause:false,cyclePreset:false,cycleScheme:false,cycleJump:false,cycleView:false,zoom:0,dpadStep:0,tilt:0,toggleGame:false,cycleGhost:false,pickJump:-1,cycleProfile:false,cycleMoves:false,cycleRink:false});
export class IceEngine {
 constructor(save=null,wardrobe=null,studio=null,board=null,router=null,pack=null) {
  this.fx=new PackRun(pack);
  // The figure eights the router has read, the answers to its offers, and seconds skated (D4's first hour).
  this.routerStore=keyValueStore(router);this.routerHistory=loadHistory(this.routerStore);this.routerDecisions=loadDecisions(this.routerStore);this.played=loadPlayed(this.routerStore);this.carve=null;
  this.wardrobe=Wardrobe.restore(wardrobe);this.draft=null;this.skates=parseSkates(null);
  // game/creator.ts and game/modes.ts: Creation's shelves, the sheet being made, the arcade's climb and board.
  this.studio=Studio.restore(studio,tracks.length);this.sheet=null;this.board=ArcadeBoard.restore(board);this.arcade=null;this.pilot=null;this.showcase=null;
  this.controllerProfile=defaultControllerProfile();this.setup=null;this.assistance=.75;
  this.career=CareerState.restore(save); this.track=0; this.scheme=1; this.beginner=true;
  this.profile=0; this.cruise=true; this.sequence=['glide','edge','jump','spin','pose'];
  // For kept(): the one foot she is on and the tick it began, and whether the player chose it.
  this.lone={foot:null,since:0}; this.chosen=false;
  // game/ghost.ts: opt-in native AI Ghost; zero coupling to player state, ice, replay or score.
  this.ghostEnabled=false; this.ghost=null;
  // game/commentary.ts & game/poster.ts: presentation-only broadcast booth and "The Line" poster.
  this.commentaryEnabled=true; this.commentary=null; this.lineRecorder=null; this.soundscape=null;
  this.auroraReference=-1; this.aurora=null; this.floating=null;
  // game/steady.ts: null follows the setup's own default (the owner's pick); a level is the player's choice.
  // game/easy.ts: the player's Easy mode switch, off unless they turn it on.
  this.easy=false;
  // The run in progress was laid with Easy on: the switch can change between runs, the run keeps what it started with.
  // The owner, 2026-12-18: Easy runs count, tagged on the frame, the result and every record they set.
  this.runEasy=false;
  this.steadyChoice=null; this.tier=null; this.hand=new SteadyHand(steadyStrength(this.steadyLevel()));
  // game/choreo.ts: the skater's style of movement, and the choreographer that dances it on the states.
  this.style='classical'; this.choreo=new Choreographer(this.style);
  this.start({mode:'free'});
 }
 catalog() {return {pairEvent:{available:PairRun.available},fx:{here:this.fx.here,problems:packProblems},motion:libraryIndex(),showTricks:{sets:TRICK_SETS,tricks:SHOW_TRICKS},story:{coach:COACH,coachStory:COACH_STORY,past:EVENT_PAST,season:SEASON,seasons:SEASONS_STORY,chapters:CHAPTERS,cast:cast(SEASONS.length).map(c=>({...c,look:rivalLook(c.name)})),statTitles:STAT_TITLES},steady:{levels:STEADY_LEVELS,defaults:Object.fromEntries(SETUPS.map(x=>[x.id,steadyDefault(x.id)]))},tiers:ROUTED_TIERS.map(id=>({id,name:id.charAt(0).toUpperCase()+id.slice(1),...tierTable[id],within:Object.fromEntries(SETUPS.map(x=>[x.id,assistsFor(x.id,tierTable[id])]))})),bodyRegions:BODY_REGIONS,families:JUMP_FAMILIES,planExtra:PLAN_EXTRA,rivals:RIVALS.map(r=>r.name),courses:COURSES.map(c=>({id:c.id,title:c.title,blurb:c.blurb,setups:c.setups,venue:c.venue??null})),trustSteps:TRUST_STEPS.length,lessonXp:LESSON_XP,armFocus:ARM_FOCUS,setups:SETUPS,controller:{profile:defaultControllerProfile(),actions:ACTIONS,buttons:BUTTON_NAMES,tuning:TUNING},events:CAREER_EVENTS,competition:CAREER_EVENTS.map(e=>{const c=eventCompetition(competitionFormats,e);return c?{tier:c.tier.id,tierTitle:c.tier.title,track:c.track,event:c.trackEvent?.title??null,maxJumpRevolutions:c.tier.maxJumpRevolutions}:null;}),promotions:CAREER_EVENTS.map((_,i)=>{const p=promotionAt(competitionFormats,i);return p?{from:p.from.title,to:p.to.title}:null;}),elements:ELEMENTS,tracks,danceFits:tracks.map(t=>suggestStyles(t.bpm,t.beatsPerBar).map(x=>({id:x.style.id,fit:x.fit}))),medals:MEDALS,profiles:SAMPLE_PROFILES.map(p=>p.name),presets:Object.keys(PRESETS),rink:RINK,lights:LIGHTS,gates:ROOKIE_GATES,circuitNodes:CIRCUIT_NODES,glacierGates:GLACIER_GATES,glacierHazards:GLACIER_HAZARDS,glacierZones:GLACIER_ZONES,auroraGates:AURORA_GATES,carveCircles:CARVE_CENTRES.map(c=>({x:c.x,y:c.y,r:CARVE_RADIUS})),floatingBeacons:FLOATING_BEACONS.map(b=>({x:b.x,y:b.y,r:FLOATING_REACH})),auroraReferences:AURORA_REFERENCE_LIBRARY.map((r,i)=>({index:i,name:r.name,sourceNote:r.sourceNote??''})),skins:SKINS,skates:SKATES_CATALOG,atelier:{parts:PARTS,fabrics:FABRICS,crystals:CRYSTALS,maxDesigns:MAX_DESIGNS,nameLimit:NAME_LIMIT,starts:SKINS.map(s=>designFromPreset(s))},composer:{minGap:MIN_GAP_BARS,early:CUE_EARLY_BARS,late:CUE_LATE_BARS},flakes:SNOWFLAKES,targets:TARGETS,modes:MODES,backstories:RIVAL_BACKSTORIES,creator:creatorCatalog(),styles:STYLES.map(s=>({id:s.id,title:s.title,blurb:s.blurb})),choreoStyles:CHOREO_STYLES.map(s=>({id:s.id,title:s.title,blurb:s.blurb})),arcade:{lives:ARCADE_LIVES,ladder:arcadeRounds('career').map(r=>({event:r.event,rival:r.rival,target:r.target,title:r.program.title,seconds:r.program.seconds}))},pilot:{elements:PILOT_ELEMENTS},venues:[...VENUES,...NATIONAL_VENUES],booth:BOOTH,posterThemes:Object.values(POSTER_THEMES).map(t=>({id:t.id,name:t.name})),acoustics:{...VENUE_ACOUSTICS,...NATIONAL_ACOUSTICS}};}
 start(options={}) {
  const mode=options.mode??this.mode??'free';
  if(!['free','career','rookie','timed','composer','pairs','pairevent','armdrill','lesson','arcade','exhibition','showcase','iceshow','circuit','glacier','aurora','floating','carvefeel'].includes(mode)) throw Error('Unknown skating mode');
  if(mode==='arcade'&&(!this.arcade||this.arcade.over))throw Error('Start an arcade climb first');
  // game/modes.ts: who skates an arcade round, an exhibition or a showcase. The career skater by default.
  const who=['arcade','exhibition','showcase'].includes(mode)?this.character(mode==='arcade'?this.arcade.character:options.character??'career'):null;
  const program=options.program===undefined||options.program===null?null:options.program;
  if(program!==null&&(!Array.isArray(program)||program.length<1||program.length>16||program.some(id=>!Object.hasOwn(ELEMENTS,id))))throw Error('A program needs 1–16 valid elements');
  const dance=options.dance??null;
  if(dance!==null&&(!dance||!styleById(dance.style)||!tracks[dance.track]||!Number.isInteger(dance.seed)))throw Error('Unknown dance sequence');
  if(options.pairsChallenge!==undefined&&typeof options.pairsChallenge!=='boolean')throw Error('Invalid pairs challenge');
  if(options.contact!==undefined&&!['standard','soft'].includes(options.contact))throw Error('Unknown contact setting');
  if(options.warmup!==undefined&&typeof options.warmup!=='boolean')throw Error('Invalid warm-up choice');
  if(options.intro!==undefined&&typeof options.intro!=='boolean')throw Error('Invalid intro choice');
  if(options.warmupSeconds!==undefined&&(!Number.isFinite(options.warmupSeconds)||options.warmupSeconds<1||options.warmupSeconds>360))throw Error('A warm-up runs 1–360 seconds');
  const index=options.event??this.event??0;
  if(mode==='career'&&(!Number.isInteger(index)||index<0||index>this.career.unlocked)) throw Error('Complete the previous career event first');
  if(options.sequence) {
   if(!Array.isArray(options.sequence)||options.sequence.length<1||options.sequence.length>16||options.sequence.some(id=>!Object.hasOwn(ELEMENTS,id))) throw Error('A program needs 1–16 valid elements');
   this.sequence=[...options.sequence];
  }
  // A lesson: 'trust' is game/tutorial.ts's course, on any setup; the rest belong to their setups.
  const course=mode==='lesson'?(options.course??this.course??'trust'):null;
  if(mode==='lesson'&&course!=='trust'){
   const known=courseById(course);
   if(!known)throw Error('Unknown lesson');
   if(!known.setups.includes(this.setup))throw Error(`${known.title} needs its own setup`);
  }
  this.course=course;
  this.mode=mode;this.event=index;
  // game/venues.ts: the room this run is skated in. Presentation only; the sheet is the same everywhere.
  // Free skating may choose its ice (the frozen river, the glacial tarn); a lesson course may declare its own venue.
  if(options.venue!==undefined&&options.venue!==null&&(!['free','pairevent','iceshow'].includes(mode)||!venueById(options.venue)))throw Error('Unknown venue for free skating');
  const courseVenue=mode==='lesson'&&course&&course!=='trust'?courseById(course)?.venue:null;
  this.venue=['free','pairevent','iceshow'].includes(mode)&&options.venue?options.venue:courseVenue??venueFor(mode,mode==='arcade'?this.arcade.current?.event??index:index).id;
  // The venue's stones stand on the ice: game/rink.ts answers them with the boards.
  this.stones=venueById(this.venue)?.stones??[];
  // A showcase is the computer's run: the pilot skates Simulation (game/pilot.ts), whatever the player's setup.
  const base=mode==='showcase'?setupParams('simulation'):this.setup?setupParams(this.setup,this.leanAssistance()):this.beginner?BEGINNER_PARAMS:GAME_PARAMS;
  this.state=createState(this.params=who?characterParams(base,who):applyProfile(base,mode==='career'?this.career.bodyProfile:SAMPLE_PROFILES[this.profile]),4.5);
  // game/styles.ts in the native career: the style skated, at its mastery. None chosen (every native save before 2026-11-11) changes nothing.
  if(mode==='career'&&this.career.activeStyle)this.params=styleParams(this.params,this.career.activeStyle,this.career.styleMastery[this.career.style]??0);
  this.who=who;
  // Only career trades balance for line; every other mode has both at once.
  const armed=mode==='career'||mode==='armdrill',focus=this.career.armFocus;
  this.fallWatch=armed?new FallWatch():null;this.newInjuries=[];this.wearStart={...this.career.wear};
  if(armed)this.params=armParams(this.params,focus,this.career.armBest[focus]);
  this.drill=mode==='armdrill'?new ArmDrill(focus):null;this.armStyle=armed?ARM_FOCUS[focus].style:1;
  // A career program laid on its music skates to that music, whatever the soundtrack setting.
  const laid=mode==='career'?this.career.timelines[index]:null,timeline=laid&&tracks[laid.track]?laid:null;
  this.runTrack=mode==='iceshow'&&Number.isInteger(options.track)&&tracks[options.track]?options.track:timeline?timeline.track:dance&&mode!=='arcade'?dance.track:this.track;this.draft=null;
  const t=tracks[this.runTrack]; Object.assign(this.params,{musicBpm:t.bpm,musicOffset:t.offset,musicBeatsPerBar:t.beatsPerBar,musicBarsPerPhrase:t.barsPerPhrase});
  // game/rink.ts boardsAssist: the learner's boards in Beginner mode and the tutorial lessons (the owner,
  // 2026-11-27). In Params so the recorder carries it and playback answers the boards the same way.
  // A chosen tier may add the boards assist wherever its setup allows (game/tiers.ts); never for the computer's showcase.
  this.params.boardsAssistMode=(this.beginner&&mode!=='showcase')||mode==='lesson'||(mode!=='showcase'&&this.tierAssists()?.boardsAssist===1)?1:0;
  // game/easy.ts: Easy mode last, so nothing above takes its assists back (it sets the boards assist too). Never the computer's showcase.
  this.runEasy=this.easy&&mode!=='showcase';
  if(this.runEasy)this.params=easyParams(this.params);
  // Only the floating rink tilts (game/floating.ts FLOATING_TILT); in Params, so its replay skates the same slope.
  if(mode==='floating')Object.assign(this.params,FLOATING_TILT);
  this.state=createState(this.params,4.5);
  this.pairs=mode==='pairs'?new PairsSession(this.state,this.params,options.pairsChallenge??false):null;
  this.partnerEvent=mode==='pairevent'?new PairRun(this.state,this.params,options):null;
  this.pairFrames=[];this.pairPlayback=null;this.pairMismatch=false;this.partnerTrace=[];
  this.ice=new IceGrid(this.params.rinkHalfLength,this.params.rinkHalfWidth);
  if(options.auroraReference!==undefined){
   this.auroraReference=Number.isInteger(options.auroraReference)&&options.auroraReference>=0&&options.auroraReference<AURORA_REFERENCE_LIBRARY.length?options.auroraReference:-1;
  }
  const auroraRef=this.auroraReference>=0?AURORA_REFERENCE_LIBRARY[this.auroraReference]??null:null;
  // game/boost.ts: the breath she boosts on, and how much of it helps in this run. The computer's showcase never boosts.
  this.boost=new Boost();this.boost.help=mode==='showcase'?NO_HELP:boostHelp({easy:this.runEasy,beginner:this.beginner,tier:this.tier??DEFAULT_TIER,minimal:steadyDefault(this.setup)==='off'});
  this.steering=newSchemeState();this.coach=new BeginnerCoach();this.practice=new Practice();this.run=new IceRun();this.rookie=new RookieCourse();this.circuit=mode==='circuit'?new CircuitCourse():null;this.glacier=mode==='glacier'?new GlacierCourse():null;this.aurora=mode==='aurora'?new AuroraCourse(auroraRef):null;
  // game/floating.ts: the beacon drill on a sheet that tilts and turns (sim rinkTilt). The client keeps the best time.
  // game/carvefeel.ts: the 30 s figure eight, whose clean tracings the router reads (app/router.ts).
  this.carve=mode==='carvefeel'?new CarveFeelDrill(this.state):null;savePlayed(this.routerStore,this.played);
  this.floating=mode==='floating'?new FloatingCourse(Number.isFinite(options.floatingBest)&&options.floatingBest>0?options.floatingBest:null,options.floatingBestEasy===true):null;this.playground=new Playground();
  this.rusty=mode==='career'?new RustGate(this.career.rust):null;
  this.routine=mode==='career'?new Choreography(this.career.planned(index),tables,spinThresholds,stepThresholds,segmentRules,this.ice,competitionFormats):mode==='composer'?new Choreography({id:'authored',title:'Your signature program',venue:'Composer rehearsal',seconds:180,routine:this.sequence,discipline:'women',segment:'free'},tables,spinThresholds,stepThresholds,segmentRules,this.ice):null;
  // game/modes.ts: an arcade round is its career event at full time, so its score compares with the rival's measured one.
  this.pilot=null;this.showcase=null;this.pilotShown=null;
  if(mode==='arcade'){this.routine=new Choreography(this.arcade.current.program,tables,spinThresholds,stepThresholds,segmentRules,this.ice);this.routine.fullTime=true;}
  if(mode==='exhibition')this.routine=new Choreography(exhibitionEvent(program,options.title??'Exhibition'),tables,spinThresholds,stepThresholds,segmentRules,this.ice);
  if(mode==='showcase'){
   const plan=showcaseProgram(program??this.sequence);
   if(!plan.skated.length)throw Error('The computer can skate glides, edges, crossovers, jumps, spins and poses; this program has none');
   this.showcase={left:plan.left,name:who.name};this.pilot=new ProgramPilot();
   this.routine=new Choreography({id:'showcase',title:`${who.name} skates it`,venue:'Creation · the computer skates',seconds:180,routine:plan.skated,discipline:'women',segment:'free'},tables,spinThresholds,stepThresholds,segmentRules,this.ice);
  }
  if(mode==='career'){this.routine.fullTime=true;this.routine.rust={...this.career.rust};}
  if(mode==='career')this.routine.armExpression=armExpression(focus,this.career.armBest[focus]);
  if(timeline&&!this.routine.setCues(cueTimes(tracks[timeline.track],timeline)))throw Error('This program no longer matches its music');
  this.lesson=mode==='lesson'?(course==='trust'?new Tutorial(this.setup):new Tutorial(this.setup,0,courseSteps(courseById(course),this.setup))):null;this.lessonXp=0;
  this.recorder=new ReplayRecorder(this.params,4.5);this.contact=options.contact==='soft'&&['free','pairs','pairevent'].includes(mode)?'soft':'standard';this.contactHits=[];this.unrecorded=mode==='pairevent'||this.contact==='soft';this.player=null;this.meter=new SessionMeter();this.elements=new ElementRecorder();this.elapsed=0;this.low=false;this.technical=0;this.scoredTick=-1;this.finished=false;this.result=null;this.events=[];this.trace=[];
  // A new run dances from nothing, in the chosen style, with this body (the career's own, worn).
  this.choreo.reset();this.choreo.setStyle(this.style);this.choreo.setPhysique(physiqueOf(mode==='career'?this.career.bodyProfile:SAMPLE_PROFILES[this.profile]));
  this.lastElement=null;this.bestElement=null;this.comboLinked='';
  // The live free-skate readout game/main.ts already has (frame.technical above is its jump half) —
  // sample every tick a spin is live, score the moment it ends. -1 means no spin has finished yet;
  // scoreSpinLevel's own 0 is a real result, "level B", so it cannot double as that sentinel.
  this.spinTracker=new SpinLevelTracker();this.wasSpinning=false;this.spinLevel=-1;
  // sim/moves.ts spinTick's foot change: never surfaced here before, the
  // same decaying-flash idiom game/main.ts's own `flash` uses.
  this.lastChangeCompletedTick=-1;this.footChangeFlash=0;this.combo=new ComboTracker();this.comboFlash=0;this.comboLabel='';
  // game/warmup.ts: a career program can open with its warm-up group, the event's field on the ice
  // with you. No program runs during it; when it ends (or is skipped) the career start runs again,
  // fresh, so the program, its replay and its ice see nothing of the warm-up. Off unless asked.
  // game/motion/player.ts: what the client draws from the motion library this run.
  const runTrack=tracks[this.runTrack];
  // A dance sequence (game/creator.ts) dresses its run with its own style and seed; a career event its own chosen
  // style (CareerState.dances); a character brings their own style otherwise.
  const eventDance=mode==='career'?this.career.dances[index]??null:null;
  const danceStyle=dance?dance.style:eventDance?eventDance:who&&!this.danceStyle?who.dance||null:this.danceStyle??null;
  this.runDance=danceStyle;
  this.motion=new MotionPlayer(danceStyle,runTrack?{bpm:runTrack.bpm,beatsPerBar:runTrack.beatsPerBar,offset:runTrack.offset}:null,this.routine?.event.seconds??180,dance?dance.seed:index+1);
  // game/motion/showtricks.ts: the player's trick button. Drawn only: the solver, score and replay never hear of it.
  this.tricks=new ShowTricks();
  this.iceshow=mode==='iceshow'?new IceShowSession({venue:this.venue,track:this.runTrack,costume:Number.isInteger(options.costume)&&options.costume>=0&&options.costume<=100?options.costume:0}):null;
  this.showCharacter=mode==='iceshow'?(typeof options.character==='string'&&options.character.length>0?options.character:'career'):'career';
  this.showTrickRec=mode==='iceshow'?new IceShowTrickRecorder():null;
  this.showTrickPlay=null;
  this.pendingShowChoices=[];
  this.lastPicker={cycleSkating:false,cycleSlow:false,cycleAir:false,clear:false,cycleNext:false,cycleSet:false};
  this.warmup=null;
  if(mode==='career'&&options.warmup){
   const field=standings(index,null).map(r=>r.name);
   this.warmup=new WarmupGroup(field,options.warmupSeconds??WARMUP_SECONDS);this.routine=null;
  }
  // game/motion/intro.ts: a program asked for it opens with the skater still at her start spot, an
  // idle clip, before the music. The sim is held at tick 0 meanwhile: nothing is stepped or recorded.
  // Off unless asked, so every scripted run (tests, rival_baseline.mjs) starts exactly as before.
  this.introWanted=options.intro??this.introWanted??false;
  this.intro=mode!=='iceshow'&&this.introWanted&&this.routine&&!this.warmup?new ProgramIntro(dance?dance.seed:index+1):null;
  // game/practicenote.ts: free skate is practice ice; after a landing or a fall, one line on what happened.
  this.practiceWatch=mode==='free'?new PracticeWatch(this.state.landed.tick):null;
  // game/commentary.ts: two-person broadcast booth (silent in Free Skate, lessons, rookie, timed, drills).
  const boothSkater=who?.name??this.career.skater?.name??'Your career skater';
  const boothRival=mode==='arcade'?(this.arcade?.current?.rival??''):mode==='career'&&!CAREER_EVENTS[index]?.exhibition?(standings(index,null)[0]?.name??''):'';
  this.commentary=mode==='iceshow'?null:new CommentaryBooth({mode,venue:this.venue,skaterName:boothSkater,eventIndex:index,eventTitle:this.routine?.event.title??'',rivalName:boothRival,exhibition:Boolean(mode==='exhibition'||(mode==='career'&&CAREER_EVENTS[index]?.exhibition)),seed:(index+1)*97+this.runTrack*13,programSeconds:this.routine?.event.seconds??150},this.state.landed.tick);
  // game/poster.ts: "The Line" blade-tracing recorder for end-of-program SVG export and ice coverage.
  this.lineRecorder=new LineRecorder(6,6000,this.state.landed.tick);
  // game/soundscape.ts: Design Bible §5.3-5.5 acoustic mix director (hush, -9 dB jump interiority, clap-along).
  this.soundscape=new SoundscapeDirector({mode,venue:this.venue,musicBpm:runTrack?.bpm??112,musicOffset:runTrack?.offset??0},this.state.landed.tick);
  this.syncGhost(true);
  this.fx.start(this);
  return this.snapshot();
 }
 /** The run's music as beats a second and where the first falls, or null. */
 beatGrid(){const t=tracks[this.runTrack];return t?{bpm:t.bpm,offset:t.offset}:null;}
 /** Setups that have authored routines in game/ghost.ts TRICKS. */
 ghostAvailableSetups(){return [...new Set(TRICKS.map(t=>t.setup))];}
 /** Routines in TRICKS matching the active setup for Free Skate. */
 ghostTricks(){return this.setup?TRICKS.filter(t=>t.setup===this.setup):[];}
 /** Explicit AI Ghost support & status contract for the client UI. */
 ghostSupport(){
  const availableSetups=this.ghostAvailableSetups();
  if(this.player){
   return {enabled:this.ghostEnabled,active:false,supported:false,modeSupported:false,setupSupported:false,stepHasGhost:false,mode:this.mode,setup:this.setup,availableSetups,reason:'AI Ghost is disabled during replay playback.'};
  }
  if(this.mode==='lesson'){
   const step=this.lesson?.step??null;
   const stepHasGhost=Boolean(step?.ghost&&TRICKS.some(t=>t.id===step.ghost));
   const active=Boolean(this.ghostEnabled&&this.ghost&&!this.finished);
   return {enabled:this.ghostEnabled,active,supported:true,modeSupported:true,setupSupported:true,stepHasGhost,mode:this.mode,setup:this.setup,availableSetups,reason:stepHasGhost?'':'This lesson step has no ghost demonstration.'};
  }
  if(this.mode!=='free'){
   return {enabled:this.ghostEnabled,active:false,supported:false,modeSupported:false,setupSupported:false,stepHasGhost:false,mode:this.mode,setup:this.setup,availableSetups,reason:'AI Ghost is available in Free Skate and Lessons only.'};
  }
  const tricks=this.ghostTricks();
  if(!tricks.length){
   const label=this.setup?(SETUPS.find(s=>s.id===this.setup)?.name??this.setup):'Legacy controls';
   return {enabled:this.ghostEnabled,active:false,supported:false,modeSupported:true,setupSupported:false,stepHasGhost:false,mode:this.mode,setup:this.setup,availableSetups,reason:`AI Ghost has no routines for ${label} yet. Switch to Experimental, Simulation, or Dig Gate.`};
  }
  const active=Boolean(this.ghostEnabled&&this.ghost&&!this.finished);
  return {enabled:this.ghostEnabled,active,supported:true,modeSupported:true,setupSupported:true,stepHasGhost:true,mode:this.mode,setup:this.setup,availableSetups,reason:''};
 }
 /** Spawn, keep, or clear the isolated Ghost instance for the current mode/setup. */
 syncGhost(respawn=false){
  if(!this.ghostEnabled||this.player||this.finished){this.ghost=null;return;}
  if(this.mode==='lesson'){
   this.ghost=tutorialGhost(this.lesson?.step??null,respawn?null:this.ghost,this.state,true);
   return;
  }
  if(this.mode==='free'){
   const tricks=this.ghostTricks();
   if(!tricks.length){this.ghost=null;return;}
   const same=!respawn&&this.ghost&&this.ghost.routine.length===tricks.length&&this.ghost.routine.every((t,i)=>t.id===tricks[i].id);
   if(!same)this.ghost=new Ghost(this.state,0,tricks);
   return;
  }
  this.ghost=null;
 }
 setGhost(enabled){
  if(typeof enabled!=='boolean')throw Error('Invalid ghost choice');
  this.ghostEnabled=enabled;
  this.syncGhost(false);
  return this.snapshot();
 }
 ghostView(){
  const g=this.ghost;
  if(!g||!this.ghostEnabled||this.player||this.finished)return null;
  const sup=supportSignal(g.s);
  return {id:g.trick.id,name:g.trick.name,how:g.trick.how,setup:g.trick.setup,pressing:g.pressing,alpha:g.alpha,t:g.t,over:g.over,failed:g.failed,state:g.s,support:sup,footPrep:footPrep(g.s,sup),low:false};
 }
 setAuroraReference(index){
  this.auroraReference=Number.isInteger(index)&&index>=0&&index<AURORA_REFERENCE_LIBRARY.length?index:-1;
  if(this.aurora)this.aurora.setReference(this.auroraReference>=0?AURORA_REFERENCE_LIBRARY[this.auroraReference]:null);
  return this.snapshot();
 }
 auroraView(){
  const a=this.aurora;
  if(!a)return null;
  const c=a.companion,cs=createState(this.params,4.5);
  const hx=Math.cos(c.heading),hy=Math.sin(c.heading),sx=-hy,sy=hx;
  cs.pos={x:c.x,y:c.y};
  cs.heading={x:hx,y:hy};
  cs.vel={x:this.state.vel.x,y:this.state.vel.y};
  cs.lean=c.lean;
  cs.arms=c.arms;
  cs.jump={...cs.jump,z:c.z,phase:c.z>0.08?JUMP_PHASE.Air:JUMP_PHASE.None};
  for(let i=0;i<cs.blade.length;i++){
   const side=i===0?-0.14:0.14;
   cs.blade[i]={...cs.blade[i],contact:{x:c.x+sx*side,y:c.y+sy*side},tangent:{x:hx,y:hy},onIce:c.z<=0.08};
  }
  const sup=supportSignal(cs);
  return {index:a.index,cleared:a.cleared,total:AURORA_GATES.length,score:a.score,done:a.done,title:a.title,hint:a.hint,message:a.toast>0?a.message:'',target:a.target,referenceIndex:this.auroraReference,reference:a.reference?.name??null,companion:{...c},companionFrame:{state:cs,support:sup,footPrep:footPrep(cs,sup),low:false}};
 }
 /** game/motion/track.ts: a clip baked into poses at `fps`, for a client to play with no sim state under it (the podium). */
 motionTrack(o={}){const c=CLIP_BY_ID.get(o.id);if(!c)throw Error('Unknown motion clip');const fps=Number.isFinite(o.fps)?Math.max(5,Math.min(60,o.fps)):TRACK_FPS;return bakeTrack(c,fps);}
 /** game/motion: one clip of the motion library, keys and all, by id. */
 motionClip(id){const c=CLIP_BY_ID.get(id);if(!c)throw Error('Unknown motion clip');return c;}
 /** game/motion/dance.ts: a style laid over a track's bars (the program's length by default), and the styles that suit it. */
 choreograph(o={}){
  const t=tracks[o.track??this.track];if(!t)throw Error('Unknown track');
  const s=styleById(o.style);if(!s)throw Error('Unknown dance style');
  const seconds=Number.isFinite(o.seconds)?Math.max(10,Math.min(360,o.seconds)):150;
  const bars=Math.max(1,Math.floor((seconds-t.offset)/(60/t.bpm*t.beatsPerBar)));
  return {style:s.id,track:o.track??this.track,cues:choreograph(s,{bpm:t.bpm,beatsPerBar:t.beatsPerBar,offset:t.offset,bars},Number.isInteger(o.seed)?o.seed:1),suggested:suggestStyles(t.bpm,t.beatsPerBar).slice(0,5).map(x=>({id:x.style.id,name:x.style.name,fit:x.fit}))};
 }
 /** For a still of the podium: the one event `event` would have, had you scored `score` there. Changes nothing. */
 podiumPreview(event,score){
  if(!Number.isInteger(event)||!CAREER_EVENTS[event])throw Error('Unknown career event');
  if(!Number.isFinite(score))throw Error('A score is a number');
  return {podium:podium(standings(event,score),this.params)};
 }
 /** For a still of the kiss-and-cry: the bench as a finished program placed `place` would have it (1 joy, 2-3 relief, else disappointed). Changes nothing. */
 kissCryPreview(place=1){
  if(!Number.isInteger(place)||place<1)throw Error('A place is a whole number from 1');
  return {kissAndCry:kissAndCry({complete:true,place,score:0,bestBefore:null},this.params)};
 }
 /** Ends the warm-up group and starts the program itself, fresh. */
 endWarmup(){
  if(!this.warmup)throw Error('No warm-up is running');
  return this.start({mode:'career',event:this.event,intro:this.introWanted});
 }
 /** game/modes.ts: a skater by id: "career", "created:<slot>" or "rival:<name>". */
 character(id){
  if(id==='career'){const c=this.career,sheet=c.skater;
   return {id:'career',name:sheet?.name??'Your career skater',origin:originById(sheet?.origin)?.origin??'',profile:c.profile,style:c.activeStyle&&c.style<STYLES.length?c.style:-1,mastery:c.styleMastery[c.style]??0,dance:sheet?.dance??'',costume:sheet?.costume??null,model:sheet?buildModel(sheet.build):null};}
  if(typeof id==='string'&&id.startsWith('created:')){const slot=Number(id.slice(8)),sheet=this.studio.skaters[slot];if(sheet){const c=createdCharacter(slot,sheet);if(c)return c;}}
  if(typeof id==='string'&&id.startsWith('rival:')){const c=rivalCharacter(id.slice(6));if(c)return c;}
  throw Error('Unknown skater');
 }
 /** Every skater a mode can pick, for a menu. */
 characters(){
  const out=[{id:'career',name:this.career.skater?.name??'Your career skater',origin:originById(this.career.skater?.origin)?.origin??'The career'}];
  this.studio.skaters.forEach((s,i)=>{if(s)out.push({id:`created:${i}`,name:s.name,origin:originById(s.origin)?.origin??''});});
  for(const name of Object.keys(RIVAL_BACKSTORIES))out.push({id:`rival:${name}`,name,origin:RIVAL_BACKSTORIES[name].origin});
  return out;
 }
 /** Starts a climb up the arcade ladder (game/modes.ts) as `character`, and its first round. */
 arcadeStart(character='career'){this.character(character);this.arcade=new ArcadeRun(character);return this.start({mode:'arcade'});}
 arcadeResult(r){
  const run=this.arcade,round=run.current,target=round?.target??0,rec=run.record(r.segmentScore,r.complete,this.runEasy);
  let place=0;if(rec.over)place=this.board.add(run,this.who?.name??'Skater');
  return {...rec,target,score:r.segmentScore,rival:round?.rival??'',lives:run.lives,total:run.points,round:run.round,rounds:run.rounds.length,place};
 }
 /**
  * game/creator.ts: the sheet being made. new (origin), trade (from, to), set (field, value),
  * save (slot), load (slot), drop. Returns the snapshot.
  */
 sheetEdit(o={}){
  switch(o.action){
   // A new origin keeps the name, height and costume already chosen; its stats, build, style and dance are the origin's.
   case 'new':{const origin=originById(o.origin);if(!origin)throw Error('Unknown origin');const was=this.sheet;this.sheet=sheetFrom(origin,was?.name??'New skater');if(was)Object.assign(this.sheet,{heightM:was.heightM,costume:was.costume});break;}
   case 'trade':{if(!this.sheet)throw Error('Start a skater first');const why=tradeBlock(this.sheet,o.from,o.to);if(why)throw Error(why);this.sheet=tradePoint(this.sheet,o.from,o.to);break;}
   case 'set':{if(!this.sheet)throw Error('Start a skater first');if(!['name','heightM','build','style','dance','costume'].includes(o.field))throw Error('Unknown field');
    const next=parseSheet({...this.sheet,[o.field]:o.value});if(!next)throw Error('That is off the lists');this.sheet=next;break;}
   case 'save':{if(!this.sheet||!this.studio.setSkater(o.slot,this.sheet))throw Error('That skater could not be kept');break;}
   case 'load':{const s=this.studio.skaters[o.slot];if(!s)throw Error('Nothing in that slot');this.sheet={...s,stats:{...s.stats}};break;}
   case 'drop':this.sheet=null;break;
   default:throw Error('Unknown sheet action');
  }
  return this.snapshot();
 }
 sheetView(){
  const s=this.sheet;if(!s)return null;
  const names=STAT_NAMES,blocks={};
  for(const a of names)for(const b of names)if(a!==b)blocks[`${a}>${b}`]=tradeBlock(s,a,b);
  const origin=originById(s.origin);
  return {...s,overall:sheetOverall(s),lean:leanOf(s.stats),blocks,originTitle:origin?.origin??'',story:origin?.story??'',shaped:origin?.shaped??'',coach:origin?.coach??''};
 }
 /** Creation's shelves: program (slot, value) or dance (slot, value), or clear (shelf, slot). */
 studioEdit(o={}){
  if(o.action==='program'){if(!this.studio.setProgram(o.slot,o.value))throw Error('That program could not be kept');}
  else if(o.action==='dance'){if(!this.studio.setDance(o.slot,o.value))throw Error('That dance could not be kept');}
  else if(o.action==='clear'){if(!['skaters','programs','dances'].includes(o.shelf)||!this.studio.clear(o.shelf,o.slot))throw Error('Nothing to clear there');}
  else throw Error('Unknown studio action');
  return this.snapshot();
 }
 /**
  * A new career for a created skater. The host keeps the career it replaces in its own
  * archive file first (bridge/host.mjs); this only swaps the one in memory.
  */
 newCareer(slot){const s=this.studio.skaters[slot];if(!s)throw Error('Create and keep a skater first');this.career=CareerState.fromSheet(s);this.start({mode:'free'});return this.snapshot();}
 /** game/motion/dance.ts: the dance style event `event` is dressed in, or null for the Settings one. Presentation only. */
 careerDance(event,style){if(!this.career.setDance(event,style??null))throw Error('Unknown career event or dance style');}
 /** The track each career event skates to: its program's own music, or the soundtrack setting. */
 eventTracks(){return this.career.timelines.map(t=>t&&tracks[t.track]?t.track:this.track);}
 /** game/styles.ts in the native career: take up a style (-1 none), or drill the one skated. */
 careerStyle(o={}){if(o.drill)this.career.drillStyle();else{if(!Number.isInteger(o.style))throw Error('Unknown style');this.career.chooseStyle(o.style);}}
 configure(o) {
  if(o.setup!==undefined&&o.setup!==null&&!isSetup(o.setup))throw Error('Unknown skating setup');
  if(o.assistance!==undefined&&(!Number.isFinite(o.assistance)||o.assistance<.5||o.assistance>1))throw Error('Assistance must be 0.5–1');
  if(o.steady!==undefined&&o.steady!==null&&!isSteadyLevel(o.steady))throw Error('Unknown steadying hand');
  if(o.tier!==undefined&&o.tier!==null&&!isRoutedTier(o.tier))throw Error('Unknown assist tier');
  if(o.easy!==undefined&&typeof o.easy!=='boolean')throw Error('Invalid easy mode choice');
  if(o.easy!==undefined)this.easy=o.easy;
  if(o.setup!==undefined){this.setup=o.setup;this.steering=newSchemeState();}
  if(o.assistance!==undefined)this.assistance=o.assistance;
  if(o.controllerProfile!==undefined) {this.controllerProfile=parseControllerProfile(o.controllerProfile);this.steering=newSchemeState();}
  if(o.scheme!==undefined) {if(![0,1,2,3].includes(o.scheme))throw Error('Unknown control scheme');this.scheme=o.scheme;this.steering=newSchemeState();}
  if(o.beginner!==undefined)this.beginner=Boolean(o.beginner);
  if(o.cruise!==undefined)this.cruise=Boolean(o.cruise);
  if(o.track!==undefined){if(!Number.isInteger(o.track)||!tracks[o.track])throw Error('Unknown track');this.track=o.track;}
  if(o.profile!==undefined){if(!Number.isInteger(o.profile)||!SAMPLE_PROFILES[o.profile])throw Error('Unknown profile');this.profile=o.profile;}
  if(this.setup){this.scheme=3;if(this.setup!=='repertoire')this.beginner=false;if(this.setup==='simulation'||this.setup==='experimental'||this.setup==='diggate')this.cruise=false;}
  if(o.steady!==undefined)this.steadyChoice=o.steady;
  if(o.tier!==undefined)this.tier=o.tier;
  if(o.style!==undefined){if(!isStyle(o.style))throw Error('Unknown style');this.style=o.style;this.choreo.setStyle(o.style);}
  // game/motion/dance.ts: the style whose arms dress a run (presentation only), or null for none.
  if(o.danceStyle!==undefined){if(o.danceStyle!==null&&!styleById(o.danceStyle))throw Error('Unknown dance style');this.danceStyle=o.danceStyle;}
  if(o.ghost!==undefined){if(typeof o.ghost!=='boolean')throw Error('Invalid ghost choice');this.ghostEnabled=o.ghost;}
  if(o.commentary!==undefined){if(typeof o.commentary!=='boolean')throw Error('Invalid commentary choice');this.commentaryEnabled=o.commentary;}
  // At once, mid-run too: it is a hand on the input, nothing in the params.
  this.hand.strength=steadyStrength(this.steadyLevel());
  this.syncGhost(false);
 }
 /** The steadying hand in force: the player's choice, else the chosen tier's, else the setup's default. */
 steadyLevel(){return this.steadyChoice??(this.easy?EASY_STEADY:null)??this.tierAssists()?.steadyingHand??steadyDefault(this.setup);}
 /** Blade Explorer's balance and lean assistance: Easy mode's top value, else the player's (0.5–1). */
 leanAssistance(){return this.easy?EASY_ASSISTANCE:this.assistance;}
 /** The figure eight's end: a clean figure joins the router's history, and the result carries its reading. */
 finishCarve(){
  const snap=this.carve.snapshot(),attempt=this.carve.attempt();
  if(attempt)this.routerHistory=pushHistory(this.routerStore,this.routerHistory,attempt);
  savePlayed(this.routerStore,this.played);
  const offer=tierOffer(routerCfg,this.routerHistory,this.tier);
  this.finished=true;
  this.result={title:CARVE_DRILL_TITLE,detail:carveDrillResult(snap),counted:attempt!==null,
   tierOffer:offer.kind==='offer'?{...offer,choices:offer.choices.map(id=>({id,name:tierName(routerCfg,id),recommended:id===offer.recommended}))}:offer};
 }
 /** The player's answer to the drill's offer: recorded for D4 (decide), and the tier taken. */
 tierDecision(o={}){
  const offer=this.result?.tierOffer;
  if(!this.finished||!offer||offer.kind!=='offer')throw Error('No tier offer is open');
  if(!isRoutedTier(o.chosen))throw Error('Unknown assist tier');
  this.routerDecisions=pushDecision(this.routerStore,this.routerDecisions,decide(offer.recommended,o.chosen,this.played));
  savePlayed(this.routerStore,this.played);
  this.tier=o.chosen;this.hand.strength=steadyStrength(this.steadyLevel());
  this.result={...this.result,tierOffer:{kind:'chosen',tier:o.chosen,text:`Skating as ${tierName(routerCfg,o.chosen)}. Change it any time in Settings.`}};
  return this.snapshot();
 }
 routerSerialize(){return this.routerStore.serialize();}
 /** The chosen tier's assists inside what the setup allows (game/tiers.ts assistsFor); null when none is chosen. */
 tierAssists(){return this.tier?assistsFor(this.setup,tierTable[this.tier]):null;}
 advance(controls={},ticks=2,low=false) {
  if(!Number.isInteger(ticks)||ticks<1||ticks>12)throw Error('Tick batches must contain 1–12 ticks');
  const c={...emptyControls(),...controls};
  if(this.partnerEvent)PairRun.validate(c.seats);
  for(const key of ['pairHold','pairLift'])if(c[key]!==undefined&&typeof c[key]!=='boolean')throw Error('Invalid button '+key);
  if(!this.player&&this.scheme===3&&!validHardware(c.hardware))throw Error("Invalid raw controller input");
  for(const [key,value] of Object.entries(emptyControls())) {
   if(typeof value==='number'&&(!Number.isFinite(c[key])||Math.abs(c[key])>10))throw Error('Invalid control '+key);
   if(typeof value==='boolean'&&typeof c[key]!=='boolean')throw Error('Invalid button '+key);
  }
  this.trace=[];this.events=[];this.partnerTrace=[];this.contactHits=[];this.ahead=null;
  this.chosen=!this.player&&(this.scheme!==1||c.weight!==.5||!!this.pilot);
  for(let i=0;i<ticks&&!this.finished;i++) {
   // The moment before the music (game/motion/intro.ts): she stands; the program's clock waits.
   if(this.intro){this.intro.tick(SIM_DT,(c.hardware?.buttons?.[0]??0)>.5||c.push);if(this.intro.done)this.intro=null;continue;}
   if(this.player) {
    this.player.advance();this.state=this.player.state;this.params=this.player.params;this.events=this.player.events;
    resolveRinkCollision(this.state,this.events,this.params,this.stones);
    if(this.pairs&&this.player.input){
     const recorded=this.pairPlayback[this.player.index-1];
     this.pairs.tick(this.state,this.player.input,recorded.actions);
     if(replayDigest(this.pairs.partner,this.pairs.events)!==recorded.digest)this.pairMismatch=true;
    }
    if(this.iceshow&&this.showTrickPlay){
     const held=this.showTrickPlay.applyAtTick(this.state.tick,this.tricks);
     const wasPhase=this.iceshow.phase;
     this.tricks.tick(this.state,held,SIM_DT,this.iceshow.tricksAllowed&&!this.player.divergence);
     const active=this.tricks.frame();
     this.iceshow.tick(SIM_DT,this.tricks.trickSeq,active?{name:active.name,clip:active.clip,set:this.tricks.activeSet??'skating'}:null,this.state.tick);
     if(this.player.done){this.finished=true;this.result=this.iceshow.resultSummary(true,Boolean(this.player.divergence));}
     this.boost.follow(this.state,this.params,this.replayBase);
     this.comboLinked='';this.dance();
     if(wasPhase!=='bow'&&this.iceshow.phase==='bow')this.dance();
    } else {
     if(this.player.done||this.pairMismatch){this.finished=true;this.result={title:this.player.divergence||this.pairMismatch?'Replay mismatch':'Replay verified',detail:`${this.player.index} ticks${this.pairs?' · both partners':''}`,replay:true};}
     // The replay's states dance as the run's did: the same choreographer on the same states.
     this.boost.follow(this.state,this.params,this.replayBase);
     this.comboLinked=this.combo.sample(this.state);this.dance();
    }
    this.fx.tick(this,this.params);
   } else {
    const s=this.state;
    const canPush=!s.fallen&&s.move===MOVE.None&&s.jump.phase===JUMP_PHASE.None&&!c.brake&&!c.spin&&!c.turn&&!c.twizzle&&!c.inaBauer&&!low;
    // No cruise in a lesson: a step asks for the player's own pushes and glides.
    // The boost (game/boost.ts) spends her breath; in pairs she skates at her partner's pace, without it.
    this.boost.press(!this.pilot&&!this.pairs&&!this.partnerEvent&&(c.boost||(this.scheme===3&&boostHeld(c.hardware,this.controllerProfile,this.setup))),s);
    const repeat=canPush&&((s.tick%90===0&&(controls.pushHeld||(this.cruise&&this.mode!=='lesson'&&Math.hypot(s.vel.x,s.vel.y)<5.5)))||this.boost.pushes(s));
    this.ahead=canPush&&!this.pilot?{held:!!controls.pushHeld,cruise:this.cruise&&this.mode!=='lesson'}:null;
    const picker=this.iceshow&&this.scheme===3?trickPickerHeld(c.hardware,this.controllerProfile,this.setup):null;
    const hw=picker?.maskButton12&&c.hardware?{...c.hardware,buttons:c.hardware.buttons.map((b,idx)=>idx===12?0:b)}:c.hardware;
    const live={...c,...(hw!==c.hardware?{hardware:hw}:{}),push:(i===0&&c.push)||repeat,autoPush:repeat,toe:i===0&&c.toe};
    // game/pilot.ts: in a showcase the computer's pad replaces the player's, through Simulation's own mapping, unaided.
    const pad=this.pilot?{...emptyControls(),hardware:this.pilot.pad(s,this.routine?.current,SIM_DT)}:null;
    // The demonstration's controller: every button pressed in this batch stays lit (a 3-tick tap would fall between frames); sticks and triggers are the last tick's.
    if(pad){const h=pad.hardware,shown=this.pilotShown;this.pilotShown={axes:[...h.axes],buttons:h.buttons.map((b,j)=>Math.max(b,i>0&&shown?shown.buttons[j]??0:0)),doing:this.pilot.doing};}
    const mapped=pad?setupInput(pad,s,'simulation',this.steering,this.params,PILOT_PROFILE)
      :this.setup?setupInput(live,s,this.setup,this.steering,this.params,this.controllerProfile,this.leanAssistance())
      :gameInput(live,s,this.scheme,this.steering,low,this.params,this.controllerProfile);
    const coached=!pad&&this.beginner?this.coach.apply(mapped.input,s,this.params,this.scheme!==3&&i===0&&c.cycleJump,SIM_DT):mapped.input;
    // The steadying hand (game/steady.ts) on what the player asked; the recorder keeps what it handed on.
    const eased=this.boost.params(this.params),input=pad?coached:this.boost.shape(this.hand.apply(coached,s,eased),s,eased);
    this.low=mapped.cantilever;
    const skated=this.boost.params(this.params);
    const partnered=this.partnerEvent?this.partnerEvent.input(input,s,c.seats):input;
    this.tick(this.rusty?this.rusty.apply(partnered,s):partnered,(c.pairHold?1:0)|(c.pairLift?2:0),skated);
    this.boost.after(this.state,skated);
    this.fx.tick(this,skated);
    const trickNow=c.trick||(this.scheme===3&&trickHeld(c.hardware,this.controllerProfile,this.setup));
    if(this.iceshow&&this.showTrickRec){
     const wasPhase=this.iceshow.phase;
     while(this.pendingShowChoices.length){const ch=this.pendingShowChoices.shift();this.tricks.choose(ch.set,ch.index);this.showTrickRec.recordChoice(this.state.tick,ch.set,this.tricks.choices()[ch.set]);}
     if(picker)this.applyShowPicker(picker,this.state);
     this.showTrickRec.recordHeld(this.state.tick,trickNow);
     this.tricks.tick(this.state,trickNow,SIM_DT,this.iceshow.tricksAllowed&&!this.finished);
     const active=this.tricks.frame();
     this.iceshow.tick(SIM_DT,this.tricks.trickSeq,active?{name:active.name,clip:active.clip,set:this.tricks.activeSet??'skating'}:null,this.state.tick);
     if(wasPhase!=='bow'&&this.iceshow.phase==='bow')this.dance();
     if(this.iceshow.done&&!this.finished){this.finished=true;this.result=this.iceshow.resultSummary(false,false);}
    } else {
     this.tricks.tick(this.state,trickNow,SIM_DT,!this.pilot&&!this.pairs&&!this.partnerEvent&&!this.finished);
    }
   }
   const [l,r]=this.state.blade,foot=l.inContact===r.inContact?null:l.inContact?0:1;
   if(foot!==this.lone.foot||this.state.tick<this.lone.since)this.lone={foot,since:this.state.tick};
   this.elapsed+=SIM_DT;
   if(this.practiceWatch&&!this.player)this.practiceWatch.observe(this.state);
   if(this.warmup){this.warmup.tick();if(this.warmup.done){this.endWarmup();break;}}
   const lifted=this.tricks.frame()?.off===true;
   if(this.state.tick%4===0)this.trace.push(this.state.blade.map(b=>({x:b.contact.x,y:b.contact.y,contact:b.inContact&&!lifted&&this.state.jump.phase!==JUMP_PHASE.Air&&!this.state.fallen})));
   if(this.pairs&&this.state.tick%4===0)this.partnerTrace.push(this.pairs.partner.blade.map(b=>({x:b.contact.x,y:b.contact.y,contact:b.inContact&&this.pairs.partner.jump.phase!==JUMP_PHASE.Air&&!this.pairs.partner.fallen&&this.pairs.liftPhase==='none'})));
  }
  return this.snapshot();
 }
 // The one foot she is kept on, or null: scripts/stride.gd draws that as an edge, not a stroke. A foot the player chose
 // counts at once. Assisted steering also lifts one while it asks for a deep edge (app/schemes.ts COMMIT_LEAN), as a rule
 // for .3 s in the middle of a stroke, so that counts only once it has lasted; and not while she pushes her way round on
 // what the solver calls crossovers, which take both feet to draw.
 kept(){
  const {foot,since}=this.lone,s=this.state;if(foot===null||this.chosen)return foot;
  return (s.tick-since)*SIM_DT>.45&&!(s.crossover&&this.pushDue(null)!==null)?foot:null;
 }
 // Ticks to the next push that will move her by itself, or null with none coming: scripts/stride.gd brings the free foot
 // in for it. advance()'s own rules for `repeat`, read ahead. Changes nothing.
 beat(){return this.pushDue(this.kept());}
 pushDue(kept){
  const s=this.state,a=this.ahead;if(!a||this.finished)return null;
  let next=(90-s.tick%90)%90;if(next*SIM_DT<s.strokeTime-1e-9)next+=90;
  // The feet take turns, and one that is off the ice pushes nothing: kept on the other, she waits for its own turn.
  const idle=kept===s.strokeFoot;if(idle)next+=90;
  // Cruise pushes only below 5.5 m/s, so this needs her speed by then: up there a push adds .7 m/s each second and a
  // glide loses .07+.0056v^2, both measured. Too close to call, it is coming: a foot in early can wait beside the other,
  // and one called late has to snap in.
  const v=Math.hypot(s.vel.x,s.vel.y),driven=Math.max(0,s.strokeTime);
  const speed=v+.7*driven-(.07+.0056*v*v)*(next*SIM_DT-driven);
  const beat=Math.min(a.held||a.cruise&&speed<5.53?next:Infinity,this.boost.pushDue(s)+(idle?60:0));
  return Number.isFinite(beat)?beat:null;
 }
 // The hits of this batch of ticks, for fx/boards_fx.gd. A dozen is more than a frame can show.
 note(hit){if(hit&&(this.contactHits??=[]).length<12)this.contactHits.push(hit);}
 /** Same solver and recording order as Ice Run; renderer never writes physics. */
 tick(input,pairActions=0,params=this.params) {
  const events=[];
  step(this.state,input,params,SIM_DT,events,this.ice);
  if(!this.unrecorded)this.recorder.capture(input,params,this.state,events,['A','B','C','D'][this.scheme]);
  this.meter.sample(this.state,input,events,SIM_DT);
  this.elements.sample(this.state,events,supportSignal(this.state),SIM_DT);
  // game/contact.ts: the soft boards when the run asked for them; either way the client hears of the hit.
  this.note(this.contact==='soft'?resolveBodyContact(this.state,events,params):boardsImpact(this.state,this.stones));
  resolveRinkCollision(this.state,events,params,this.stones);this.events.push(...events);
  // Taken as it happens, so walking out of a program does not undo a fall.
  const hit=this.fallWatch?.sample(this.state);
  if(hit){const hurt=this.career.takeFall(hit);if(hurt)this.newInjuries.push(BODY_REGIONS.find(r=>r.id===hurt).injury);}
  if(this.pairs){
   this.pairs.tick(this.state,input,pairActions);
   if(this.contact==='soft'&&!this.pairs.holding)this.note(separatePartners(this.state,this.pairs.partner));
   if(this.pairFrames.length<this.recorder.ticks)this.pairFrames.push({actions:pairActions,digest:replayDigest(this.pairs.partner,this.pairs.events)});
   if(this.pairs.done){this.finished=true;this.result=this.pairs.result();}
  }
  if(this.partnerEvent){this.partnerEvent.tick(this.state);if(this.partnerEvent.done){this.finished=true;this.result=this.partnerEvent.result();}}
  this.practice.sample(this.state,this.low,SIM_DT);
  if(this.mode==='rookie')this.rookie.sample(this.state,SIM_DT);
  if(this.circuit)this.circuit.sample(this.state,SIM_DT);
  if(this.glacier)this.glacier.sample(this.state,SIM_DT);
  if(this.aurora)this.aurora.sample(this.state,SIM_DT);
  if(this.floating)this.floating.sample(this.state,SIM_DT,this.params);
  if(this.carve&&!this.finished)this.carve.sample(this.state,SIM_DT);
  this.played+=SIM_DT;
  if(this.drill&&!this.drill.done)this.drill.sample(this.state,input,SIM_DT);
  if(this.lesson&&!this.lesson.done){
   const at=this.lesson.step;this.lesson.sample(this.state,SIM_DT);
   if(this.lesson.step!==at)this.lessonXp+=this.career.recordLesson(at.id);
   if(this.lesson.done)this.finishLesson();
   else if(this.lesson.entry&&entryOnBeat(this.params,this.lesson.entry,this.state.tick))this.placeForLesson(this.lesson.entry);
  }
  if(this.mode==='timed')this.run.sample(this.state,SIM_DT);
  // Free Skate stays quiet per the bible. The original playground remains available in runtime.
  if(this.mode!=='iceshow'&&this.state.landed.tick>=0&&this.scoredTick!==this.state.landed.tick){
   this.scoredTick=this.state.landed.tick;const landed=this.state.landed,scored=scoreJump(tables,landed);this.technical+=scored?.score??0;
   // The element call the broadcast shows: the protocol's label and the panel's GOE, beside the landing's own tier.
   const tier=landingTier(landed);
   this.lastElement={tick:landed.tick,label:scored?.label??'',name:jumpName(landed),goe:scored?.goe??null,panel:scored?.panel??[],score:scored?.score??0,base:scored?.baseValue??0,tier,tierTitle:TIER_TITLES[tier],landingQuality:landed.landingQuality,takeoffQuality:landed.takeoffQuality};
   // The run's highlight: its best-scoring element, for the instant replay.
   if(scored&&(!this.bestElement||scored.score>this.bestElement.score))this.bestElement={...this.lastElement};
  }
  if(this.state.spin.changeCompletedTick>=0&&this.state.spin.changeCompletedTick!==this.lastChangeCompletedTick){
   this.lastChangeCompletedTick=this.state.spin.changeCompletedTick;this.footChangeFlash=1.2;
  }
  this.footChangeFlash=Math.max(0,this.footChangeFlash-SIM_DT);
  const linked=this.mode==='iceshow'?'':this.combo.sample(this.state);this.comboLinked=linked;if(linked){this.comboLabel=linked;this.comboFlash=1.8;}
  this.comboFlash=Math.max(0,this.comboFlash-SIM_DT);
  const spinning=this.state.move===MOVE.Spin;
  let completedSpinLevel=null;
  if(spinning)this.spinTracker.sample(this.state.spin);
  else if(this.wasSpinning){this.spinLevel=scoreSpinLevel(this.spinTracker.finish(),spinThresholds,this.spinTracker.footChanges,this.spinTracker.variations).level;completedSpinLevel=this.spinLevel;this.spinTracker.reset();}
  this.wasSpinning=spinning;
  if(this.routine)this.routine.sample(this.state,this.low,SIM_DT,events);
  if(this.routine?.done) {
   const r=this.routine,bestBefore=this.mode==='career'?this.career.best[this.event]??null:null,lastOuting=this.mode==='career'?this.career.history.at(-1):undefined,xp=this.mode==='career'?this.career.award(r,this.runEasy):0;
   // Forward the existing sheet and totals; Godot formats them without parsing
   // prose or recalculating scores. Null PCS remains distinguishable from zero.
   const protocol=r.sheet?{lines:r.sheet.lines,tes:r.technicalScore,pcs:r.pcsScore?.total??null,deductions:r.deductions,total:r.segmentScore,
    // The components' own scores, for the kiss and cry's breakdown (sim/pcs.ts).
    components:r.pcsScore?{composition:r.pcsScore.composition,presentation:r.pcsScore.presentation,skatingSkills:r.pcsScore.skatingSkills}:null}:null;
   const stopped=r.complete?null:{element:ELEMENTS[r.current].title,how:elementHow(r.current,howContext(this.setup,this.controllerProfile))};
   // game/story.ts: the chapter's ending for a career run, and the season's after the championship.
   const story=this.mode==='career'?outcome(this.event,r.medal,r.complete):'';
   // Each season's last event carries its last words, by your place in that season's table.
   const last=this.mode==='career'&&r.complete&&seasonEnds(this.event),season=seasonOf(this.event);
   const place=last?seasonTable(this.career.best,season).find(x=>x.you)?.place??0:0;
   // Which authored scenes fit (fx/ui/cutscenes.json): the medal, and a season's end by the same place as its words.
   const seasonEnd=last?{season,place:place===1?'champion':place<=3?'podium':'field'}:null;
   // What the career opens next, once award() has paid: the following event, null when it is locked or there is none.
   const up=this.event+1,next=this.mode==='career'&&r.complete&&up<CAREER_EVENTS.length&&up<=this.career.unlocked?{event:up,title:CAREER_EVENTS[up].title,season:seasonOf(up)}:null;
   this.finished=true;this.result={highlight:this.bestElement,medal:r.medal,seasonEnd,next,story,finale:last?finale(place,season):'',title:r.complete?`${MEDALS[r.medal]} on ice`:'One more rehearsal',detail:`${r.index}/${r.event.routine.length} elements · ${r.falls} falls${r.cues?` · ${r.cueResults.filter(x=>x==='on').length}/${r.cues.length} on the music`:''}`,protocol,xp,complete:r.complete,stopped,body:this.bodyNote(),standings:this.mode==='career'&&r.complete&&!CAREER_EVENTS[this.event].exhibition?standings(this.event,r.segmentScore):null,memory:this.mode==='career'&&this.career.history.at(-1)!==lastOuting?afterRun(this.career.history):[]};
   // game/podium.ts: the top three as standing sim states, for a client to pose like any skater.
   this.result.podium=this.result.standings?podium(this.result.standings,this.params):null;
   // game/kisscry.ts: the bench, the marks and her reaction, before the podium. Career events only.
   if(this.mode==='career'&&!CAREER_EVENTS[this.event].exhibition)this.result.kissAndCry=kissAndCry({complete:r.complete,place:this.result.standings?.find(x=>x.you)?.place??null,score:r.segmentScore,bestBefore},this.params);
   if(this.mode==='arcade'){const a=this.result.arcade=this.arcadeResult(r);
    this.result.title=a.won?`You beat ${a.rival}`:`${a.rival} holds`;
    this.result.story=a.cleared?`The whole ladder, ${a.total} points.${a.place?` Number ${a.place} on the board.`:''}`:a.over?`Out of lives on round ${a.round+1}: ${a.total} points.${a.place?` Number ${a.place} on the board.`:''}`:a.won?`${a.score.toFixed(2)} against ${a.target.toFixed(2)}: +${a.points} points. Next: round ${a.round+1}.`:`${a.score.toFixed(2)} against ${a.target.toFixed(2)}${r.complete?'':', the program unfinished'}. ${a.lives} ${a.lives===1?'life':'lives'} left.`;}
   if(this.mode==='exhibition'){this.result.title=r.complete?'Skated for the crowd':'The music ran out first';this.result.story='Nobody judged it. The protocol below is what a panel would have seen.';}
   if(this.mode==='showcase'){this.result.title=`${this.showcase.name} skated it`;this.result.story=this.showcase.left.length?`Left out: ${this.showcase.left.map(id=>ELEMENTS[id].title).join(', ')}. The computer has no measured way to skate those yet.`:'Every element was the computer\'s, through the same pad and physics you skate with.';}
  } else if(this.drill?.done&&!this.finished){const gained=this.career.recordDrill(this.drill.focus,this.drill.score,this.runEasy);this.finished=true;this.result={title:`${ARM_FOCUS[this.drill.focus].title} drill: ${this.drill.score} / 100`,body:this.bodyNote(),detail:gained>0?`A new best, up ${gained}. Your arms give up less for ${ARM_FOCUS[this.drill.focus].title} now.`:`Your best stays ${this.career.armBest[this.drill.focus]}.`,complete:true};
  } else if(this.carve?.done&&!this.finished){this.finishCarve();
  } else if(this.mode==='timed'&&this.run.done){this.finished=true;this.result={title:'Your lines, recorded',detail:`${this.run.score} points · ${this.run.collected} lights · ${this.run.falls} falls`,complete:true};}
  // game/ghost.ts: tick strictly after player solver, recorder, ice, score and lesson updates.
  // Reads player state only; never writes player state, ice, replay or score.
  if(this.mode==='lesson')this.ghost=tutorialGhost(this.lesson?.step??null,this.ghost,this.state,this.ghostEnabled&&!this.finished);
  if(this.ghost&&!this.finished)this.ghost.tick(this.state);
  else if(this.finished)this.ghost=null;
  // game/poster.ts & game/commentary.ts: strictly read-only presentation observers.
  if(this.lineRecorder)this.lineRecorder.sample(this.state,completedSpinLevel);
  if(this.soundscape){
   this.soundscape.observe({
    state:this.state,
    dt:SIM_DT,
    elapsed:this.elapsed,
    routineCurrent:this.routine&&!this.routine.done?this.routine.current:null,
    routineComplete:this.routine?.complete??false,
    routineDone:this.routine?.done??false,
    comboLabel:this.comboFlash>0?this.comboLabel:'',
    completedSpinLevel,
    inIntro:Boolean(this.intro),
    inWarmup:Boolean(this.warmup),
    finished:this.finished,
   });
  }
  if(this.commentary&&this.commentaryEnabled&&!this.player){
   this.commentary.observe({
    state:this.state,
    dt:SIM_DT,
    elapsed:this.elapsed,
    routineCurrent:this.routine&&!this.routine.done?this.routine.current:null,
    routineIndex:this.routine?this.routine.index:-1,
    routineTotal:this.routine?this.routine.event.routine.length:0,
    routineComplete:this.routine?.complete??false,
    routineDone:this.routine?.done??false,
    routineFalls:this.routine?.falls??0,
    medal:this.routine?.medal??0,
    comboLabel:this.comboFlash>0?this.comboLabel:'',
    completedSpinLevel,
    footChange:this.footChangeFlash>1.15,
    pairsLiftPhase:this.pairs?.liftPhase??null,
    inIntro:Boolean(this.intro),
    inWarmup:Boolean(this.warmup),
    finished:this.finished,
   });
  }
  this.dance();
 }
 /**
  * A plan for a menu's preview, with no run: the style's port de bras, a jump's exit at a quality,
  * a combination's finale, a fall, a rise, the bow (game/choreo.ts), on this skater's body.
  */
 previewChoreo(o={}){
  const style=styleOf(isStyle(o.style)?o.style:this.style),ph=physiqueOf(this.mode==='career'?this.career.bodyProfile:SAMPLE_PROFILES[this.profile]);
  const what=String(o.what??'phrase');let kind='phrase',label='',rel='right',keys=[],dur=0;
  if(what==='phrase'){const n=style.phrases.length,i=((Number.isInteger(o.index)?o.index:0)%n+n)%n;keys=phraseKeys(style.phrases[i],0.6,style,0);label=`${style.title} port de bras ${i+1}`;}
  else if(what==='landing'){
   const revs=Number.isInteger(o.revolutions)?o.revolutions:3,tier=String(o.tier??'flow');
   const r={...noResult(),tick:0,kind:Number.isInteger(o.jump)?o.jump:4,revolutions:revs,turned:revs,takeoffQuality:.8,height:.3,airTime:.5,
    landingQuality:{flow:.92,solid:.66,tight:.42,stepout:.28,twofoot:.6,under:.6}[tier]??.92,stepOut:tier==='stepout',twoFoot:tier==='twofoot',rotationCall:tier==='under'?2:0,shortBy:tier==='under'?.3:0};
   const built=landingPlanKeys(r,{style,physique:ph,fatigue:0,finale:Boolean(o.finale),combo:o.finale?'3Lz+3T':''});keys=built.keys;dur=built.dur;label=built.label;kind='landing';rel='support';
  }
  else if(what==='fall'){const v=Object.hasOwn(FALL_TITLES,o.variant)?o.variant:'washout';keys=fallKeys(v,ph);kind='fall';rel='fall';label=FALL_TITLES[v];dur=keys.at(-1).t+1.8;}
  else if(what==='rise'){const v=Object.hasOwn(RISE_TITLES,o.variant)?o.variant:'kneel';keys=riseKeys(v);kind='rise';rel='fall';label=RISE_TITLES[v];}
  else if(what==='bow'){keys=bowKeys(style);kind='bow';rel='left';label=`The bow · ${style.title}`;}
  else if(what==='line'){
   // A move's held line in this style: an upright spin's open arms, a camel's, a sit spin's, a spiral's, an Ina Bauer's arch.
   const move=String(o.move??'spin'),pair={spin:style.spin,camel:style.camel,sit:style.sit,spiral:style.spiral,ina:['victory','victory'],air:style.air==='rippon'?['overhead','overhead']:style.air==='tano'?['overhead','tuck']:['tuck','tuck']}[move]??style.spin;
   const ina=move==='ina',spiral=move==='spiral'||ina;
   const hold={t:0,armA:STYLE_SHAPE(pair[0],style),armB:STYLE_SHAPE(pair[1],style),trunk:{pitch:ina?-.25:0,roll:0,twist:0,chin:ina?.3:style.chin,turn:0},...(spiral?{leg:[.12,.66,.72],point:1}:{})};
   keys=[hold,{...hold,t:2.6}];kind=move==='air'?'air':spiral?'spiral':'spin';rel='support';
   label=move==='air'?`${style.title} in the air: ${{tuck:'the tuck',tano:'a Tano, one arm overhead',rippon:'a Rippon, both arms overhead'}[style.air]}`:`${style.title} ${{spin:'upright spin',camel:'camel spin',sit:'sit spin',spiral:'spiral',ina:'Ina Bauer'}[move]??'spin'} line`;
  }
  else throw Error('Unknown preview');
  if(!dur)dur=keys.at(-1).t+.4;
  return {plan:{id:-1,kind,label,rel,at:0,dur,blendIn:.25,blendOut:.4,weight:1,keys}};
 }
 /** game/choreo.ts on the state this tick left: presentation only, so a replay of the same states dances the same. */
 dance(){
  const t=tracks[this.runTrack??this.track];
  this.choreo.sample(this.state,{time:this.elapsed,beat:t?{bpm:t.bpm,offset:t.offset}:null,combo:this.comboLinked??'',expression:this.armStyle??1,finished:this.finished||(this.mode==='iceshow'&&this.iceshow?.phase==='bow'),bows:this.mode==='career'||this.mode==='composer'||this.mode==='iceshow',fallError:this.params.fallError,boost:this.boost.level});
  this.comboLinked='';
 }
 finishLesson(){
  const l=this.lesson,title=this.course==='trust'?'You trust the ice.':this.course==='glacial-tarn'?'The tarn is yours.':'Your hands know the way.';
  const skipped=l.skipped.map(id=>l.steps.find(x=>x.id===id)?.title).filter(Boolean);
  this.finished=true;this.ghost=null;
  this.result={title,detail:`${l.steps.length-skipped.length}/${l.steps.length} steps${l.falls?` · ${l.falls} fall${l.falls>1?'s':''} you got up from`:' · without a fall'}${skipped.length?` · skipped: ${skipped.join(', ')}`:''}`,xp:this.lessonXp,lesson:true,complete:true};
 }
 /**
  * The instant replay's cue: a replay (replay() first) carried on, without a snapshot for every
  * frame, to `tick`. The same states as the run, so its element lands at its own tick again.
  */
 seek(tick){
  if(!this.player)throw Error('Start a replay first');
  if(!Number.isInteger(tick)||tick<0)throw Error('Invalid tick');
  while(!this.finished&&this.state.tick<tick)this.advance({},Math.min(12,tick-this.state.tick));
  return this.snapshot();
 }
 /** Put a lesson try at its measured entry, on a fresh sheet and outside replay recording. */
 placeForLesson(entry){
  this.state=entryState(this.params,entry,this.state.tick);this.steering=newSchemeState();
  this.ice=new IceGrid(this.params.rinkHalfLength,this.params.rinkHalfWidth);
  this.recorder=new ReplayRecorder(this.params,4.5);this.unrecorded=true;this.boost.reset();
  this.lesson.entered(this.state);
  this.syncGhost(true);
 }
 /** The player moves past a step. It pays nothing. */
 skipStep(){if(!this.lesson||this.finished)throw Error('No lesson is running');this.lesson.skip();if(this.lesson.done)this.finishLesson();else this.syncGhost(false);return this.snapshot();}
 chooseTrick(set,index=null){
  if(!TRICK_SETS.includes(set))throw Error('Unknown trick set');
  if(index!==null&&!Number.isInteger(index))throw Error('Invalid trick index');
  const next=index===null?null:((index%SHOW_TRICKS[set].length)+SHOW_TRICKS[set].length)%SHOW_TRICKS[set].length;
  if(this.iceshow&&this.showTrickRec&&!this.player){this.pendingShowChoices.push({set,index:next});this.tricks.choose(set,next);}
  else this.tricks.choose(set,next);
  return this.snapshot();
 }
 applyShowPicker(picker,state){
  const prev=this.lastPicker;
  const step=set=>{const next=(this.tricks.upcoming(set).index+1)%SHOW_TRICKS[set].length;this.tricks.choose(set,next);this.showTrickRec.recordChoice(state.tick,set,next);};
  if(picker.cycleSet&&!prev.cycleSet)this.iceshow.cycleBrowsedSet();
  if(picker.cycleSkating&&!prev.cycleSkating){this.iceshow.browsedSet='skating';step('skating');}
  if(picker.cycleSlow&&!prev.cycleSlow){this.iceshow.browsedSet='slow';step('slow');}
  if(picker.cycleAir&&!prev.cycleAir){this.iceshow.browsedSet='air';step('air');}
  if(picker.cycleNext&&!prev.cycleNext)step(this.iceshow.browsedSet);
  if(picker.clear&&!prev.clear){for(const set of TRICK_SETS){this.tricks.choose(set,null);this.showTrickRec.recordChoice(state.tick,set,null);}}
  this.lastPicker={cycleSkating:picker.cycleSkating,cycleSlow:picker.cycleSlow,cycleAir:picker.cycleAir,clear:picker.clear,cycleNext:picker.cycleNext,cycleSet:picker.cycleSet};
 }
 exportIceShow(){
  if(this.mode!=='iceshow'||!this.iceshow||!this.showTrickRec||this.unrecorded)throw Error('Start an Ice Show first.');
  if(this.pendingShowChoices.length){for(const ch of this.pendingShowChoices)this.showTrickRec.recordChoice(this.state.tick,ch.set,ch.index);this.pendingShowChoices=[];}
  return serializeIceShowSave({schema:ICESHOW_SCHEMA,venue:this.iceshow.venue,track:this.iceshow.track,costume:this.iceshow.costume,style:this.style,character:this.showCharacter??'career',replay:JSON.parse(this.recorder.toJson()),trickEvents:this.showTrickRec.events()});
 }
 replayIceShow(json){
  const saved=parseIceShowSave(json,{trackCount:tracks.length});
  this.start({mode:'iceshow',venue:saved.venue,track:saved.track,costume:saved.costume,character:saved.character});
  this.style=saved.style;this.choreo.setStyle(saved.style);
  this.player=new ReplayPlayer(saved.replay);
  this.showTrickPlay=new IceShowTrickPlayer(saved.trickEvents);
  this.showTrickRec=null;
  this.state=this.player.state;this.params=this.player.params;this.replayBase={...saved.replay.initial.params};
  this.runEasy=false;
  return this.snapshot();
 }
 replay(json){
  if(typeof json!=='string'||json.length>MAX_REPLAY_BYTES)throw Error('Replay is too large');
  const root=JSON.parse(json),paired=root?.format==='edgework-pairs/1';
  if(root?.schema===ICESHOW_SCHEMA)return this.replayIceShow(json);
  const clip=parseReplay(paired?JSON.stringify(root.solo):json);
  if(paired&&(!Array.isArray(root.partners)||root.partners.length!==clip.frames.length||typeof root.challenge!=='boolean'
   ||root.partners.some(f=>!f||!Number.isInteger(f.actions)||f.actions<0||f.actions>3||!Number.isInteger(f.digest)||f.digest<0||f.digest>0xffffffff)))throw Error('Invalid pairs replay');
  this.start({mode:'free'});this.player=new ReplayPlayer(clip);this.lesson=null;this.ghost=null;this.state=this.player.state;this.params=this.player.params;this.replayBase={...clip.initial.params};
  // A replay skates the params it recorded; nothing in them says Easy, so it is never tagged (and sets no record).
  this.runEasy=false;
  if(paired){this.mode='pairs';this.pairs=new PairsSession(this.state,this.params,root.challenge);this.pairPlayback=root.partners;}
  return this.snapshot();
 }
 // A placed lesson is unrecorded too, but it only has an empty clip to give; the pairs event and soft contact move
 // her in ways a replay cannot repeat, so those refuse.
 exportReplay(){if(this.mode==='pairevent'||this.contact==='soft')throw Error('This assisted run is not replay-recorded.');if(this.mode==='iceshow'&&this.showTrickRec)return this.exportIceShow();return this.pairs?JSON.stringify({format:'edgework-pairs/1',challenge:this.pairs.challenge,solo:JSON.parse(this.recorder.toJson()),partners:this.pairFrames}):this.recorder.toJson();}
 /** game/poster.ts: export "The Line" stylised SVG tracing poster for the current/finished run. */
 exportPoster(options={}){
  const samples=this.lineRecorder?.samples??[];
  const markers=this.lineRecorder?.markers??[];
  const theme=options.theme&&Object.hasOwn(POSTER_THEMES,options.theme)?options.theme:themeForVenue(this.venue??'grand-prix');
  const venueName=venueById(this.venue??'grand-prix')?.name??'Northlight Arena';
  const r=this.routine;
  const medalLabel=r&&r.complete&&MEDALS[r.medal]?MEDALS[r.medal]:'';
  const meta={
   title:options.title??r?.event.title??(this.mode==='free'?'Free Skate Line':'Edgework Session'),
   skaterName:options.skaterName??this.who?.name??this.career.skater?.name??'Your career skater',
   venueName,
   mode:this.mode,
   durationSeconds:this.elapsed,
   tes:r?r.technicalScore:null,
   pcs:r?.pcsScore?.total??null,
   totalScore:r?r.segmentScore:null,
   medalLabel,
   iceCoverage:this.ice.coverage(),
   theme,
   stones:this.stones,
  };
  return {svg:renderLinePoster(samples,markers,meta),coverage:analyzeTrace(samples,markers,this.ice.coverage()),theme,sampleCount:samples.length,markerCount:markers.length};
 }
 setArmFocus(focus){if(![0,1,2].includes(focus))throw Error('Unknown arm focus');this.career.armFocus=focus;}
 /** A new injury this run, in words; empty when there is none. */
 bodyNote(){
  const armed=this.mode==='career'||this.mode==='armdrill',worn=armed?wearNote(this.wearStart,this.career.wear):'';
  return [this.newInjuries.length?`${this.newInjuries.join(' and ')}: too many falls. It will cost you until you rest it.`:'',worn].filter(Boolean).join(' ');
 }
 rest(region){if(!BODY_REGIONS.some(r=>r.id===region))throw Error('Unknown body region');this.career.rest(region);}
 drillFamily(family){if(!JUMP_FAMILIES.some(f=>f.id===family))throw Error('Unknown jump family');this.career.drill(family);}
 setPlan(event,plan){if(!this.career.setPlan(event,plan))throw Error('That program leaves out what this event asks for');}
 /**
  * The Composer's editor: a draft timeline for one career event, checked on
  * every edit by game/composer.ts and saved only when asked. Returns the snapshot.
  */
 timeline(o={}){
  const i=o.event??this.draft?.event;
  if(!Number.isInteger(i)||!CAREER_EVENTS[i])throw Error('Unknown career event');
  const event=CAREER_EVENTS[i],grid=n=>{if(!tracks[n])throw Error('Unknown track');return tracks[n];};
  switch(o.action){
   case 'open':{const saved=this.career.timelines[i];
    this.draft={event:i,timeline:saved??spreadTimeline(event,grid(this.track),this.track,this.career.planned(i).routine)??spreadTimeline(event,grid(this.track),this.track,event.routine)};break;}
   case 'track':{const d=this.needDraft(i);d.timeline=retime(event,grid(d.timeline.track),grid(o.track),d.timeline,o.track);break;}
   case 'nudge':{const d=this.needDraft(i),next=nudge(event,grid(d.timeline.track),d.timeline,o.index,o.by);if(next)d.timeline=next;break;}
   case 'add':{const d=this.needDraft(i);if(!Object.hasOwn(ELEMENTS,o.id))throw Error('Unknown element');const next=addCue(event,grid(d.timeline.track),d.timeline,o.id);if(!next)throw Error('No room: move the last element earlier, or take one of yours out');d.timeline=next;break;}
   case 'remove':{const d=this.needDraft(i),next=removeCue(event,d.timeline,o.index);if(!next)throw Error('The event asks for that one');d.timeline=next;break;}
   case 'spread':{const d=this.needDraft(i),next=spreadTimeline(event,grid(d.timeline.track),d.timeline.track,sortedCues(d.timeline).map(c=>c.id));if(next)d.timeline=next;break;}
   case 'save':{const d=this.needDraft(i);const check=checkTimeline(event,grid(d.timeline.track),d.timeline);if(!check.ok||!this.career.setTimeline(i,d.timeline,grid(d.timeline.track)))throw Error(check.problems[0]??'That program cannot be saved');break;}
   case 'clear':this.career.clearTimeline(i);this.draft=null;break;
   case 'close':this.draft=null;break;
   default:throw Error('Unknown timeline action');
  }
  return this.snapshot();
 }
 /** A rusty family's higher bar, in words, while the current element is a jump. */
 rustNote(r){
  if(r.current!=='jump'||!r.rust||!(r.rust.toe>0||r.rust.edge>0))return '';
  const bar=f=>r.jumpBar(f==='toe'?0:1).toFixed(2);
  return ` Rust: a toe jump needs ${bar('toe')} of a turn here, an edge jump ${bar('edge')}.`;
 }
 needDraft(i){if(!this.draft||this.draft.event!==i)throw Error('Open the program on its music first');return this.draft;}
 draftView(){
  const d=this.draft;if(!d)return null;
  const event=CAREER_EVENTS[d.event],g=tracks[d.timeline.track],need=requiredCues(event,d.timeline);
  return {event:d.event,track:d.timeline.track,bars:barCount(g,event.seconds),barSeconds:barSeconds(g),offset:g.offset,barsPerPhrase:g.barsPerPhrase,seconds:event.seconds,
   saved:JSON.stringify(this.career.timelines[d.event])===JSON.stringify(d.timeline),
   cues:sortedCues(d.timeline).map((c,k)=>({id:c.id,title:ELEMENTS[c.id].title,bar:c.bar,at:barStart(g,c.bar),required:need[k]})),
   check:checkTimeline(event,g,d.timeline)};
 }
 /** The atelier: a design dressed for a preview, never saved. */
 dress(design){const d=parseDesign(design);if(!d)throw Error('That design uses something off the lists');return designSkin(d,-1);}
 /** game/skates.ts: the skates worn. Cosmetic only; the client keeps the choice in its preferences, as it does the costume. */
 setSkates(choice){this.skates=parseSkates(choice);}
 saveDesign(slot,design){if(!this.wardrobe.set(slot,design))throw Error('That design could not be kept');}
 train(stat){if(!STAT_NAMES.includes(stat))throw Error('Unknown training skill');this.career.train(stat);}
 snapshot() {
  const s=this.state,r=this.routine,l=this.lesson,words=howContext(this.setup,this.controllerProfile);
  // Turn's own kind, broken down the same way game/main.ts's free-skate HUD
  // already does — this bridge used to say the bare 'Turn' for all six.
  const turnLabel=s.turn.against?(s.turn.kind===TURN_KIND.Counter?'Counter':'Bracket')
   :s.turn.kind===TURN_KIND.Mohawk?'Mohawk':s.turn.kind===TURN_KIND.Choctaw?'Choctaw'
   :s.turn.kind===TURN_KIND.Loop?'Loop':s.turn.kind===TURN_KIND.Rocker?'Rocker'
   :'Three-turn';
  const trick=this.finished?null:this.tricks?.frame()??null;
  const move=trick?trick.name:s.fallen?`Recover · ${recoverHow(words)}`:s.jump.phase===JUMP_PHASE.Air?'Jump · in flight':s.jump.phase===JUMP_PHASE.Load?'Gather · release to take off':s.move===MOVE.Spin?'Spin':s.move===MOVE.Twizzle?'Twizzle':s.move===MOVE.InaBauer?'Ina Bauer':s.move===MOVE.Spiral?'Spiral':s.move===MOVE.Turn?turnLabel:this.low?'Cantilever':s.crossover&&s.strokeTime>0?'Crossover':'Glide';
  const baseMotion=this.motion?this.motion.frame(s,this.elapsed):null;
  const motion=this.partnerEvent?.view().bodies.lead??(this.intro?this.intro.frame():trick??stepClipFrame(s,!this.finished&&r&&!r.done?r.current:null)??baseMotion);
  return {iceshow:this.iceshow?{...this.iceshow.view(),replaying:Boolean(this.player),upcoming:this.tricks.upcomingAll(),activeSet:trickSetFor(s),picker:trickPickerBindings(this.controllerProfile,this.setup)}:null,pairEvent:this.partnerEvent?.view()??null,pairPartner:this.partnerEvent?.partner()??null,recordable:!this.unrecorded,contact:this.contactHits?.length?this.contactHits:null,pack:this.fx.view(motion),choreo:this.choreo.view(this.elapsed),element:this.lastElement,style:this.style,venue:this.venue??'grand-prix',sheet:this.sheetView(),studio:{skaters:this.studio.skaters,programs:this.studio.programs,dances:this.studio.dances},characters:this.characters(),
   arcade:this.arcade?{character:this.arcade.character,round:this.arcade.round,rounds:this.arcade.rounds.map(r=>({event:r.event,rival:r.rival,target:r.target,title:r.program.title})),lives:this.arcade.lives,points:this.arcade.points,over:this.arcade.over,cleared:this.arcade.cleared}:null,board:this.board.entries,
   showcase:this.showcase,pilotPad:this.pilot?this.pilotShown:null,who:this.who?{id:this.who.id,name:this.who.name,costume:this.who.costume,model:this.who.model??null}:null,
   motion,intro:this.intro?{clip:this.intro.clip,left:this.intro.left,seconds:this.intro.seconds}:null,danceStyle:this.danceStyle??null,runDance:this.runDance??null,warmup:this.warmup?this.warmup.snapshot():null,pairs:this.pairs?{...this.pairs.snapshot(),trace:this.partnerTrace}:null,ghost:this.ghostView(),ghostStatus:this.ghostSupport(),setup:this.setup,assistance:this.assistance,controllerRequest:this.steering.full?.request??null,controllerProfile:this.controllerProfile,controllerBindings:ACTIONS.map(a=>({name:a.name,key:a.key,binding:bindingLabel(this.controllerProfile,a.id)})),state:this.intro?{...s,vel:{x:0,y:0},yawRate:0}:s,support:supportSignal(s),footPrep:footPrep(s,supportSignal(s)),elementCard:this.elements?.cards.at(-1)??null,elementCards:this.elements?.recent(8)??[],events:this.events,trace:this.trace,mode:this.mode,move,low:this.low,elapsed:this.elapsed,finished:this.finished,result:this.result&&this.runEasy?{...this.result,easy:true}:this.result,technical:this.technical,spinLevel:this.spinLevel,footChange:this.footChangeFlash>0,combo:this.comboFlash>0?this.comboLabel:'',track:this.runTrack??this.track,scheme:this.scheme,beginner:this.beginner,cruise:this.cruise,
   edge:s.blade.map(b=>codeToString(b.code)),jump:s.landed.tick<0?null:{tick:s.landed.tick,kind:JUMP_CODE[s.landed.kind]??'Hop',rotations:s.landed.turned,clean:!s.landed.fall&&!s.landed.stepOut},
   recover:recoverHow(words),
   practiceNote:this.practiceWatch&&!this.player?this.practiceWatch.note:null,
   commentary:this.commentaryEnabled&&!this.player?(this.commentary?.current??null):null,
   commentaryEnabled:this.commentaryEnabled,
   soundscape:this.soundscape?.current??null,
   lineStats:this.lineRecorder?analyzeTrace(this.lineRecorder.samples,this.lineRecorder.markers,this.ice.coverage()):null,
   // unproven: a warning for a tutorial step no scripted pad has passed on this setup (main.gd, IceRunHUD.cpp show it
   // when not empty). It named Explorer's "Turn in the air" until 2026-12-08, when Explorer and Repertoire passed it
   // (tools/ice-lab/test/tutorial.test.ts ONE_STICK_SPIN); every step is proven now.
   tutorial:l?{unproven:'',course:this.course,index:l.index,total:l.steps.length,title:l.step?.title??'',
    stage:TRUST_STAGES[l.stage]?.name??'',targets:l.targets,target:l.target,
    offer:l.falls>=2&&this.hand.strength===0?'Falling a lot? The steadying hand keeps your lean to what your speed can carry: turn it on in the menu.':'',prose:l.step?.prose??'',how:l.step?l.step.how(words):'',keys:l.step?.keys?.(words)??'',hold:l.step?.hold??0,progress:l.progress,fraction:l.fraction,status:l.status,message:l.toast>0?l.message:'',falls:l.falls}:null,
   routine:r?{how:r.current?elementHow(r.current,words)+this.rustNote(r):'',title:r.event.title,sequence:r.event.routine,index:r.index,seconds:r.seconds,held:r.held,falls:r.falls,medal:r.medal,pcsScore:r.pcsScore,elapsed:r.elapsed,cues:r.cues?r.cues.map((c,k)=>({id:c.id,bar:c.bar,at:c.at,early:c.early,late:c.late,result:r.cueResults[k]})):null}:null,
   skates:lookOf(this.skates),draft:this.draftView(),wardrobe:{designs:this.wardrobe.designs,skins:this.wardrobe.skins()},
   lesson:{index:this.practice.next,title:LESSONS[this.practice.next]?.[0]??'Make it your own',hint:LESSONS[this.practice.next]?.[1]??'Link the moves into your own program.',done:this.practice.done},
   tier:this.tier,
   // game/easy.ts: this run was laid with Easy on (the HUDs tag it); `easyOn` is the switch, for the menus.
   easy:this.runEasy,easyOn:this.easy,
   carve:this.carve?this.carve.snapshot(this.state):null,
   boost:this.boost.view(),beat:this.beat(),kept:this.kept(),
   steady:{level:this.steadyLevel(),choice:this.steadyChoice,name:steadyName(this.steadyLevel()),held:this.hand.held},
   // For a meter: the lean now, the lean this speed's edge can hold, the hand's limit when it is on, and where she falls.
   balance:{lean:s.lean,edge:safeLean(s,this.params)/SAFE_SHARE*this.params.maxLean,limit:this.hand.strength>0?this.hand.limit(s,this.params)*this.params.maxLean:null,fallLean:this.params.fallLean},
   legsCue:legsCue(s.legs,r&&!r.done?r.current:null),
   armStyle:this.armStyle,drill:this.drill?{title:this.drill.title,hint:this.drill.hint,seconds:this.drill.seconds,score:this.drill.score,focus:this.drill.focus}:null,
   rookie:{index:this.rookie.index,cleared:this.rookie.cleared,title:this.rookie.title,hint:this.rookie.hint,target:this.rookie.target},
   circuit:this.circuit?this.circuit.snapshot():null,
   glacier:this.glacier?this.glacier.snapshot():null,
   // game/rink.ts: what she reaches in about a second if she changes nothing, for the client's warning.
   ahead:collisionAhead(s,this.stones),
   aurora:this.auroraView(),
   floating:this.floating?{index:this.floating.index,total:FLOATING_BEACONS.length,done:this.floating.done,elapsed:this.floating.elapsed,splits:this.floating.splits,best:this.floating.best,slope:this.floating.slope,title:this.floating.title,hint:this.floating.hint,target:this.floating.target,downhill:this.floating.downhill,angle:this.floating.angle}:null,
   run:{seconds:this.run.seconds,score:this.run.score,collected:this.run.collected,target:this.run.target},
   career:{recent:this.career.history.slice(-10),archive:archive(this.career.history).map(({outings,...season})=>({...season,outings:outings.length})),memories:CAREER_EVENTS.map((_,i)=>remember(this.career.history,i)),rivalries:RIVALS.filter(x=>x.season<=seasonOf(this.career.unlocked)).map(x=>{const l=ledger(this.career.history,x.name);return {...l,says:rivalSays(x.name,l)};}),lives:livesFor(seasonOf(this.career.unlocked)),rolls:Object.fromEntries(Object.keys(EVENT_PAST).map(id=>[id,rollOfHonour(id,this.career.history)])),skater:this.career.skater,style:this.career.style,styleMastery:this.career.styleMastery,advice:coachAdvice({xp:this.career.profile.xp,weeks:this.career.weeks,outOfWeeks:this.career.outOfWeeks,unlocked:this.career.unlocked,stats:this.career.profile.stats,costs:Object.fromEntries(Object.entries(this.career.profile.stats).map(([k,v])=>[k,xpToRaise(v)])),rust:this.career.rust,wear:this.career.wear,injured:this.career.injured}),wear:this.career.wear,injured:this.career.injured,weeks:this.career.weeks,rust:this.career.rust,plans:this.career.plans,timelines:this.career.timelines,dances:this.career.dances,eventTracks:this.eventTracks(),best:this.career.best,field:CAREER_EVENTS.map((_,i)=>standings(i,this.career.best[i])),season:seasonTable(this.career.best,seasonOf(this.career.unlocked)),seasonNumber:seasonOf(this.career.unlocked),overall:overall(this.career.profile),floors:EVENT_FLOORS,locks:CAREER_EVENTS.map((_,i)=>this.career.lockReason(i)),lessons:this.career.lessons,armFocus:this.career.armFocus,armBest:this.career.armBest,armBestEasy:this.career.armBestEasy,bestEasy:this.career.bestEasy,medals:this.career.medals,unlocked:this.career.unlocked,xp:this.career.profile.xp,stats:this.career.profile.stats,costs:Object.fromEntries(Object.entries(this.career.profile.stats).map(([k,v])=>[k,xpToRaise(v)]))}};
 }
}

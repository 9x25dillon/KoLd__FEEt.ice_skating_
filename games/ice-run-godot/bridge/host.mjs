import {createInterface} from 'node:readline';
import {mkdirSync,readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {gzipSync,gunzipSync} from 'node:zlib';
import {IceEngine} from './engine.mjs';
import {PairRun} from './pair-event.mjs';
const saveDir=resolve(process.argv[2]??'.');mkdirSync(saveDir,{recursive:true});
const savePath=join(saveDir,'career-v1.json'),wardrobePath=join(saveDir,'wardrobe-v1.json'),studioPath=join(saveDir,'studio-v1.json'),boardPath=join(saveDir,'arcade-v1.json'),routerPath=join(saveDir,'router-v1.json'),packPath=join(saveDir,'pack-v1.json');
let saved=null;try{saved=readFileSync(savePath,'utf8');}catch{}
let worn=null;try{worn=readFileSync(wardrobePath,'utf8');}catch{}
let made=null;try{made=readFileSync(studioPath,'utf8');}catch{}
let scores=null;try{scores=readFileSync(boardPath,'utf8');}catch{}
let routed=null;try{routed=readFileSync(routerPath,'utf8');}catch{}
let packed=null;try{packed=readFileSync(packPath,'utf8');}catch{}
const pairPath=join(saveDir,'pair-programmes-v1.json');
let pairPrograms=[];
try{const raw=JSON.parse(readFileSync(pairPath,'utf8'));if(Array.isArray(raw))for(const item of raw.slice(0,16)){try{pairPrograms.push(PairRun.program(item));}catch{}}}catch{}
const engine=new IceEngine(saved,worn,made,scores,routed,packed);
// Both clients film her from behind her travel: a stick to the right is the screen's right (app/schemes.ts screenTurns).
engine.screenSteer=true;
function keep(path,data){writeFileSync(path+'.tmp',data);renameSync(path+'.tmp',path);}
// bridge/own-ghost.mjs: one file for each race, setup and Easy choice. A run is a megabyte or more as text, so it is packed.
// A file that will not open is handed on as it is: the store refuses it and says so.
const ghostDir=join(saveDir,'best-ghosts'),ghostPath=key=>join(ghostDir,key.replace(/[^a-z0-9.-]+/gi,'_')+'.json.gz');
engine.ghostFiles={
 read(key){const path=ghostPath(key);if(!existsSync(path))return null;try{return gunzipSync(readFileSync(path),{maxOutputLength:64*1024*1024}).toString('utf8');}catch{return '';}},
 write(key,text){try{mkdirSync(ghostDir,{recursive:true});keep(ghostPath(key),gzipSync(text));}catch(error){process.stderr.write('Could not save the ghost: '+error.message+'\n');}},
};
function save(){
 const data=engine.career.serialize();if(data!==saved){keep(savePath,data);saved=data;}
 const wardrobe=engine.wardrobe.serialize();if(wardrobe!==worn){keep(wardrobePath,wardrobe);worn=wardrobe;}
 const studio=engine.studio.serialize();if(studio!==made){keep(studioPath,studio);made=studio;}
 const board=engine.board.serialize();if(board!==scores){keep(boardPath,board);scores=board;}
 const router=engine.routerSerialize();if(router!==(routed??'{}')){keep(routerPath,router);routed=router;}
}
// The fx pack's own record (the chosen character, the route's rung, the trick book): written when a run is laid
// or the book is opened, not with every frame.
function savePack(){const pack=engine.fx.serialize();if(pack!==packed){keep(packPath,pack);packed=pack;}}
const lines=createInterface({input:process.stdin,crlfDelay:Infinity});
lines.on('line',line=>{
 let req;
 try{
  if(line.length>64*1024)throw Error('Request too large');
  req=JSON.parse(line);let data;
  switch(req.op){
   case 'hello':data={catalog:engine.catalog(),frame:engine.snapshot()};break;
   case 'start':data=engine.start(req.options);savePack();break;
   // bridge/pack.mjs: the pack's screens. None of these is a frame.
   case 'packBook':data={shelf:req.shelf,book:engine.fx.book(req.shelf)};savePack();break;
   case 'pairBook':{const book=PairRun.catalogue();data={...book,programs:[...book.programs,...pairPrograms]};break;}
   case 'pairProgram':{const p=PairRun.program(req.program);if(p.track>=engine.catalog().tracks.length)throw Error('Unknown music selection');const at=pairPrograms.findIndex(x=>x.name===p.name);if(at<0&&pairPrograms.length>=16)throw Error('Sixteen programmes are already saved');const next=[...pairPrograms];if(at<0)next.push(p);else next[at]=p;keep(pairPath,JSON.stringify(next));pairPrograms=next;data={program:p,programs:pairPrograms};break;}
   case 'packExport':{const path=join(saveDir,'fx-pack-v1.json');const book={format:'edgework-fx/1',tricks:engine.fx.book('tricks'),cast:engine.fx.book('cast'),lines:engine.fx.book('lines'),pairs:PairRun.available?PairRun.catalogue():null};keep(path,JSON.stringify(book));data={path};break;}
   case 'packCharacter':engine.fx.choose(req.id??null);savePack();data={character:req.id??null};break;
   case 'packPractise':engine.fx.practise(req.id??null);data={practise:req.id??null};break;
   case 'controller':engine.configure({controllerProfile:req.profile});data={profile:engine.controllerProfile};break;
   case 'configure':engine.configure(req.options);data=engine.snapshot();break;
   case 'ghost':data=engine.setGhost(req.enabled);break;
   case 'commentary':engine.commentaryEnabled=Boolean(req.enabled);data=engine.snapshot();break;
   case 'auroraReference':data=engine.setAuroraReference(req.index);break;
   case 'tierDecision':data=engine.tierDecision(req.options??{});break;
   case 'frame':data=engine.advance(req.controls,req.ticks,req.low);break;
   case 'train':engine.train(req.stat);data=engine.snapshot();break;
   case 'armFocus':engine.setArmFocus(req.focus);data=engine.snapshot();break;
   case 'drill':engine.drillFamily(req.family);data=engine.snapshot();break;
   case 'rest':engine.rest(req.region);data=engine.snapshot();break;
   case 'plan':engine.setPlan(req.event,req.plan);data=engine.snapshot();break;
   case 'timeline':data=engine.timeline(req.options);break;
   case 'choreo':data=engine.previewChoreo(req.options);break;
   case 'seek':data=engine.seek(req.tick);break;
   case 'dress':data={skin:engine.dress(req.design)};break;
   case 'design':engine.saveDesign(req.slot,req.design);data=engine.snapshot();break;
   case 'skates':engine.setSkates(req.choice);data=engine.snapshot();break;
   case 'skipStep':data=engine.skipStep();break;
   case 'motionClip':data=engine.motionClip(req.id);break;
   case 'motionTrack':data=engine.motionTrack(req.options);break;
   case 'choreograph':data=engine.choreograph(req.options);break;
   case 'endWarmup':data=engine.endWarmup();break;
   case 'sheet':data=engine.sheetEdit(req.options);break;
   case 'studio':data=engine.studioEdit(req.options);break;
   case 'careerStyle':engine.careerStyle(req.options);data=engine.snapshot();break;
   case 'careerDance':engine.careerDance(req.event,req.style);data=engine.snapshot();break;
   case 'arcade':data=engine.arcadeStart(req.character);break;
   // A new career never overwrites the old one: it is kept beside the save, dated, before the swap.
   case 'newCareer':{const old=engine.career.serialize();if(existsSync(savePath)){const stamp=new Date().toISOString().replace(/[:.]/g,'-');keep(join(saveDir,`career-v1-before-${stamp}.json`),old);}data=engine.newCareer(req.slot);break;}
   case 'podiumPreview':data=engine.podiumPreview(req.event,req.score);break;
   case 'kissCryPreview':data=engine.kissCryPreview(req.place??1);break;
   case 'chooseTrick':data=engine.chooseTrick(req.set,req.index??null);break;
   case 'exportShow':{const path=join(saveDir,'ice-show-replay.json');writeFileSync(path,engine.exportIceShow());data={path};break;}
   case 'replayShow':{const path=join(saveDir,'ice-show-replay.json');if(!existsSync(path))throw Error('No saved Ice Show to watch back yet.');data=engine.replayIceShow(readFileSync(path,'utf8'));break;}
   case 'export':{const path=join(saveDir,'ice-run-replay.json');writeFileSync(path,engine.exportReplay());data={path};break;}
   case 'poster':{const out=engine.exportPoster(req.options??{});const path=join(saveDir,'the-line-poster.svg');keep(path,out.svg);data={path,theme:out.theme,coverage:out.coverage,sampleCount:out.sampleCount,markerCount:out.markerCount};break;}
   case 'replay':{const path=join(saveDir,'ice-run-replay.json');if(!existsSync(path))throw Error('Save a replay first');data=engine.replay(readFileSync(path,'utf8'));break;}
   case 'metrics':{const path=join(saveDir,'session-metrics.json');writeFileSync(path,JSON.stringify(engine.meter.summary(),null,2));data={path};break;}
   // scripts/playtest.gd: the player's answers with this run's measurements and replay, one new file each time.
   case 'playtestReport':{
    const dir=join(saveDir,'playtest-reports');mkdirSync(dir,{recursive:true});
    let replay=null;try{replay=JSON.parse(engine.exportReplay());}catch{}
    const savedAtUtc=new Date().toISOString(),path=join(dir,`edgework-feedback-${savedAtUtc.slice(0,19).replace(/[:T]/g,'-')}.json`);
    keep(path,JSON.stringify({format:'edgework-playtest/1',savedAtUtc,...req.report,lastMode:engine.mode??null,session:engine.meter?.summary()??null,replay}));
    data={path};break;
   }
   case 'quit':save();savePack();process.exit(0);break;
   default:throw Error('Unknown command');
  }
  let saveError=null;try{save();}catch(error){saveError='Could not save career: '+error.message;}
  process.stdout.write(JSON.stringify({id:req.id,ok:true,data,saveError})+'\n');
 }catch(error){process.stdout.write(JSON.stringify({id:req?.id??0,ok:false,error:error.message})+'\n');}
});
lines.on('close',()=>{try{savePack();}catch{}process.exit(0);});

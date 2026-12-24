import {createInterface} from 'node:readline';
import {mkdirSync,readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {IceEngine} from './engine.mjs';
const saveDir=resolve(process.argv[2]??'.');mkdirSync(saveDir,{recursive:true});
const savePath=join(saveDir,'career-v1.json'),wardrobePath=join(saveDir,'wardrobe-v1.json'),studioPath=join(saveDir,'studio-v1.json'),boardPath=join(saveDir,'arcade-v1.json'),routerPath=join(saveDir,'router-v1.json');
let saved=null;try{saved=readFileSync(savePath,'utf8');}catch{}
let worn=null;try{worn=readFileSync(wardrobePath,'utf8');}catch{}
let made=null;try{made=readFileSync(studioPath,'utf8');}catch{}
let scores=null;try{scores=readFileSync(boardPath,'utf8');}catch{}
let routed=null;try{routed=readFileSync(routerPath,'utf8');}catch{}
const engine=new IceEngine(saved,worn,made,scores,routed);
function keep(path,data){writeFileSync(path+'.tmp',data);renameSync(path+'.tmp',path);}
function save(){
 const data=engine.career.serialize();if(data!==saved){keep(savePath,data);saved=data;}
 const wardrobe=engine.wardrobe.serialize();if(wardrobe!==worn){keep(wardrobePath,wardrobe);worn=wardrobe;}
 const studio=engine.studio.serialize();if(studio!==made){keep(studioPath,studio);made=studio;}
 const board=engine.board.serialize();if(board!==scores){keep(boardPath,board);scores=board;}
 const router=engine.routerSerialize();if(router!==(routed??'{}')){keep(routerPath,router);routed=router;}
}
const lines=createInterface({input:process.stdin,crlfDelay:Infinity});
lines.on('line',line=>{
 let req;
 try{
  if(line.length>64*1024)throw Error('Request too large');
  req=JSON.parse(line);let data;
  switch(req.op){
   case 'hello':data={catalog:engine.catalog(),frame:engine.snapshot()};break;
   case 'start':data=engine.start(req.options);break;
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
   case 'quit':save();process.exit(0);break;
   default:throw Error('Unknown command');
  }
  let saveError=null;try{save();}catch(error){saveError='Could not save career: '+error.message;}
  process.stdout.write(JSON.stringify({id:req.id,ok:true,data,saveError})+'\n');
 }catch(error){process.stdout.write(JSON.stringify({id:req?.id??0,ok:false,error:error.message})+'\n');}
});
lines.on('close',()=>process.exit(0));

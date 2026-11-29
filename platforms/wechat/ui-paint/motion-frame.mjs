import {sampleTransitions,sampleKeyframeAnimation} from '../runtime/generated-motion.mjs';
import {buildBoxPaintList,replayBoxPaint} from './box-paint.mjs';
// No relayout or original DOM mutation: the caller owns a stable layout
// snapshot and replaces it on layout-affecting state changes. Motion tracks
// contain authored cascade endpoints, never measured oracle positions.
export function createMotionFrameRenderer({tree,snapshot,plan,env,tracks=new Map(),paintOptions={},replayOptions={}}){
 if(!tree||!snapshot||!plan?.effects||!env||!(tracks instanceof Map))throw Error('Invalid motion frame inputs');
 const records=new Map();
 function inspect(n,depth=0){
  if(depth>128||!n?.element||records.has(n.element)||records.size>=8192)throw Error('Invalid motion tree');
  records.set(n.element,n);
  for(const c of n.children??[])inspect(c,depth+1);
 }
 inspect(tree);
 const copyStyle=s=>Object.freeze({...s});
 const safeTracks=new Map();
 for(const [el,t] of tracks){
  if(!records.has(el)||!t||(!t.transition&&!t.animation))throw Error('Unknown motion track');
  const record={};
  for(const key of ['transition','animation']){
   if(!t[key])continue;
   const v=t[key],start=v.start??0;
   if(!Number.isFinite(start)||start<0||!v.after||key==='transition'&&!v.before)throw Error('Invalid motion track clock');
   record[key]={start,after:copyStyle(v.after),...(key==='transition'?{before:copyStyle(v.before)}:{})};
  }
  safeTracks.set(el,record);
 }
 function sample(el,at){
  const t=safeTracks.get(el);
  if(!t)return {};
  const out={};
  if(t.transition){
   const v=t.transition,s=at<v.start?v.before:sampleTransitions(v.before,v.after,at-v.start);
   for(const p of ['opacity','transform'])if(s[p]!==undefined)out[p]=s[p];
  }
  if(t.animation){
   const v=t.animation,s=at<v.start?v.after:sampleKeyframeAnimation(plan,v.after,env,at-v.start);
   for(const p of ['opacity','transform'])if(s[p]!==undefined){
    if(out[p]!==undefined&&out[p]!==s[p])throw Error('Unsupported concurrent motion property '+p);
    out[p]=s[p];
   }
  }
  return out;
 }
 function frame(at,{generatedCommandsOf}={}){
  if(!Number.isFinite(at)||at<0)throw Error('Invalid frame clock');
  function visit(n){
   return {...n,paintStyle:{...n.paintStyle,...sample(n.element,at)},children:(n.children??[]).map(visit)};
  }
  return buildBoxPaintList(visit(tree),snapshot,{...paintOptions,stacking:true,crossAncestor:true,...(generatedCommandsOf?{generatedCommandsOf}:{})});
 }
 function draw(ctx,at,options){
  const list=frame(at,options);
  const w=ctx.canvas?.width,h=ctx.canvas?.height;
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<=0||h<=0)throw Error('Invalid motion canvas');
  // This is an owned UI overlay surface, not the game canvas.
  ctx.save();try{ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,w,h);ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';replayBoxPaint(ctx,list,replayOptions);}finally{ctx.restore();}
  return list;
 }
 return {frame,draw};
}
// Inject the platform's scheduling functions; no hidden timers. Generation
// tokens invalidate already queued callbacks after stop/restart.
export function createMotionLoop({requestFrame,cancelFrame,draw,onError}){
 if([requestFrame,cancelFrame,draw].some(f=>typeof f!=='function'))throw Error('Invalid motion scheduler');
 let active=false,pending=null,generation=0,epoch=null,last=null;
 function stop(){active=false;generation++;if(pending!==null){cancelFrame(pending);pending=null;}}
 function start(){
  if(active)return false;
  active=true;epoch=null;last=null;const token=++generation;
  function tick(now){
   if(!active||token!==generation)return;
   pending=null;
   try{
    if(!Number.isFinite(now)||last!==null&&now<last)throw Error('Nonmonotonic animation clock');
    epoch??=now;last=now;draw(now-epoch);
    if(active&&token===generation)pending=requestFrame(tick);
   }catch(e){stop();if(onError)onError(e);else throw e;}
  }
  try{pending=requestFrame(tick);}catch(e){stop();throw e;}return true;
 }
 return {start,stop,get active(){return active;}};
}

// Runtime integration over the LIVE original DOM. No reference rectangles,
// precomputed game screenshots, or synthetic start during boot.
import {resolvePlanStyle} from '../runtime/css-plan-runtime.mjs';
import {resolveGeneratedContent} from '../runtime/generated-motion.mjs';
import {createLayoutSnapshot} from '../ui-layout/dom-layout.mjs';
import {textDescriptor,directTextRun} from '../ui-layout/text-metrics.mjs';
import {buildBoxPaintList,replayBoxPaint} from '../ui-paint/box-paint.mjs';
import {buildSvgPaintCommand,replaySvgPaint} from '../ui-paint/svg-paint.mjs';
import {generatedTextCommand} from '../ui-paint/generated-paint.mjs';
const layoutKeys=new Set('display width height min-width min-height max-width max-height column-gap row-gap flex-direction flex-wrap justify-content align-items align-self flex-grow flex-shrink flex-basis grid-template-columns grid-template-rows position top right bottom left padding-top padding-right padding-bottom padding-left margin-top margin-right margin-bottom margin-left border-top-width border-right-width border-bottom-width border-left-width box-sizing aspect-ratio grid-column-start grid-column-end grid-row-start grid-row-end order'.split(' '));
const textKeys=new Set('font-family font-size font-weight line-height letter-spacing text-align text-transform color white-space font-style font-kerning text-shadow text-decoration direction'.split(' '));
const paintKeys=new Set('background background-color border-radius overflow-x overflow-y opacity z-index transform transform-origin visibility appearance filter box-shadow border-top-color border-right-color border-bottom-color border-left-color border-top-style border-right-style border-bottom-style border-left-style'.split(' '));
const nonVisual=new Set(['transition','animation','pointer-events']);
const fixed=v=>['transform','filter','backdrop-filter','perspective','contain','will-change'].some(k=>v[k]&&!['none','normal','auto'].includes(v[k]));
function lang(el){for(let p=el;p;p=p.parentElement){const l=p.getAttribute?.('lang');if(l!=null)return l;}return '';}
export function measureCanvasRun(ctx,d){
 ctx.save();
 try{
  ctx.font=d.font;ctx.textBaseline='alphabetic';ctx.direction='ltr';
  if('lang' in ctx)ctx.lang=d.lang||'inherit';
  if('fontKerning' in ctx)ctx.fontKerning=d.kerning==='none'?'none':'normal';
  else if(d.kerning==='none')throw Error('Canvas kerning capability missing');
  if('letterSpacing' in ctx)ctx.letterSpacing=d.letterSpacing+'px';
  else if(d.letterSpacing!==0)throw Error('Canvas letterSpacing capability missing');
  const m=ctx.measureText(d.text);
  const ascent=m.fontBoundingBoxAscent,descent=m.fontBoundingBoxDescent;
  if(![m.width,ascent,descent].every(Number.isFinite)||m.width<0||ascent<0||descent<0||ascent+descent<=0)throw Error('Canvas font bounds unavailable');
  const height=d.lineHeight??ascent+descent,baseline=ascent+(height-ascent-descent)/2;
  return {...d,width:m.width,height,baseline};
 }finally{ctx.restore();}
}
export function buildLiveTitleFrame({document,plan,backend,env,measure}){
 const root=document.getElementById('title-screen');
 if(!root||!root.classList.contains('title-revealed')||root.classList.contains('hidden'))throw Error('Original revealed title unavailable');
 const cache=new Map(),runs=new Map(),generated=new Map(),nodes=[];
 function resolve(el){
  if(cache.has(el))return cache.get(el);
  const r=resolvePlanStyle(plan,el,env,el.parentElement?resolve(el.parentElement):{});
  if(r.unsupportedSelectors.length)throw Error('Unsupported title selector '+JSON.stringify(r.unsupportedSelectors));
  cache.set(el,r.values);return r.values;
 }
 let outside=false;for(let p=root.parentElement;p;p=p.parentElement)outside||=fixed(resolve(p));
 function visit(el,hidden=false,vectorChild=false){
  const values=resolve(el),style={},textStyle={},paintStyle={};
  hidden||=values.display==='none';
  const vector=el.namespaceURI==='http://www.w3.org/2000/svg';
  for(const [k,v] of Object.entries(values)){
   if(layoutKeys.has(k))style[k]=v;
   else if(textKeys.has(k))textStyle[k]=v;
   else if(paintKeys.has(k))paintStyle[k]=v;
   else if(hidden||vectorChild||k.startsWith('--')||nonVisual.has(k)||k==='backdrop-filter'&&v==='none')continue;
   else throw Error('Unmapped live title style '+k+' on '+(el.id||el.localName));
  }
  const n={element:el,style,textStyle,paintStyle,establishesFixedContainingBlock:fixed(values),fixedAncestorOutsideTree:outside,children:[]};
  nodes.push(n);
  if(!hidden&&!vectorChild){
   const text=directTextRun(el);
   if(text)runs.set(el,measure({...textDescriptor(text,textStyle,env),lang:lang(el)}));
   if(!vector){
    for(const pseudo of ['before','after']){
     const item=resolveGeneratedContent(plan,el,env,values,pseudo);
     if(item){const m=measure({...textDescriptor(item.text,item.style,env),lang:lang(el)});const a=generated.get(el)??[];a.push({item,m});generated.set(el,a);}
    }
   }
  }
  n.children=[...el.children].map(c=>visit(c,hidden,vectorChild||vector));return n;
 }
 const tree=visit(root);
 const snapshot=createLayoutSnapshot(backend,tree,env,{safeArea:{top:0,right:0,bottom:0,left:0},measureSingleLine:({element})=>runs.get(element)});
 const list=buildBoxPaintList(tree,snapshot,{stacking:true,crossAncestor:true,staticViewport:{x:0,y:0,width:env.width,height:env.height},textRunOf:el=>runs.get(el),svgCommandOf:buildSvgPaintCommand,generatedCommandsOf:(n,r,inner)=>(generated.get(n.element)??[]).map(x=>generatedTextCommand(x.item,inner,x.m))});
 // This integration verifies only Start. Other controls are rendered but
 // deliberately not advertised as working; their modal adapters are pending.
 const start=document.getElementById('btn-start'),r=start&&snapshot.rect(start);
 if(!start||start.disabled||!r||r.width<=0||r.height<=0)throw Error('Original start hit region unavailable');
 return {list,snapshot,regions:[{id:start.id,element:start,...r}],nodeCount:nodes.length,textCount:runs.size,generatedCount:[...generated.values()].reduce((n,a)=>n+a.length,0)};
}
const point=t=>({id:t.identifier,x:Number(t.clientX??t.x??t.pageX),y:Number(t.clientY??t.y??t.pageY)});
const hit=(r,p)=>r&&p.id!=null&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=r.x&&p.x<r.x+r.width&&p.y>=r.y&&p.y<r.y+r.height;
export function createStartTouchRouter({region,active,click}){
 let captured=null;
 function cancel(){captured=null;}
 function start(e){if(!active()||captured)return;for(const t of e.changedTouches??[]){const p=point(t),r=region();if(hit(r,p)){captured={id:p.id,region:r};return;}}}
 function move(e){if(!active())return cancel();for(const t of e.changedTouches??[]){const p=point(t);if(captured&&p.id===captured.id&&!hit(captured.region,p))cancel();}}
 function end(e){
  if(!active())return cancel();
  for(const t of e.changedTouches??[]){const p=point(t);if(!captured||p.id!==captured.id)continue;const saved=captured;cancel();const r=region();if(r?.element===saved.region.element&&hit(saved.region,p)&&hit(r,p))click(r.element);}
 }
 return {start,move,end,cancel};
}
export function createTitleOverlay({wx,window,document,screen,viewport,plan,backend}){
 if(typeof wx.createOffscreenCanvas!=='function')throw Error('Independent WX offscreen surface required');
 const createSurface=(width,height)=>{const c=wx.createOffscreenCanvas({type:'2d',width,height});if(!c||c===screen)throw Error('Invalid independent UI surface');return c;};
 const measureCtx=createSurface(1,1).getContext('2d');
 let surface=null,frame=null,key='',disposed=false,subscriptions=[];
 const stats={draws:0,layoutBuilds:0,clicks:0,nodeCount:0,textCount:0,generatedCount:0,regions:[],nativeFontParity:false};
 const active=()=>{const title=document.getElementById('title-screen');return !disposed&&document.body.dataset.gameState==='title'&&title?.classList.contains('title-revealed')&&!title.classList.contains('hidden');};
 const router=createStartTouchRouter({active,region:()=>frame?.regions[0],click:el=>{stats.clicks++;el.dispatchEvent(new window.Event('click',{bubbles:true,cancelable:true}));}});
 function detach(){router.cancel();while(subscriptions.length)subscriptions.pop()();}
 function attach(){
  if(subscriptions.length)return;
  for(const [name,fn] of [['TouchStart',router.start],['TouchMove',router.move],['TouchEnd',router.end],['TouchCancel',router.cancel],['Hide',router.cancel]]){
   if(typeof wx['on'+name]!=='function'||typeof wx['off'+name]!=='function')throw Error('Missing touch API '+name);
   wx['on'+name](fn);subscriptions.push(()=>wx['off'+name](fn));
  }
 }
 function draw(){
  if(!active()){detach();frame=null;key='';stats.regions=[];return;}
  const {width,height}=viewport.state,env={width,height,pointer:'coarse'};
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<320||height<180||width*height>1048576)throw Error('Unsupported UI viewport');
  const root=document.getElementById('title-screen');
  // Include live ancestor style/class and title subtree in invalidation;
  // no forced revealed/mobile classes or static node coordinates.
  const next=JSON.stringify([width,height,document.body.className,root.parentElement.getAttribute('style'),root.outerHTML]);
  if(next!==key){
   const built=buildLiveGameplayFrame({document,plan,backend,env,wx,measure:d=>measureCanvasRun(measureCtx,d)});
   frame=built;key=next;stats.layoutBuilds++;
   Object.assign(stats,built.stats,{viewport:{width,height}});
  }
  const hasCanvas=frame?.frames.some(item=>item.list.commands.some(c=>c.op==='canvas'));
  if(!surface||hasCanvas){
   const layer=createSurface(width,height),ctx=layer.getContext('2d');
   if(!ctx){layer.close?.();throw Error('Gameplay UI paint context unavailable');}
   try{
    ctx.clearRect(0,0,width,height);
    const canvasSourceOf=el=>{const source=canvasBridge?.getSurface?.(el)??null;if(source){stats.canvasDraws++;stats.canvasBridgeSurfaces=canvasBridge?.stats?.surfaces??0;}return source;};
    for(const item of frame.frames)replayBoxPaint(ctx,item.list,{createSurface,replaySvg:replaySvgPaint,canvasSourceOf});
   }catch(error){layer.close?.();throw error;}
   const previous=surface;surface=layer;previous?.close?.();
  }
  const ctx=screen.getContext('2d');ctx.save();
  try{ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';ctx.shadowBlur=0;ctx.drawImage(surface,0,0,screen.width,screen.height);}finally{ctx.restore();}
  stats.draws++;attach();
 }
 return {draw,stats,dispose(){if(disposed)return;disposed=true;detach();frame=null;surface=null;}};
}


// Live mobile gameplay overlays. Both trees are painted from the original
// DOM/CSS state; the touch router remains a separate input-only adapter.
const gameplayIgnored=new Set([
 ...nonVisual,'contain','will-change','backdrop-filter','-webkit-backdrop-filter','cursor','user-select','touch-action',
 '-webkit-user-select','-webkit-touch-callout','-webkit-tap-highlight-color',
 '-webkit-text-size-adjust','overscroll-behavior','outline','outline-color',
 'outline-style','outline-width'
]);
function gameplaySafeArea(wx,viewport){
 let info={};try{info=wx.getWindowInfo?.()??wx.getSystemInfoSync?.()??{};}catch{}
 const a=info.safeArea;if(!a)return {top:0,right:0,bottom:0,left:0};
 const width=Number(info.windowWidth??info.screenWidth??viewport.width);
 const height=Number(info.windowHeight??info.screenHeight??viewport.height);
 return {top:Math.max(0,Number(a.top)||0),right:Math.max(0,width-(Number(a.right)||width)),
  bottom:Math.max(0,height-(Number(a.bottom)||height)),left:Math.max(0,Number(a.left)||0)};
}
function buildLiveGameplayRoot({document,root,plan,backend,env,measure,safeArea}){
 const cache=new Map(),runs=new Map(),generated=new Map(),nodes=[],svgNodes=[];
 function resolve(el){
  if(cache.has(el))return cache.get(el);
  const parent=el.parentElement?resolve(el.parentElement):{};
  const result=resolvePlanStyle(plan,el,env,parent);
  if(result.unsupportedSelectors.length)throw Error('Unsupported gameplay selector '+JSON.stringify(result.unsupportedSelectors)+' on '+(el.id||el.localName));
  cache.set(el,result.values);return result.values;
 }
 let outside=false;
 for(let p=root.parentElement;p;p=p.parentElement)outside||=fixed(resolve(p));
 function visit(el,hiddenAncestor=false,vectorChild=false){
  const values=resolve(el),style={},textStyle={},paintStyle={};
  const hidden=hiddenAncestor||values.display==='none';
  const vector=el.namespaceURI==='http://www.w3.org/2000/svg';
  for(const [k,v] of Object.entries(values)){
   if(layoutKeys.has(k))style[k]=v;
   else if(textKeys.has(k))textStyle[k]=v;
   else if(paintKeys.has(k))paintStyle[k]=v;
   else if(hidden||vectorChild||vector||k.startsWith('--')||gameplayIgnored.has(k)||
     (k==='appearance'&&v==='auto'&&el.localName==='button'))continue;
   else throw Error('Unmapped live gameplay style '+k+' on '+(el.id||el.localName));
  }
  for(const side of ['top','right','bottom','left']){
   const borderStyle=paintStyle['border-'+side+'-style']??'none';
   if(borderStyle==='none'||borderStyle==='hidden')style['border-'+side+'-width']='0px';
  }
  if(el===root){style.width=env.width+'px';style.height=env.height+'px';}
  const text=hidden?null:directTextRun(el);
  // Text-only flex controls are measured and painted as text leaves. Blockify
  // their layout representation so Taffy does not need an HTML flex text item.
  if(text&&['inline-flex','inline-grid','flex','grid'].includes(style.display))style.display='block';
  const n={element:el,style,textStyle,paintStyle,establishesFixedContainingBlock:fixed(values),
   fixedAncestorOutsideTree:outside,children:[],...(el.localName==='canvas'?{canvasPlaceholder:true}:{})};
  nodes.push(n);
  if(vector)svgNodes.push(el);
  if(!hidden&&!vectorChild){
   if(text)runs.set(el,measure({...textDescriptor(text,textStyle,env),lang:lang(el)}));
   if(!vector){
    for(const pseudo of ['before','after']){
     const item=resolveGeneratedContent(plan,el,env,values,pseudo);
     if(item){const m=measure({...textDescriptor(item.text,item.style,env),lang:lang(el)});const a=generated.get(el)??[];a.push({item,m});generated.set(el,a);}
    }
   }
  }
  const children=el.localName==='canvas'?[]:[...el.children];
  n.children=children.map(c=>visit(c,hidden,vectorChild||vector)).filter(Boolean);
  return n;
 }
 const tree=visit(root);
 const snapshot=createLayoutSnapshot(backend,tree,env,{safeArea,measureSingleLine:({element})=>runs.get(element)});
 const list=buildBoxPaintList(tree,snapshot,{
  stacking:true,crossAncestor:true,staticViewport:{x:0,y:0,width:env.width,height:env.height},
  textRunOf:el=>runs.get(el),
  svgCommandOf:(el,rect)=>buildSvgPaintCommand(el,rect,{filter:cache.get(el)?.filter??'none',styleOf:child=>resolve(child)}),
  generatedCommandsOf:(n,r,inner)=>(generated.get(n.element)??[]).map(x=>generatedTextCommand(x.item,inner,x.m))
 });
 return {root,tree,snapshot,list,nodeCount:nodes.length,textCount:runs.size,
  generatedCount:[...generated.values()].reduce((n,a)=>n+a.length,0),svgCount:svgNodes.length,
  canvasPlaceholders:nodes.filter(n=>n.canvasPlaceholder).length,
  zIndex:Number(cache.get(root)?.['z-index']??0)};
}
export function buildLiveGameplayFrame({document,plan,backend,env,measure,wx}){
 const roots=['hud','touch-controls'].map(id=>document.getElementById(id));
 if(roots.some(root=>!root))throw Error('Original HUD and touch-controls roots required');
 const safeArea=gameplaySafeArea(wx,env);
 const frames=roots.map(root=>buildLiveGameplayRoot({document,root,plan,backend,env,measure,safeArea}));
 frames.sort((a,b)=>a.zIndex-b.zIndex);
 return {frames,stats:{
  rootIds:frames.map(f=>f.root.id),nodeCount:frames.reduce((n,f)=>n+f.nodeCount,0),
  textCount:frames.reduce((n,f)=>n+f.textCount,0),generatedCount:frames.reduce((n,f)=>n+f.generatedCount,0),
  svgCount:frames.reduce((n,f)=>n+f.svgCount,0),canvasPlaceholders:frames.reduce((n,f)=>n+f.canvasPlaceholders,0),
  canvasCommands:frames.reduce((n,f)=>n+f.list.commands.filter(c=>c.op==='canvas').length,0),
  paintCommands:frames.reduce((n,f)=>n+f.list.commands.length,0)
 }};
}
export function createGameplayOverlay({wx,window,document,screen,viewport,plan,backend,canvasBridge}){
 if(typeof wx.createOffscreenCanvas!=='function')throw Error('Independent WX offscreen surface required');
 const createSurface=(width,height)=>{const c=wx.createOffscreenCanvas({type:'2d',width,height});if(!c||c===screen)throw Error('Invalid independent gameplay UI surface');return c;};
 const measureSurface=createSurface(1,1),measureCtx=measureSurface.getContext('2d');
 if(!measureCtx)throw Error('Gameplay UI Canvas text metrics context unavailable');
 let surface=null,frame=null,key='',disposed=false;
 const stats={active:false,draws:0,layoutBuilds:0,nodeCount:0,textCount:0,generatedCount:0,
  svgCount:0,canvasPlaceholders:0,canvasCommands:0,canvasDraws:0,canvasBridgeSurfaces:0,paintCommands:0,rootIds:[],viewport:null};
 const active=()=>!disposed&&document.body.dataset.gameState==='playing';
 function draw(){
  if(!active()){stats.active=false;frame=null;surface?.close?.();surface=null;key='';return;}
  const {width,height}=viewport.state,env={width,height,pointer:'coarse'};
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<320||height<180||width*height>1048576)throw Error('Unsupported gameplay UI viewport');
  const roots=['hud','touch-controls'].map(id=>document.getElementById(id));
  const ancestors=roots.map(root=>{const out=[];for(let p=root?.parentElement;p;p=p.parentElement)out.push([p.id,p.className,p.getAttribute?.('style'),p.getAttribute?.('data-game-state')]);return out;});
  const next=JSON.stringify([width,height,document.body.className,document.body.getAttribute('style'),ancestors,roots.map(r=>r?.outerHTML)]);
  if(next!==key){
   const built=buildLiveGameplayFrame({document,plan,backend,env,wx,measure:d=>measureCanvasRun(measureCtx,d)});
   const layer=createSurface(width,height),ctx=layer.getContext('2d');
   if(!ctx){layer.close?.();throw Error('Gameplay UI paint context unavailable');}
   try{
    ctx.clearRect(0,0,width,height);
    for(const item of built.frames)replayBoxPaint(ctx,item.list,{createSurface,replaySvg:replaySvgPaint});
   }catch(error){layer.close?.();throw error;}
   const previous=surface;frame=built;surface=layer;key=next;stats.layoutBuilds++;previous?.close?.();
   Object.assign(stats,built.stats,{viewport:{width,height}});
  }
  const ctx=screen.getContext('2d');if(!ctx||!surface)throw Error('Gameplay UI screen surface unavailable');
  ctx.save();
  try{ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';ctx.shadowBlur=0;ctx.drawImage(surface,0,0,screen.width,screen.height);}
  finally{ctx.restore();}
  stats.active=true;stats.draws++;
 }
 return {draw,stats,dispose(){if(disposed)return;disposed=true;frame=null;surface?.close?.();surface=null;measureSurface.close?.();stats.active=false;}};
}

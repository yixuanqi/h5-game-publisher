import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {chromium} from 'playwright';
import {parseHTML} from 'linkedom/worker';
import {compileRuntimeCssPlan} from '../original-entry/css-plan-build.mjs';
import {resolvePlanStyle} from '../runtime/css-plan-runtime.mjs';
import {createLayoutSnapshot} from './dom-layout.mjs';
import {directTextRun,textDescriptor} from './text-metrics.mjs';
import {measureIsolatedTypography} from './isolated-font-provider.mjs';
import {PNG} from 'pngjs';
import {buildBoxPaintList} from '../ui-paint/box-paint.mjs';
import {buildSvgPaintCommand} from '../ui-paint/svg-paint.mjs';
import {resolveGeneratedContent} from '../runtime/generated-motion.mjs';
import {generatedTextCommand} from '../ui-paint/generated-paint.mjs';
import {collectElementPaths,compareRectangles,elementIdentity,assertStaticTitleGeometry} from './title-audit-utils.mjs';
const {loadTaffy}=createRequire(import.meta.url)('./taffy-runtime.cjs');
const [checkout,wasm,dir]=process.argv.slice(2);fs.mkdirSync(dir,{recursive:true});const out=path.join(dir,'report.json');
const pin='cdb508594cc610733f248ec5d4123a3b9d954981';
const git=(...args)=>{const r=spawnSync('git',args,{cwd:checkout,encoding:'utf8'});assert.equal(r.status,0,r.stderr);return r.stdout.trim();};
const report={stage:'V0.5.4d7a',scope:'complete original static title overlay over authored game-root background, scripts disabled',sourceSha:pin,host:'fail',staticGeometryParity:false,fullTitleVisualParity:false,wx:'not-run',releaseReady:false,results:[]};
let browser,server;
try{
 assert.equal(git('rev-parse','HEAD'),pin);
 assert.equal(git('status','--porcelain','--untracked-files=all'),'');
 const source=path.resolve(checkout,'docs/ashen-bell-vow');
 const html=fs.readFileSync(path.join(source,'index.html'),'utf8');
 const css=fs.readFileSync(path.join(source,'styles.css'),'utf8');
 const plan=compileRuntimeCssPlan(css),paintPlan=compileRuntimeCssPlan(css,{paint:true,effects:true});
 const boxCode=fs.readFileSync(new URL('../ui-paint/box-paint.mjs',import.meta.url),'utf8'),svgCode=fs.readFileSync(new URL('../ui-paint/svg-paint.mjs',import.meta.url),'utf8');
 const backend=await loadTaffy({mode:'host',bytes:fs.readFileSync(wasm)});
 report.deferredPseudoRules=plan.deferredPseudoRules.map(r=>r.selector);
 // Serve original source bytes. Disable scripts to select the authored static
 // title state; no gameplay execution or claim of runtime menu parity.
 const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.woff':'font/woff','.woff2':'font/woff2','.ttf':'font/ttf','.png':'image/png','.svg':'image/svg+xml'};
 server=http.createServer((req,res)=>{
  try{
   const u=new URL(req.url,'http://127.0.0.1');
   const file=path.resolve(source,'.'+decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname));
   if(!file.startsWith(source+path.sep)||!fs.statSync(file).isFile()){res.writeHead(404).end();return;}
   res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Content-Security-Policy':"script-src 'none'; object-src 'none'",'Cache-Control':'no-store'});
   fs.createReadStream(file).pipe(res);
  }catch{res.writeHead(404).end();}
 });
 await new Promise((ok,bad)=>{server.once('error',bad);server.listen(0,'127.0.0.1',ok);});
 const origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({headless:true,args:['--disable-lcd-text']});
 report.rasterPolicy='grayscale-host-only; existing default LCD gates remain unchanged';
 const layoutKeys=new Set('display width height min-width min-height max-width max-height column-gap row-gap flex-direction flex-wrap justify-content align-items align-self flex-grow flex-shrink flex-basis grid-template-columns grid-template-rows position top right bottom left padding-top padding-right padding-bottom padding-left margin-top margin-right margin-bottom margin-left border-top-width border-right-width border-bottom-width border-left-width box-sizing aspect-ratio grid-column-start grid-column-end grid-row-start grid-row-end order'.split(' '));
 const textKeys=new Set('font-family font-size font-weight line-height letter-spacing text-align text-transform color white-space'.split(' '));
 for(const env of [{width:844,height:390,pointer:'coarse'},{width:640,height:360,pointer:'coarse'}]){
  const ctx=await browser.newContext({viewport:{width:env.width,height:env.height},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  const page=await ctx.newPage();
  await page.goto(origin+'/',{waitUntil:'load',timeout:30000});
  // Static settled-state geometry: suppress time-dependent CSS motion in
  // the browser oracle only, before applying the same revealed class.
  // This is NOT an animation/transition parity test; source files stay intact.
  await page.addStyleTag({content:'*,*::before,*::after{animation:none!important;transition:none!important}'});
  // Diagnostic state only, identical class edits in both in-memory DOMs.
  await page.evaluate(()=>{document.body.classList.add('is-mobile');document.querySelector('#title-screen').classList.add('title-revealed');});
  await page.evaluate(()=>document.fonts.ready.then(()=>true));
  await page.addStyleTag({content:'#game-root > :not(#title-screen){visibility:hidden!important}'});
  const stem=env.width+'x'+env.height;
  const reference=await page.screenshot({path:path.join(dir,stem+'-expected.png')});
  const oracle=await page.evaluate(()=>{
   const root=document.querySelector('#title-screen'),rows=[];
   function visit(el,path){
    const r=el.getBoundingClientRect(),cs=getComputedStyle(el);
    rows.push({path,namespaceURI:el.namespaceURI,tag:el.localName,id:el.id||'',rect:{x:r.x,y:r.y,width:r.width,height:r.height},display:cs.display,visibility:cs.visibility});
    [...el.children].forEach((c,i)=>visit(c,path+'/'+i));
   }
   visit(root,'0');return rows;
  });
  const {document}=parseHTML(html);
  document.body.classList.add('is-mobile');
  const title=document.querySelector('#title-screen');title.classList.add('title-revealed');
  const entries=collectElementPaths(title),byElement=new Map(entries.map(x=>[x.element,x.path]));
  const sourceIdentities=entries.map(({path,element:el})=>({path,namespaceURI:el.namespaceURI,tag:el.localName,id:el.id||''}));
  const sourceKeys=sourceIdentities.map(elementIdentity),oracleKeys=oracle.map(elementIdentity);
  // Save coverage evidence even if the strict comparison fails.
  report.coverage??=[];
  report.coverage.push({viewport:env,sourceCount:sourceKeys.length,oracleCount:oracleKeys.length,
   mismatches:sourceIdentities.flatMap((row,i)=>JSON.stringify(sourceKeys[i])===JSON.stringify(oracleKeys[i])?[]:[{source:row,browser:oracle[i]??null}])});
  assert.deepEqual(sourceKeys,oracleKeys,'Source/browser element coverage mismatch');
  const issues=[],inventory=[];
  const cache=new WeakMap();
  function resolve(el){
   if(cache.has(el))return cache.get(el);
   const parent=el.parentElement;
   const r=resolvePlanStyle(plan,el,env,parent?resolve(parent).values:{});
   cache.set(el,r);return r;
  }
  // Authored transform/filter effects can change fixed containing blocks.
  // Non-none effects are conservatively rejected by the fixed adapter.
  const establishesFixedContainingBlock=v=>['transform','filter','backdrop-filter','perspective','contain','will-change'].some(k=>v[k]&&!['none','normal','auto'].includes(v[k]));
  function visit(el,hidden=false){
   const key=byElement.get(el);let r;
   try{r=resolve(el);}catch(e){issues.push({path:key,kind:'cascade',error:String(e)});r={values:{},unsupportedSelectors:[]};}
   const style={},textStyle={},unmapped={};
   for(const [k,v] of Object.entries(r.values)){
    if(layoutKeys.has(k))style[k]=v;
    else if(textKeys.has(k))textStyle[k]=v;
    else if(!k.startsWith('--'))unmapped[k]=v;
   }
   hidden=hidden||style.display==='none';
   const directNodes=[...el.childNodes].filter(n=>n.nodeType===3);
   const directText=directNodes.map(n=>n.textContent).join('').replace(/[\t\n\f\r ]+/g,' ').replace(/^ +| +$/g,'');
   if(!hidden){
    for(const e of r.unsupportedSelectors)issues.push({path:key,kind:'selector',...e});
    if(directText)issues.push({path:key,kind:'text-measurement-required',textNodeCount:directNodes.length,logicalRun:directTextRun(el)!==null,mixed:el.children.length>0,nonAscii:/[^\x00-\x7f]/.test(directText)});
    if(['svg','button','input','canvas'].includes(el.localName))issues.push({path:key,kind:'native-or-replaced-element',tag:el.localName});
    if(Object.keys(unmapped).length)issues.push({path:key,kind:'unmapped-style',properties:Object.keys(unmapped)});
   }
   inventory.push({path:key,namespaceURI:el.namespaceURI,tag:el.localName,id:el.id||'',hidden,style,textStyle,unmapped});
   let fixedAncestorOutsideTree=false;
   for(let p=title.parentElement;p;p=p.parentElement){
    try{if(establishesFixedContainingBlock(resolve(p).values))fixedAncestorOutsideTree=true;}
    catch{fixedAncestorOutsideTree=true;}
   }
   return {element:el,style,textStyle,establishesFixedContainingBlock:establishesFixedContainingBlock(r.values),fixedAncestorOutsideTree,children:[...el.children].map(c=>visit(c,hidden))};
  }
  const tree=visit(title);
  // Independently measure isolated typography from authored descriptors.
  // Never use original UI computed styles or oracle element bounds as input.
  function languageOf(el){for(let p=el;p;p=p.parentElement){const lang=p.getAttribute?.('lang');if(lang!==null&&lang!==undefined)return lang;}return '';}
  const descriptors=[],descriptorErrors=[];
  for(const row of inventory){
   if(row.hidden)continue;
   const el=entries.find(x=>x.path===row.path).element,text=directTextRun(el);
   if(!text)continue;
   try{descriptors.push({path:row.path,lang:languageOf(el),...textDescriptor(text,row.textStyle,env)});}
   catch(e){descriptorErrors.push({path:row.path,error:String(e)});}
  }
  const neutralMetrics=await measureIsolatedTypography(ctx,descriptors,{includeBaseline:true});
  const measured=neutralMetrics.map((m,i)=>({path:descriptors[i].path,...m}));
  const metricsByPath=new Map(measured.map(x=>[x.path,x]));
  const textEvidence={provider:'isolated-host-css-typography',descriptors,descriptorErrors,measured,used:[]};
  const expected=Object.fromEntries(oracle.map(x=>[x.path,x.rect]));
  let attempt,snap;
  try{
   // No projected fake leaves, no oracle dimensions used as layout input.
   snap=createLayoutSnapshot(backend,tree,env,{safeArea:{top:0,right:0,bottom:0,left:0},measureSingleLine:({element})=>{
     const key=byElement.get(element),m=metricsByPath.get(key);
     if(!m)throw Error('No authored glyph metrics at '+key);
     textEvidence.used.push(key);return m;
   }});
   const actual=Object.fromEntries(entries.map(x=>[x.path,snap.rect(x.element)]));
   attempt={status:'computed',actual,...compareRectangles(expected,actual,0.5)};
  }catch(e){attempt={status:'blocked',error:String(e),pass:false};}
  report.results.push({viewport:env,nodeCount:entries.length,oracle,inventory,issues,textEvidence,attempt});
  assert.equal(entries.length,61,'Expected all pinned original title nodes');
  assert.ok(oracle.some(x=>x.id==='btn-start'),'Missing original start button');
  const result=report.results.at(-1);
  const paintKeys=new Set('background background-color border-radius overflow-x overflow-y opacity z-index transform transform-origin visibility appearance filter box-shadow border-top-color border-right-color border-bottom-color border-left-color border-top-style border-right-style border-bottom-style border-left-style'.split(' '));
  const extraTextKeys=new Set([...textKeys,'font-style','font-kerning','text-shadow','text-decoration','direction']);
  const nonVisual=new Set(['transition','animation','pointer-events']);
  const pcache=new WeakMap(),nodes=new Map(),generated=[],blockers=[],inventoryPaint=[];
  function paintResolve(el){
   if(pcache.has(el))return pcache.get(el);
   const r=resolvePlanStyle(paintPlan,el,env,el.parentElement?paintResolve(el.parentElement).values:{});
   pcache.set(el,r);return r;
  }
  function populate(n,hidden=false,svgChild=false){
   const el=n.element,key=byElement.get(el);nodes.set(el,n);
   hidden=hidden||n.style.display==='none';
   const vector=el.namespaceURI==='http://www.w3.org/2000/svg';
   if(hidden||svgChild){for(const child of n.children)populate(child,hidden,svgChild);return;}
   try{
    const {values,unsupportedSelectors}=paintResolve(el);
    if(unsupportedSelectors.length)blockers.push({path:key,kind:'selector',details:unsupportedSelectors});
    n.paintStyle={};n.textStyle={};
    const unsupported={};
    for(const [k,v] of Object.entries(values)){
     if(paintKeys.has(k))n.paintStyle[k]=v;
     else if(extraTextKeys.has(k))n.textStyle[k]=v;
     else if(layoutKeys.has(k)||nonVisual.has(k)||k.startsWith('--'))continue;
     else if(k==='backdrop-filter'&&v==='none')continue;
     else unsupported[k]=v;
    }
    // Keep the previously validated geometry tree; compare any changes
    // introduced by the opt-in paint cascade rather than silently adopting them.
    const differences=Object.keys(n.style).filter(k=>values[k]!==n.style[k]);
    if(differences.length)blockers.push({path:key,kind:'paint-layout-cascade',properties:differences});
    if(Object.keys(unsupported).length)blockers.push({path:key,kind:'unmapped-paint',properties:unsupported});
    inventoryPaint.push({path:key,tag:el.localName,id:el.id||'',paintStyle:n.paintStyle,textStyle:n.textStyle});
    if(!vector)for(const pseudo of ['before','after']){
     const item=resolveGeneratedContent(paintPlan,el,env,values,pseudo);
     if(item)generated.push({path:key,el,item,descriptor:{...textDescriptor(item.text,item.style,env),lang:languageOf(el)}});
    }
   }catch(e){blockers.push({path:key,kind:'paint-cascade',error:String(e)});}
   for(const child of n.children)populate(child,hidden,vector);
  }
  populate(tree);
  result.paintInventory=inventoryPaint;
  result.generated=generated.map(({path,item,descriptor})=>({path,item,descriptor}));
  result.paintBlockers=blockers;
  // All typography is independently measured from the source cascade.
  // Layout metrics remain those of the previously accepted geometry path.
  const runs=new Map(),generatedRuns=new Map();
  try{
   const textRequests=[];
   for(const {path:key} of descriptors){
    const el=entries.find(x=>x.path===key).element,n=nodes.get(el);
    textRequests.push({el,descriptor:{...textDescriptor(directTextRun(el),n.textStyle,env),lang:languageOf(el)}});
   }
   const requests=[...textRequests,...generated];
   const ms=await measureIsolatedTypography(ctx,requests.map(x=>x.descriptor),{includeBaseline:true,includeInk:true});
   textRequests.forEach((x,i)=>runs.set(x.el,{...x.descriptor,...ms[i]}));
   generated.forEach((x,i)=>{const m={...x.descriptor,...ms[textRequests.length+i]},a=generatedRuns.get(x.el)??[];a.push({item:x.item,metrics:m});generatedRuns.set(x.el,a);});
   result.paintTextMetrics=ms;
   // Draw the authored game-root background only; gameCanvas and sibling UI
   // are excluded on both sides. This is an overlay acceptance, not gameplay.
   const backdrop=paintResolve(title.parentElement).values.background;
   if(!backdrop)throw Error('Missing authored game-root background');
   const bgEl={localName:'div',childNodes:[]};
   const bg=buildBoxPaintList({element:bgEl,paintStyle:{background:backdrop}},{rect:()=>({x:0,y:0,width:env.width,height:env.height})});
   if(!snap||!attempt.pass)throw Error('Static geometry prerequisite failed');
   const list=buildBoxPaintList(tree,snap,{stacking:true,crossAncestor:true,textRunOf:el=>runs.get(el),svgCommandOf:buildSvgPaintCommand,generatedCommandsOf:(n,r,inner)=>(generatedRuns.get(n.element)??[]).map(x=>generatedTextCommand(x.item,inner,x.metrics))});
   list.commands.unshift(...bg.commands);
   fs.writeFileSync(path.join(dir,stem+'-commands.json'),JSON.stringify(list,null,2));
   const canvas=await ctx.newPage();
   await canvas.setContent('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>html,body{margin:0;padding:0;background:#070a10}canvas{display:block}</style><canvas></canvas>');
   await canvas.evaluate(async({list,boxCode,svgCode,env})=>{
    const c=document.querySelector('canvas');c.width=env.width;c.height=env.height;
    const urls=[boxCode,svgCode].map(s=>URL.createObjectURL(new Blob([s],{type:'text/javascript'})));
    try{const [b,s]=await Promise.all(urls.map(u=>import(u)));b.replayBoxPaint(c.getContext('2d'),list,{replaySvg:s.replaySvgPaint,createSurface:(w,h)=>{const x=document.createElement('canvas');x.width=w;x.height=h;return x;}});}finally{urls.forEach(u=>URL.revokeObjectURL(u));}
   },{list,boxCode,svgCode,env});
   const actual=await canvas.screenshot({path:path.join(dir,stem+'-actual.png')});await canvas.close();
   const a=PNG.sync.read(actual),b=PNG.sync.read(reference);assert.equal(a.width,b.width);assert.equal(a.height,b.height);
   let bad=0,sum=0,max=0;const diff=new PNG({width:a.width,height:a.height});
   for(let i=0;i<a.data.length;i+=4){
    const d=Math.max(...[0,1,2,3].map(k=>Math.abs(a.data[i+k]-b.data[i+k])));if(d>8)bad++;sum+=d;max=Math.max(max,d);
    diff.data[i]=Math.min(255,d*4);diff.data[i+1]=diff.data[i+2]=0;diff.data[i+3]=255;
   }
   fs.writeFileSync(path.join(dir,stem+'-diff.png'),PNG.sync.write(diff));
   const area=env.width*env.height;
   result.paint={status:'computed',badPixels:bad,maxChannelDelta:max,badPixelRatio:bad/area,meanMaxChannelDelta:sum/area,pass:bad/area<=.01&&sum/area<=.6&&blockers.length===0};
  }catch(e){
   const key=byElement.get(e.paintElement);
   result.paint={status:'blocked',path:key??null,error:String(e),pass:false};
  }
  await ctx.close();
 }
 // Evidence collection and static geometry acceptance are distinct from full
 // visual/runtime parity. A geometry mismatch now fails CI, no exceptions.
 report.diagnostic='pass';
 assertStaticTitleGeometry(report.results);
 report.staticGeometryParity=true;
 report.fullTitleParity=report.staticGeometryParity&&report.results.every(r=>r.issues.length===0);
}catch(e){report.error=String(e.stack||e);throw e;}
finally{
 try{assert.equal(git('status','--porcelain','--untracked-files=all'),'');report.sourceIntegrity='pass';}
 catch(e){report.sourceIntegrity='fail';report.diagnostic='fail';report.sourceError=String(e);throw e;}
 finally{if(browser)await browser.close();if(server)await new Promise(ok=>server.close(ok));fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({stage:report.stage,diagnostic:report.diagnostic,fullTitleParity:report.fullTitleParity,staticGeometryParity:report.staticGeometryParity,fontProvider:report.fontProvider,nativeFontParity:report.nativeFontParity,sourceIntegrity:report.sourceIntegrity,results:report.results.map(r=>({viewport:r.viewport,nodeCount:r.nodeCount,issues:r.issues.length,attempt:r.attempt.status,error:r.attempt.error,measuredTextRuns:r.textEvidence.measured.length,usedTextRuns:r.textEvidence.used.length,geometryDifferences:r.attempt.differences?.length??null,textMetrics:r.textEvidence.measured,maxDeltaPx:r.attempt.maxDeltaPx??null,topDifferences:r.attempt.differences?.slice().sort((a,b)=>(b.delta??0)-(a.delta??0)).slice(0,12),splitTextRuns:r.issues.filter(i=>i.kind==='text-measurement-required'&&i.textNodeCount>1&&i.logicalRun).map(i=>({path:i.path,textNodeCount:i.textNodeCount})),issueKinds:Object.fromEntries([...new Set(r.issues.map(i=>i.kind))].map(k=>[k,r.issues.filter(i=>i.kind===k).length])),issueProperties:[...new Set(r.issues.flatMap(i=>i.properties??[]))]}))}));}
} assertStaticTitleGeometry(report.results);report.staticGeometryParity=true;
 report.fullTitleVisualParity=report.results.length===2&&report.results.every(r=>r.paint?.pass&&r.paintBlockers.length===0);
 assert.ok(report.fullTitleVisualParity,'Complete title visual gate not satisfied; see report for exact blockers');
 report.host='pass';
}catch(e){report.error=String(e.stack||e);throw e;}
finally{
 try{assert.equal(git('status','--porcelain','--untracked-files=all'),'');report.sourceIntegrity='pass';}
 catch(e){report.sourceIntegrity='fail';throw e;}
 finally{if(browser)await browser.close();if(server)await new Promise(ok=>server.close(ok));fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({stage:report.stage,host:report.host,staticGeometryParity:report.staticGeometryParity,fullTitleVisualParity:report.fullTitleVisualParity,sourceIntegrity:report.sourceIntegrity,results:report.results.map(r=>({viewport:r.viewport,nodeCount:r.nodeCount,geometry:r.attempt?.maxDeltaPx,generated:r.generated?.length,paint:r.paint,blockers:r.paintBlockers}))}));}
}

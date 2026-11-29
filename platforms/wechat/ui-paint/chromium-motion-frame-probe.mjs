import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import postcss from 'postcss';
import {chromium} from 'playwright';
import {parseHTML} from 'linkedom/worker';
import {PNG} from 'pngjs';
import {compileRuntimeCssPlan} from '../original-entry/css-plan-build.mjs';
import {resolvePlanStyle} from '../runtime/css-plan-runtime.mjs';
import {resolveGeneratedContent} from '../runtime/generated-motion.mjs';
import {createLayoutSnapshot} from '../ui-layout/dom-layout.mjs';
import {textDescriptor} from '../ui-layout/text-metrics.mjs';
import {measureIsolatedTypography} from '../ui-layout/isolated-font-provider.mjs';
import {generatedTextCommand} from './generated-paint.mjs';
import {createMotionFrameRenderer} from './motion-frame.mjs';
import {buildSvgPaintCommand} from './svg-paint.mjs';
const {loadTaffy}=createRequire(import.meta.url)('../ui-layout/taffy-runtime.cjs');
const [upstream,wasm,out]=process.argv.slice(2);fs.mkdirSync(out,{recursive:true});
const report={stage:'V0.5.4d6b',scope:'original crest vector and authored motion, settled generated diamond; isolated fixture without SVG glow, grayscale text oracle',host:'fail',wx:'not-run',releaseReady:false,visualParity:false,results:[]};
let browser;
try{
 const original=fs.readFileSync(path.join(upstream,'docs/ashen-bell-vow/index.html'),'utf8');
 const {document:source}=parseHTML(original),crest=source.querySelector('.title-crest-svg');assert.ok(crest);
 const cssSource=fs.readFileSync(path.join(upstream,'docs/ashen-bell-vow/styles.css'),'utf8');
 const rules=postcss.parse(cssSource),authored=[];
 const selectors=new Set(['.title-crest-wrap','#title-screen.title-revealed .title-crest-wrap','.title-crest-svg','.title-menu-btn::before','.title-menu-btn.gp-focus::before']);
 for(const n of rules.nodes){
  if(n.type==='rule'&&n.selectors.some(s=>selectors.has(s))){
   const copy=n.clone();copy.selectors=n.selectors.filter(s=>selectors.has(s));
   if(copy.selectors.includes('.title-crest-svg'))copy.walkDecls(d=>{if(d.prop!=='animation')d.remove();});
   authored.push(copy.toString());
  }
  if(n.type==='atrule'&&n.name==='keyframes'&&n.params==='titleCrestFloat')authored.push(n.toString());
 }
 assert.equal(authored.length,6);
 const css='*{box-sizing:border-box;margin:0;padding:0}body{background:#fff}#title-screen{position:relative;z-index:0;width:320px;height:200px;background:#10243a;--gold-bright:#fef08a}#title-screen .title-crest-wrap{position:absolute;left:32px;top:16px;width:180px;height:96px;margin:0}#title-screen .title-crest-svg{display:block;width:180px;height:96px}#title-screen .title-menu-btn{position:absolute;left:32px;top:130px;width:200px;height:40px;background:#243d52;font-family:serif;font-weight:400;line-height:16px;letter-spacing:0px;white-space:nowrap}'+authored.join('\n')+'#title-screen .title-menu-btn::before{transition:none}';
 const html='<div id="title-screen"><div class="title-crest-wrap">'+crest.outerHTML+'</div><div class="title-menu-btn"></div></div>';
 const plan=compileRuntimeCssPlan(css,{paint:true,effects:true}),backend=await loadTaffy({mode:'host',bytes:fs.readFileSync(wasm)});
 const boxCode=fs.readFileSync(new URL('./box-paint.mjs',import.meta.url),'utf8'),svgCode=fs.readFileSync(new URL('./svg-paint.mjs',import.meta.url),'utf8');
 browser=await chromium.launch({headless:true,args:['--disable-lcd-text']});
 for(const env of [{width:844,height:390,pointer:'coarse'},{width:640,height:360,pointer:'coarse'}]){
  const context=await browser.newContext({viewport:{width:env.width,height:env.height},deviceScaleFactor:1});
  const page=await context.newPage(),canvas=await context.newPage();
  await page.setContent('<!doctype html><html lang="en"><style>'+css+'</style>'+html);
  await canvas.setContent('<!doctype html><style>body{margin:0;background:#fff}canvas{display:block}</style><canvas></canvas>');
  await canvas.evaluate(async({boxCode,svgCode,env})=>{
   const c=document.querySelector('canvas');c.width=env.width;c.height=env.height;
   const urls=[boxCode,svgCode].map(s=>URL.createObjectURL(new Blob([s],{type:'text/javascript'})));
   try{const [b,s]=await Promise.all(urls.map(u=>import(u)));window.drawFrame=list=>{const ctx=c.getContext('2d');ctx.clearRect(0,0,c.width,c.height);b.replayBoxPaint(ctx,list,{replaySvg:s.replaySvgPaint,createSurface:(w,h)=>{const a=document.createElement('canvas');a.width=w;a.height=h;return a;}});};}finally{urls.forEach(u=>URL.revokeObjectURL(u));}
  },{boxCode,svgCode,env});
  const {document}=parseHTML('<html><body>'+html+'</body></html>');
  const root=document.querySelector('#title-screen'),wrap=root.querySelector('.title-crest-wrap'),svg=root.querySelector('svg'),btn=root.querySelector('.title-menu-btn');
  const styleMap=new Map();
  function capture(el,parent={}){
   const r=resolvePlanStyle(plan,el,env,parent);assert.deepEqual(r.unsupportedSelectors,[]);styleMap.set(el,r.values);
   for(const c of el.children??[])if(el.namespaceURI!=='http://www.w3.org/2000/svg')capture(c,r.values);
  }
  capture(root);const before={...styleMap.get(wrap)};
  root.classList.add('title-revealed');capture(root);const after={...styleMap.get(wrap)},animation={...styleMap.get(svg)};
  const states=[];
  for(const focused of [false,true]){
   btn.classList.toggle('gp-focus',focused);
   const item=resolveGeneratedContent(plan,btn,env,styleMap.get(btn));assert.equal(item.text,focused?'◆':'◇');
   states.push({item,descriptor:{...textDescriptor(item.text,item.style,env),lang:'en'}});
  }
  btn.classList.remove('gp-focus');
  const measured=await measureIsolatedTypography(context,states.map(s=>s.descriptor),{includeBaseline:true});
  const paintKeys=new Set('background background-color opacity z-index transform transform-origin'.split(' '));
  const layoutKeys=new Set('display box-sizing position left top width height'.split(' '));
  function visit(el){
   const style={},paintStyle={};
   for(const [k,v] of Object.entries(styleMap.get(el)??{})){if(paintKeys.has(k))paintStyle[k]=v;else if(layoutKeys.has(k))style[k]=v;}
   return {element:el,style,paintStyle,children:[...el.children].map(visit)};
  }
  const tree=visit(root),snapshot=createLayoutSnapshot(backend,tree,env);
  const renderer=createMotionFrameRenderer({tree,snapshot,plan,env,tracks:new Map([[wrap,{transition:{before,after}}],[svg,{animation:{after:animation}}]]),paintOptions:{svgCommandOf:buildSvgPaintCommand}});
  await page.evaluate(()=>{
   const w=document.querySelector('.title-crest-wrap'),c=document.querySelector('.title-crest-svg');
   getComputedStyle(w).opacity;document.querySelector('#title-screen').classList.add('title-revealed');getComputedStyle(w).opacity;
   window.reveal=w.getAnimations();window.float=c.getAnimations();
   for(const a of [...window.reveal,...window.float])a.pause();
  });
  assert.deepEqual(await page.evaluate(()=>[window.reveal.length,window.float.length]),[2,1]);
  for(const [index,t] of [0,50,250,475,900,1150,2300,4600].entries()){
   const focused=index%2===1,state=states[Number(focused)];
   await page.evaluate(({t,focused})=>{
    for(const a of [...window.reveal,...window.float])a.currentTime=t;
    document.querySelector('.title-menu-btn').classList.toggle('gp-focus',focused);
   },{t,focused});
   const list=renderer.frame(t,{generatedCommandsOf:(n,r,inner)=>n.element===btn?[generatedTextCommand(state.item,inner,{...state.descriptor,...measured[Number(focused)]})]:[]});
   const prefix=env.width+'x'+env.height+'-'+t;
   const expected=await page.screenshot({path:path.join(out,prefix+'-expected.png')});
   await canvas.evaluate(list=>window.drawFrame(list),list);
   const actual=await canvas.screenshot({path:path.join(out,prefix+'-actual.png')});
   const a=PNG.sync.read(actual),b=PNG.sync.read(expected);assert.equal(a.width,b.width);assert.equal(a.height,b.height);
   let bad=0,sum=0,max=0;
   for(let i=0;i<a.data.length;i+=4){const d=Math.max(...[0,1,2,3].map(k=>Math.abs(a.data[i+k]-b.data[i+k])));if(d>8)bad++;sum+=d;max=Math.max(max,d);}
   const area=320*200,result={viewport:env,elapsed:t,focused,badPixels:bad,maxChannelDelta:max,badPixelRatio:bad/area,meanMaxChannelDelta:sum/area};
   report.results.push(result);fs.writeFileSync(path.join(out,prefix+'-commands.json'),JSON.stringify(list,null,2));
  }
  await context.close();
 }
 assert.equal(report.results.length,16);
 assert.ok(report.results.every(r=>r.badPixelRatio<=.01&&r.meanMaxChannelDelta<=.6),'Motion pixel gate failed');
 report.host='pass';
}catch(e){report.error=String(e.stack||e);throw e;}
finally{if(browser)await browser.close();fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));}

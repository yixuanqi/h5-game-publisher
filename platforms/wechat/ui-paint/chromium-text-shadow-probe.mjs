import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {chromium} from 'playwright';
import {parseHTML} from 'linkedom/worker';
import {PNG} from 'pngjs';
import {compileRuntimeCssPlan} from '../original-entry/css-plan-build.mjs';
import {resolvePlanStyle} from '../runtime/css-plan-runtime.mjs';
import {createLayoutSnapshot} from '../ui-layout/dom-layout.mjs';
import {buildBoxPaintList} from './box-paint.mjs';
import {textDescriptor,directTextRun} from '../ui-layout/text-metrics.mjs';
import {measureIsolatedTypography} from '../ui-layout/isolated-font-provider.mjs';
const {loadTaffy}=createRequire(import.meta.url)('../ui-layout/taffy-runtime.cjs');
const [wasm,out,mode]=process.argv.slice(2);
const grayscale=mode==='--grayscale-diagnostic';
fs.mkdirSync(out,{recursive:true});
const report={stage:'V0.5.4d4b',rasterPolicy:grayscale?'disable-lcd-text-diagnostic':'default',scope:'CJK/Latin multi-layer text shadows, italic, kerning and intrinsic ink diagnostics, host only',host:'fail',wx:'not-run',releaseReady:false,visualParity:false,results:[]};
let browser;
try{
 const backend=await loadTaffy({mode:'host',bytes:fs.readFileSync(wasm)});
 browser=await chromium.launch({headless:true,args:grayscale?['--disable-lcd-text']:[]});
 const html='<div id="root"><div id="title">灰钟残誓</div><div id="subtitle">Ashen Bell Vow</div><button id="button">开始游戏 Start</button><div id="footer">Xbox &amp; PS 手柄</div></div>';
 const css='*{box-sizing:border-box;margin:0;padding:0}body{background:#fff}#root{position:relative;z-index:0;display:flex;flex-direction:column;width:320px;height:200px;padding:12px;row-gap:4px;background:#10243a;font-family:serif;font-size:16px;font-weight:400;color:#f5e9cc;white-space:nowrap;text-shadow:1px 1px #111}#title{display:block;width:296px;font-size:28px;font-weight:700;line-height:36px;text-align:center;letter-spacing:2px;text-shadow:0 2px 4px rgba(0, 0, 0, 0.75), 1px 1px #8e6437}#subtitle{display:block;width:296px;font-size:18px;line-height:26px;text-align:center;text-transform:uppercase;letter-spacing:1px;font-style:italic;font-kerning:none;text-shadow:0 1px #000}#button{appearance:none;display:block;width:200px;padding:4px 8px;border:2px solid #b78e45;border-radius:6px;background:#243d52;font-family:serif;font-size:18px;font-weight:400;line-height:26px;letter-spacing:1px;white-space:nowrap;text-align:center;color:#f5e9cc;opacity:0.75;text-shadow:0 1px #000;transform:translateX(12px)}#footer{display:block;width:296px;font-size:14px;line-height:22px;text-align:right;letter-spacing:0px;text-shadow:1px 2px 4px rgba(0, 0, 0, 0.7)}';
 const plan=compileRuntimeCssPlan(css,{paint:true});
 const paintKeys=new Set('background background-color border-radius overflow-x overflow-y opacity z-index transform transform-origin visibility appearance box-shadow border-top-color border-right-color border-bottom-color border-left-color border-top-style border-right-style border-bottom-style border-left-style'.split(' '));
 const textKeys=new Set('font-family font-size font-weight line-height letter-spacing text-align text-transform color white-space font-style font-kerning text-shadow text-decoration direction'.split(' '));
 const module=fs.readFileSync(new URL('./box-paint.mjs',import.meta.url),'utf8');
 for(const env of [{width:844,height:390,pointer:'coarse'},{width:640,height:360,pointer:'coarse'}]){
  const context=await browser.newContext({viewport:{width:env.width,height:env.height},deviceScaleFactor:1});
  const page=await context.newPage();
  await page.setContent('<!doctype html><html lang="en"><style>'+css+'</style>'+html);
  await page.evaluate(()=>document.fonts.ready.then(()=>true));
  const {document}=parseHTML('<html><body>'+html+'</body></html>');
  function visit(el,parentStyle={}){
   const r=resolvePlanStyle(plan,el,env,parentStyle);assert.deepEqual(r.unsupportedSelectors,[]);
   const style={},paintStyle={},textStyle={};
   for(const [k,v] of Object.entries(r.values))(paintKeys.has(k)?paintStyle:textKeys.has(k)?textStyle:style)[k]=v;
   return {element:el,style,paintStyle,textStyle,children:[...el.children].map(c=>visit(c,r.values))};
  }
  for(const phase of ['initial','changed']){
   if(phase==='changed'){
    document.querySelector('#title').textContent='灰钟残誓 II';
    document.querySelector('#subtitle').setAttribute('style','text-align:left;font-kerning:normal;text-shadow:0 2px #765432');
    document.querySelector('#button').setAttribute('style','opacity:1;transform:translateX(4px)');
    await page.locator('#title').evaluate(el=>el.textContent='灰钟残誓 II');
    await page.locator('#subtitle').evaluate(el=>{el.style.textAlign='left';el.style.fontKerning='normal';el.style.textShadow='0 2px #765432';});
    await page.locator('#button').evaluate(el=>{el.style.opacity='1';el.style.transform='translateX(4px)';});
   }
   const tree=visit(document.querySelector('#root'));
   const requests=[],elements=[];
   function collect(n){
    const text=directTextRun(n.element);
    if(text){elements.push(n.element);requests.push({...textDescriptor(text,n.textStyle,env),lang:'en'});}
    for(const c of n.children)collect(c);
   }
   collect(tree);assert.equal(requests.length,4);
   const metrics=await measureIsolatedTypography(context,requests,{includeBaseline:true,includeInk:true});
   const runs=new Map(elements.map((el,i)=>[el,{...requests[i],...metrics[i]}]));
   const snap=createLayoutSnapshot(backend,tree,env,{measureSingleLine:({element})=>runs.get(element)});
   const list=buildBoxPaintList(tree,snap,{stacking:true,crossAncestor:true,textRunOf:el=>runs.get(el)});
   const flatten=cs=>cs.flatMap(c=>c.op==='group'?flatten(c.commands):[c]);
   assert.equal(flatten(list.commands).filter(c=>c.op==='text').length,4);
   assert.equal(flatten(list.commands).filter(c=>c.op==='text'&&c.shadows?.length).length,4);
   assert.ok(metrics.every(m=>m.ink&&Number.isFinite(m.ink.canvasWidth)));
   const prefix=env.width+'x'+env.height+'-'+phase;
   const expected=await page.screenshot({path:path.join(out,prefix+'-expected.png')});
   const canvas=await browser.newPage({viewport:{width:env.width,height:env.height},deviceScaleFactor:1});
   await canvas.setContent('<!doctype html><html lang="en"><style>body{margin:0;background:#fff}canvas{display:block}</style><canvas></canvas>');
   await canvas.evaluate(async({list,module,width,height})=>{
    const c=document.querySelector('canvas');c.width=width;c.height=height;
    const url=URL.createObjectURL(new Blob([module],{type:'text/javascript'}));
    try{const m=await import(url);m.replayBoxPaint(c.getContext('2d'),list,{createSurface:(w,h)=>{const layer=document.createElement('canvas');layer.width=w;layer.height=h;return layer;}});}finally{URL.revokeObjectURL(url);}
   },{list,module,width:env.width,height:env.height});
   const actual=await canvas.screenshot({path:path.join(out,prefix+'-actual.png')});await canvas.close();
   const a=PNG.sync.read(actual),b=PNG.sync.read(expected);
   assert.equal(a.width,b.width);assert.equal(a.height,b.height);
   let bad=0,max=0,sum=0;
   for(let i=0;i<a.data.length;i+=4){
    const d=Math.max(...[0,1,2,3].map(k=>Math.abs(a.data[i+k]-b.data[i+k])));
    max=Math.max(max,d);sum+=d;if(d>8)bad++;
   }
   // Canvas and browser CSS rounded edge antialiasing may differ. Bound
   // the count and total error over the *painted root*, not the whole screen.
   const paintArea=320*200;
   const result={viewport:env,phase,commands:list.commands.length,badPixels:bad,maxChannelDelta:max,meanMaxChannelDelta:sum/paintArea,badPixelRatio:bad/paintArea};
   result.textMetrics=metrics;result.advanceDifferences=metrics.map(m=>m.ink.canvasWidth-m.width);result.textCommands=flatten(list.commands).filter(c=>c.op==='text');
   report.results.push(result);fs.writeFileSync(path.join(out,prefix+'-commands.json'),JSON.stringify(list,null,2));
   result.withinTolerance=bad/paintArea<=0.01&&sum/paintArea<=0.6;
   if(!grayscale)assert.ok(result.withinTolerance,JSON.stringify(result));
  }
  await context.close();
 }
 report.host=grayscale?'diagnostic':'pass';
}catch(e){report.error=String(e.stack||e);throw e;}
finally{if(browser)await browser.close();fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));}

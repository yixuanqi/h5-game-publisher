import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {chromium} from 'playwright';
import {parseHTML} from 'linkedom/worker';
import {PNG} from 'pngjs';
import {createLayoutSnapshot} from '../ui-layout/dom-layout.mjs';
import {buildBoxPaintList} from './box-paint.mjs';
import {compileRuntimeCssPlan} from '../original-entry/css-plan-build.mjs';
import {resolvePlanStyle} from '../runtime/css-plan-runtime.mjs';
import {buildSvgPaintCommand} from './svg-paint.mjs';
const {loadTaffy}=createRequire(import.meta.url)('../ui-layout/taffy-runtime.cjs');
const [upstream,wasm,out]=process.argv.slice(2);fs.mkdirSync(out,{recursive:true});
const report={stage:'V0.5.4d5b',scope:'pinned original crest SVG with authored CSS drop-shadow, standard Canvas shadow with software fallback, host',host:'fail',wx:'not-run',releaseReady:false,visualParity:false,results:[]};
let browser;
try{
 const original=fs.readFileSync(path.join(upstream,'docs/ashen-bell-vow/index.html'),'utf8');
 const {document:source}=parseHTML(original),crest=source.querySelector('.title-crest-svg');
 assert.ok(crest);const markup=crest.outerHTML;
 const cssSource=fs.readFileSync(path.join(upstream,'docs/ashen-bell-vow/styles.css'),'utf8');
 const plan=compileRuntimeCssPlan(cssSource,{paint:true});
 const backend=await loadTaffy({mode:'host',bytes:fs.readFileSync(wasm)});
 const boxCode=fs.readFileSync(new URL('./box-paint.mjs',import.meta.url),'utf8'),svgCode=fs.readFileSync(new URL('./svg-paint.mjs',import.meta.url),'utf8');
 browser=await chromium.launch({headless:true});
 for(const env of [{width:844,height:390},{width:640,height:360}]){
  const page=await browser.newPage({viewport:env,deviceScaleFactor:1});
  for(const [width,height] of [[96,50],[180,96]]){
   const resolved=resolvePlanStyle(plan,crest,{...env,pointer:'coarse'},{});
   const filter=resolved.values.filter;assert.ok(filter?.startsWith('drop-shadow('),'Original authored crest filter missing');
   const html='<div id="root">'+markup+'</div>',css='*{box-sizing:border-box;margin:0;padding:0}body{background:#fff}#root{width:320px;height:200px;background:#10243a;padding:48px}svg{display:block;filter:'+filter+';width:'+width+'px;height:'+height+'px}';
   const {document}=parseHTML(html),root=document.querySelector('#root'),svg=root.querySelector('svg');
   const visit=(el,style={})=>({element:el,style,children:[...el.children].map(c=>visit(c))});
   const tree=visit(root,{'box-sizing':'border-box',display:'block',width:'320px',height:'200px','padding-top':'48px','padding-right':'48px','padding-bottom':'48px','padding-left':'48px'});
   tree.paintStyle={background:'#10243a'};
   tree.children[0].style={display:'block',width:width+'px',height:height+'px'};
   tree.children[0].paintStyle={filter};
   const snap=createLayoutSnapshot(backend,tree,env),list=buildBoxPaintList(tree,snap,{svgCommandOf:buildSvgPaintCommand});
   const cmd=list.commands.find(c=>c.op==='svg');assert.ok(cmd);assert.equal(cmd.shapes.length,10);assert.ok(cmd.filter&&cmd.filter.sigma>0);
   const prefix=env.width+'x'+env.height+'-'+width+'x'+height;
   await page.setContent('<!doctype html><style>'+css+'</style>'+html);
   const expected=await page.screenshot({path:path.join(out,prefix+'-expected.png')});
   await page.setContent('<!doctype html><style>body{margin:0;background:#fff}canvas{display:block}</style><canvas></canvas>');
   await page.evaluate(async({list,boxCode,svgCode,env})=>{
    const c=document.querySelector('canvas');c.width=env.width;c.height=env.height;
    const urls=[boxCode,svgCode].map(s=>URL.createObjectURL(new Blob([s],{type:'text/javascript'})));
    try{const [b,s]=await Promise.all(urls.map(u=>import(u)));b.replayBoxPaint(c.getContext('2d'),list,{replaySvg:s.replaySvgPaint,createSurface:(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;}});}finally{urls.forEach(u=>URL.revokeObjectURL(u));}
   },{list,boxCode,svgCode,env});
   const actual=await page.screenshot({path:path.join(out,prefix+'-actual.png')});
   const a=PNG.sync.read(actual),b=PNG.sync.read(expected);assert.equal(a.width,b.width);assert.equal(a.height,b.height);
   let bad=0,sum=0,max=0;
   for(let i=0;i<a.data.length;i+=4){const d=Math.max(...[0,1,2,3].map(k=>Math.abs(a.data[i+k]-b.data[i+k])));if(d>8)bad++;sum+=d;max=Math.max(max,d);}
   const area=width*height,result={viewport:env,svgSize:[width,height],shapes:cmd.shapes.length,filter:cmd.filter,badPixels:bad,maxChannelDelta:max,badPixelRatio:bad/area,meanMaxChannelDelta:sum/area};
   report.results.push(result);fs.writeFileSync(path.join(out,prefix+'-commands.json'),JSON.stringify(list,null,2));
   assert.ok(bad/area<=0.01&&sum/area<=0.6,JSON.stringify(result));
  }
  await page.close();
 }
 report.host='pass';
}catch(e){report.error=String(e.stack||e);throw e;}
finally{if(browser)await browser.close();fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));}

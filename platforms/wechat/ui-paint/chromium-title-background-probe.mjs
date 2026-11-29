import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import postcss from 'postcss';
import {chromium} from 'playwright';
import {PNG} from 'pngjs';
import {buildBoxPaintList} from './box-paint.mjs';
const [upstream,out]=process.argv.slice(2);fs.mkdirSync(out,{recursive:true});
const report={stage:'V0.5.4d7a-background-repair',scope:'authored root and scrim background only, not complete title parity',host:'fail',results:[]};
let browser;
try{
 const css=fs.readFileSync(path.join(upstream,'docs/ashen-bell-vow/styles.css'),'utf8'),ast=postcss.parse(css);
 const bg=selector=>{const rule=ast.nodes.find(n=>n.type==='rule'&&n.selector===selector);const decl=rule?.nodes.find(n=>n.type==='decl'&&n.prop==='background');assert.ok(decl,'Missing authored background '+selector);return decl.value;};
 const root=bg('#game-root'),scrim=bg('.title-backdrop-scrim');
 const code=fs.readFileSync(new URL('./box-paint.mjs',import.meta.url),'utf8');
 browser=await chromium.launch({headless:true});
 for(const env of [{width:844,height:390},{width:640,height:360}]){
  const page=await browser.newPage({viewport:env,deviceScaleFactor:1}),rect={x:0,y:0,...env},stem=env.width+'x'+env.height;
  const style='*{box-sizing:border-box;margin:0;padding:0}body{background:#070a10}#game-root{width:100vw;height:100vh;background:'+root+'}#scrim{position:fixed;inset:0;background:'+scrim+'}';
  await page.setContent('<!doctype html><style>'+style+'</style><div id="game-root"><div id="scrim"></div></div>');
  const expected=await page.screenshot({path:path.join(out,stem+'-expected.png')});
  const node=background=>({element:{localName:'div',childNodes:[]},paintStyle:{background}});
  const snap={rect:()=>rect},list=buildBoxPaintList(node(root),snap);
  list.commands.push(...buildBoxPaintList(node(scrim),snap).commands);
  await page.setContent('<!doctype html><style>body{margin:0;background:#070a10}canvas{display:block}</style><canvas></canvas>');
  await page.evaluate(async({list,code,env})=>{
   const c=document.querySelector('canvas');c.width=env.width;c.height=env.height;
   const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
   try{const m=await import(url);m.replayBoxPaint(c.getContext('2d'),list,{createSurface:(w,h)=>{const a=document.createElement('canvas');a.width=w;a.height=h;return a;}});}finally{URL.revokeObjectURL(url);}
  },{list,code,env});
  const actual=await page.screenshot({path:path.join(out,stem+'-actual.png')});
  const a=PNG.sync.read(actual),b=PNG.sync.read(expected);let bad=0,sum=0,max=0;
  for(let i=0;i<a.data.length;i+=4){const d=Math.max(...[0,1,2,3].map(k=>Math.abs(a.data[i+k]-b.data[i+k])));if(d>8)bad++;sum+=d;max=Math.max(max,d);}
  const area=env.width*env.height,result={viewport:env,badPixels:bad,badPixelRatio:bad/area,meanMaxChannelDelta:sum/area,maxChannelDelta:max};
  report.results.push(result);fs.writeFileSync(path.join(out,stem+'-commands.json'),JSON.stringify(list,null,2));await page.close();
 }
 assert.equal(report.results.length,2);
 assert.ok(report.results.every(r=>r.badPixelRatio<=.01&&r.meanMaxChannelDelta<=.6),'Title background gate failed');
 report.host='pass';
}catch(e){report.error=String(e.stack||e);throw e;}
finally{if(browser)await browser.close();fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));}

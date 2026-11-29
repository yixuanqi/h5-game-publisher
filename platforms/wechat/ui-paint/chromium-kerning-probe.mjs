import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {PNG} from 'pngjs';
const [out]=process.argv.slice(2);fs.mkdirSync(out,{recursive:true});
const code=fs.readFileSync(new URL('./box-paint.mjs',import.meta.url),'utf8');
const report={stage:'V0.5.4d7a-kerning-repair',scope:'independent authored typography, grayscale Host raster; not LCD or native WX acceptance',host:'fail',results:[]};
const family='"Noto Serif SC", "Songti SC", "STSong", Georgia, serif';
const samples=[{text:'ASHEN BELL VOW · V46.1',size:10,space:2},{text:'ASHEN BELL VOW · 暗黑手绘魂系类银河恶魔城',size:10.5,space:1.6},{text:'AV 灰钟',size:18,space:1},{text:'灰钟残誓',size:34.56,space:8,weight:700},{text:'开始游戏 Start',size:18,space:1,family:'serif'}];
let browser;
try{
 browser=await chromium.launch({headless:true,args:['--disable-lcd-text']});
 const page=await browser.newPage({viewport:{width:500,height:160},deviceScaleFactor:1});
 for(const [index,s] of samples.entries())for(const x of [50,50.703125])for(const kerning of ['auto','none']){
  const font=(s.weight??400)+' '+s.size+'px '+(s.family??family);
  await page.setContent('<!doctype html><html lang="zh-CN"><style>*{margin:0;padding:0}body{background:#101722}#sample{position:absolute;top:40.3125px;white-space:nowrap;color:#eee;line-height:1.4}#marker{display:inline-block;width:0;height:0;vertical-align:baseline}</style><div id="sample"><span id="marker"></span></div>');
  const geometry=await page.evaluate(({s,x,font,kerning})=>{
   const el=document.querySelector('#sample');el.style.left=x+'px';el.style.font=font;el.style.lineHeight='1.4';el.style.letterSpacing=s.space+'px';el.style.fontKerning=kerning;el.prepend(document.createTextNode(s.text));
   return {x:el.getBoundingClientRect().x,y:document.querySelector('#marker').getBoundingClientRect().y};
  },{s,x,font,kerning});
  await page.evaluate(()=>document.fonts.ready.then(()=>true));
  const stem=index+'-'+x+'-'+kerning;
  const expected=await page.screenshot({path:path.join(out,stem+'-expected.png')});
  await page.setContent('<!doctype html><html lang="zh-CN"><style>body{margin:0;background:#101722}canvas{display:block}</style><canvas width="500" height="160"></canvas>');
  // The marker is a neutral typography probe, not an original game node.
  // Measure only CSS sample baseline and origin to isolate raster behavior.
  const cmd={op:'text',text:s.text,font,lang:'zh-CN',letterSpacing:s.space,kerning,...geometry,color:'#eee'};
  await page.evaluate(async({cmd,code})=>{
   const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
   try{const m=await import(url);m.replayBoxPaint(document.querySelector('canvas').getContext('2d'),{schema:1,commands:[cmd]});}finally{URL.revokeObjectURL(url);}
  },{cmd,code});
  const actual=await page.screenshot({path:path.join(out,stem+'-actual.png')});
  const a=PNG.sync.read(actual),b=PNG.sync.read(expected);let bad=0,sum=0,max=0;
  for(let i=0;i<a.data.length;i+=4){const d=Math.max(...[0,1,2,3].map(k=>Math.abs(a.data[i+k]-b.data[i+k])));if(d>8)bad++;sum+=d;max=Math.max(max,d);}
  const area=500*160,result={index,text:s.text,x,kerning,badPixels:bad,badPixelRatio:bad/area,meanMaxChannelDelta:sum/area,maxChannelDelta:max};
  report.results.push(result);
 }
 assert.equal(report.results.length,20);
 assert.ok(report.results.every(r=>r.badPixels===0&&r.meanMaxChannelDelta<=.6),'Kerning raster mismatch');
 report.host='pass';
}catch(e){report.error=String(e.stack||e);throw e;}
finally{if(browser)await browser.close();fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));}

import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {parseHTML} from 'linkedom/worker';
import {compileRuntimeCssPlan} from '../original-entry/css-plan-build.mjs';
import {resolvePlanStyle} from '../runtime/css-plan-runtime.mjs';
import {resolveGeneratedContent,sampleTransitions,sampleKeyframeAnimation} from '../runtime/generated-motion.mjs';
import {transformMatrix} from './box-paint.mjs';
const [upstream,out]=process.argv.slice(2),report={stage:'V0.5.4d6a',host:'fail',wx:'not-run',releaseReady:false,results:[]};
let browser;
try{
 const css=fs.readFileSync(path.join(upstream,'docs/ashen-bell-vow/styles.css'),'utf8');
 // Extract exact authored rules for the crest reveal/float and menu diamond,
 // no generated substitute animation. Full CSS plan compiled independently.
 const plan=compileRuntimeCssPlan(css,{paint:true,effects:true});
 const html='<div id="title-screen" class="title-stage"><div class="title-crest-wrap"><div class="title-crest-svg"></div></div><div class="title-menu-btn">Start</div></div>';
 browser=await chromium.launch({headless:true});
 for(const width of [844,640]){
  const env={width,height:390,pointer:'coarse'},page=await browser.newPage({viewport:{width,height:390}});
  await page.setContent('<!doctype html><style>'+css+'</style>'+html);
  const {document}=parseHTML(html),root=document.querySelector('#title-screen'),wrap=document.querySelector('.title-crest-wrap'),crest=document.querySelector('.title-crest-svg'),btn=document.querySelector('.title-menu-btn');
  const resolved=el=>{const chain=[];for(let n=el;n;n=n.parentElement)chain.unshift(n);let v={};for(const n of chain){const r=resolvePlanStyle(plan,n,env,v);v=r.values;}return v;};
  const before=resolved(wrap),cstyle=resolved(crest),a=resolveGeneratedContent(plan,btn,env,resolved(btn));
  assert.equal(a.text,'◇');btn.classList.add('gp-focus');const b=resolveGeneratedContent(plan,btn,env,resolved(btn));assert.equal(b.text,'◆');
  const pseudo=await page.evaluate(()=>{const el=document.querySelector('.title-menu-btn'),a=getComputedStyle(el,'::before').content;el.classList.add('gp-focus');return [a,getComputedStyle(el,'::before').content];});
  assert.deepEqual(pseudo.map(s=>s.slice(1,-1)),[a.text,b.text]);
  root.classList.add('title-revealed');const after=resolved(wrap);
  // Browser uses its own authored transition easing via Web Animations API.
  await page.evaluate(()=>{const w=document.querySelector('.title-crest-wrap');getComputedStyle(w).opacity;document.querySelector('#title-screen').classList.add('title-revealed');getComputedStyle(w).opacity;});
  const transitions=await page.evaluate(()=>document.querySelector('.title-crest-wrap').getAnimations().filter(a=>a instanceof CSSTransition).length);
  assert.equal(transitions,2);
  for(const elapsed of [0,50,250,475,900]){
   const expected=await page.evaluate(t=>{const w=document.querySelector('.title-crest-wrap');for(const a of w.getAnimations()){a.pause();a.currentTime=t;}const s=getComputedStyle(w);return {opacity:Number(s.opacity),matrix:Array.from(new DOMMatrix(s.transform).toFloat64Array())};},elapsed);
   const actual=sampleTransitions(before,after,elapsed),m=transformMatrix(actual.transform,{x:0,y:0,width:0,height:0},'0px 0px');
   const matrix=[expected.matrix[0],expected.matrix[1],expected.matrix[4],expected.matrix[5],expected.matrix[12],expected.matrix[13]];
   const max=Math.max(Math.abs(Number(actual.opacity)-expected.opacity),...matrix.map((v,i)=>Math.abs(v-m[i])));
   report.results.push({width,kind:'reveal',elapsed,max});assert.ok(max<=.001,JSON.stringify(report.results.at(-1)));
  }
  for(const elapsed of [0,575,1150,2300,3450,4600]){
   const expected=await page.evaluate(t=>{const c=document.querySelector('.title-crest-svg'),a=c.getAnimations().find(x=>x.animationName==='titleCrestFloat');if(!a)throw Error('No crest animation');a.pause();a.currentTime=t;return new DOMMatrix(getComputedStyle(c).transform).f;},elapsed);
   const actual=sampleKeyframeAnimation(plan,cstyle,env,elapsed),m=transformMatrix(actual.transform,{x:0,y:0,width:0,height:0},'0px 0px'),max=Math.abs(expected-m[5]);
   report.results.push({width,kind:'float',elapsed,max});assert.ok(max<=.001);
  }
  await page.close();
 }
 report.host='pass';
}catch(e){report.error=String(e.stack||e);throw e;}
finally{if(browser)await browser.close();fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));}

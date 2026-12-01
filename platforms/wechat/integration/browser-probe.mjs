import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const [projectArg,out]=process.argv.slice(2),project=path.resolve(projectArg);
fs.mkdirSync(out,{recursive:true});
const modules=Object.fromEntries(fs.readdirSync(project).filter(n=>n.endsWith('.js')).map(n=>[n,fs.readFileSync(path.join(project,n),'utf8')]));
const data={};
function walk(dir){for(const item of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,item.name);if(item.isDirectory())walk(p);else if(p.endsWith('.json'))data[path.relative(project,p).split(path.sep).join('/')]=fs.readFileSync(p,'utf8');}}
walk(path.join(project,'data'));
const wasm=Array.from(fs.readFileSync(path.join(project,'taffy-layout.wasm')));
const report={stage:'V0.5.5-runtime',host:'fail',runtime:'Chromium Canvas with simulated wx APIs and real WASM/game bundle',officialDevTools:'not-run',physicalDevice:'not-run',releaseReady:false,results:[]};
let browser,page;
try{
 browser=await chromium.launch({headless:true});
 for(const viewport of [{width:844,height:390},{width:640,height:360}]){
  page=await browser.newPage({viewport,deviceScaleFactor:1});
  const errors=[];page.on('pageerror',e=>errors.push({name:e?.name??'Error',message:e?.message??String(e),stack:e?.stack??null}));
  page.on('console',m=>{if(m.type()==='error')errors.push({kind:'console',text:m.text(),location:m.location()});});
  await page.setContent('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0;background:black}canvas{display:block;width:100vw;height:100vh}</style>');
  await page.evaluate(({modules,data,wasm,viewport})=>{
   const listeners=new Map(),storage=new Map();let screen,storageWrites=0;
   const surface=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
   const info=()=>({windowWidth:viewport.width,windowHeight:viewport.height,pixelRatio:1,screenWidth:viewport.width,screenHeight:viewport.height,platform:'android',system:'Android 14',language:'zh_CN',version:'8.0'});
   globalThis.wx={createCanvas(){const c=surface(300,150);if(!screen){screen=c;document.body.append(c);}return c;},createOffscreenCanvas({width,height}){return surface(width,height);},getWindowInfo:info,getSystemInfoSync:info,getDeviceInfo:info,getAppBaseInfo:info,getPerformance:()=>({now:()=>performance.now()}),getStorageSync:k=>storage.get(k)??'',setStorageSync:(k,v)=>{storageWrites++;storage.set(k,v);},removeStorageSync:k=>storage.delete(k),getFileSystemManager:()=>({readFileSync(name,encoding){if(encoding!=='utf8'||!(name in data))throw Error('Unknown packaged file '+name);return data[name];}})};
   for(const n of ['TouchStart','TouchMove','TouchEnd','TouchCancel','Hide','WindowResize']){
    wx['on'+n]=fn=>{if(!listeners.has(n))listeners.set(n,new Set());listeners.get(n).add(fn);};
    wx['off'+n]=fn=>listeners.get(n)?.delete(fn);
   }
   globalThis.WXWebAssembly={instantiate(file,imports){if(file!=='taffy-layout.wasm')throw Error('Unknown packaged WASM');return WebAssembly.instantiate(Uint8Array.from(wasm),imports);}};
   const cache=new Map();
   const require=name=>{
    const k=name.replace(/^\.\//,'');if(cache.has(k))return cache.get(k).exports;
    if(!(k in modules))throw Error('Unresolved packaged module '+name);
    const module={exports:{}};cache.set(k,module);
    new Function('require','module','exports',modules[k])(require,module,module.exports);return module.exports;
   };
   globalThis.integrationApp=require('game.js');
   globalThis.emitWx=(name,touches)=>{for(const fn of [...(listeners.get(name)??[])])fn({changedTouches:touches});};
   globalThis.countWx=()=>[...listeners.values()].reduce((n,s)=>n+s.size,0);
   globalThis.getStorageEvidence=()=>({writes:storageWrites,keys:[...storage.keys()]});
  },{modules,data,wasm,viewport});
  await page.waitForFunction(()=>{const s=integrationApp.state;return s.phase==='ERROR'||s.phase==='BOOT_TIMEOUT'||(s.phase==='TITLE_TOUCH_READY'&&s.titleOverlay.draws>=2);},null,{timeout:45000});
  const title=await page.evaluate(()=>JSON.parse(JSON.stringify(integrationApp.state)));
  const result={viewport,title,errors};report.results.push(result);
  await page.screenshot({path:path.join(out,viewport.width+'-title.png')});
  assert.equal(title.phase,'TITLE_TOUCH_READY',title.error||title.phase);
  assert.equal(title.syntheticDomStart,false);assert.ok(title.titleOverlay.nodeCount>=61);assert.ok(title.titleOverlay.textCount>=10);
  const region=title.titleOverlay.regions.find(r=>r.id==='btn-start');assert.ok(region);
  const tap={identifier:7,clientX:region.x+region.width/2,clientY:region.y+region.height/2};
  await page.evaluate(t=>{emitWx('TouchStart',[t]);emitWx('TouchEnd',[t]);},tap);
  await page.waitForFunction(()=>['CANVAS_PLAYING_OBSERVED','ERROR','BOOT_TIMEOUT'].includes(integrationApp.state.phase),null,{timeout:45000});
  await page.waitForTimeout(60);
  result.playing=await page.evaluate(()=>JSON.parse(JSON.stringify(integrationApp.state)));
  result.storage=await page.evaluate(()=>getStorageEvidence());
  await page.screenshot({path:path.join(out,viewport.width+'-playing.png')});
  assert.equal(result.playing.phase,'CANVAS_PLAYING_OBSERVED',result.playing.error||result.playing.phase);
  assert.equal(result.playing.syntheticDomStart,false);assert.equal(result.playing.titleOverlay.clicks,1);
  assert.ok(result.playing.canvas.playingReady);assert.ok(result.playing.canvas.playingCallbacks>=30);
  assert.equal(result.playing.domPaint,'live-original-hud-and-touch-controls');
  assert.ok(result.playing.gameplayOverlay.draws>=2,'original gameplay DOM overlay must draw over the game canvas');
  assert.ok(result.playing.gameplayOverlay.layoutBuilds>=1,'gameplay layout must be built from the original CSS');
  assert.deepEqual(result.playing.gameplayOverlay.rootIds,['hud','touch-controls']);
  assert.ok(result.playing.gameplayOverlay.nodeCount>=40,'original HUD and touch-control DOM nodes must be traversed');
  assert.ok(result.playing.gameplayOverlay.textCount>=12,'original HUD and touch-control labels must be painted');
  assert.ok(result.playing.gameplayOverlay.svgCount>=1,'original touch-control SVG artwork must be painted');
  assert.ok(result.playing.gameplayOverlay.canvasCommands>=1,'original HUD canvas nodes must be represented as live paint commands');
  assert.ok(result.playing.gameplayOverlay.canvasDraws>=1,'original HUD canvas surfaces must be blitted into the gameplay overlay');
  assert.ok(result.playing.gameplayOverlay.paintCommands>=20,'original gameplay DOM must produce a nontrivial Canvas display list');
  assert.ok(result.storage.writes>0,'Original saveProgress must write through the WeChat storage adapter');
  const buttonStates=await page.evaluate(()=>[...integrationApp.document.querySelectorAll('#action-fan .fan-btn')].map(el=>({
    id:el.id,display:__h5WechatWindow.getComputedStyle(el).display,
    hasRegion:integrationApp.touch.regions.some(r=>r.id===el.id)
  })));
  const visibleButtons=buttonStates.filter(x=>x.display!=='none').map(x=>x.id);
  const hiddenButtons=buttonStates.filter(x=>x.display==='none').map(x=>x.id);
  const regions=await page.evaluate(()=>integrationApp.touch.regions.map(r=>r.id));
  const visibility=await page.evaluate(()=>({fanHeal:__h5WechatWindow.getComputedStyle(integrationApp.document.getElementById('fan-heal')).display}));
  assert.equal(visibility.fanHeal,'none','original mobile CSS hides the right-hand heal button');
  assert.ok(!regions.includes('fan-heal'),'CSS-hidden fan-heal must not get a native touch region');
  assert.ok(visibleButtons.includes('fan-attack')&&visibleButtons.includes('fan-jump')&&visibleButtons.includes('fan-dash')&&visibleButtons.includes('fan-spell'),'original mobile combat controls must remain visible');
  for(const state of buttonStates){
    if(state.display==='none')assert.equal(state.hasRegion,false,'CSS-hidden '+state.id+' must not get a native touch region');
    else assert.equal(state.hasRegion,true,'visible '+state.id+' must get a native touch region');
  }
  assert.ok(!visibleButtons.includes('fan-parry')||regions.includes('fan-parry'),'separate parry is only required when original CSS exposes it');
  assert.ok(regions.includes('flasks-btn'),'original HUD flask control must get a native touch region');
  assert.ok(regions.includes('seals-btn'),'original HUD seal control must get a native touch region');
  for(const controlId of visibleButtons){
    const control=await page.evaluate(id=>{
      const region=integrationApp.touch.regions.find(r=>r.id===id);
      if(!region)throw Error('Missing visible gameplay touch region '+id);
      return {x:region.x+region.w/2,y:region.y+region.h/2};
    },controlId);
    const finger={identifier:100+visibleButtons.indexOf(controlId),clientX:control.x,clientY:control.y};
    await page.evaluate(t=>emitWx('TouchStart',[t]),finger);
    await page.waitForTimeout(35);
    const pressed=await page.evaluate(id=>integrationApp.document.getElementById(id).classList.contains('pressed'),controlId);
    await page.evaluate(t=>emitWx('TouchEnd',[t]),finger);
    await page.waitForTimeout(25);
    const released=await page.evaluate(id=>!integrationApp.document.getElementById(id).classList.contains('pressed'),controlId);
    assert.equal(pressed,true,controlId+' must reach original DOM touch handler');
    assert.equal(released,true,controlId+' must release original DOM touch handler');
  }
  await page.evaluate(()=>{globalThis.__resourceTouchEvidence={};for(const id of ['flasks-btn','seals-btn'])integrationApp.document.getElementById(id).addEventListener('touchstart',e=>{globalThis.__resourceTouchEvidence[id]={defaultPrevented:e.defaultPrevented};});});
  for(const id of ['flasks-btn','seals-btn']){
    const control=await page.evaluate(id=>{const region=integrationApp.touch.regions.find(r=>r.id===id);if(!region)throw Error('Missing visible HUD touch region '+id);return {x:region.x+region.w/2,y:region.y+region.h/2};},id);
    const finger={identifier:130+['flasks-btn','seals-btn'].indexOf(id),clientX:control.x,clientY:control.y};
    await page.evaluate(t=>emitWx('TouchStart',[t]),finger);
    await page.waitForTimeout(20);
    const handled=await page.evaluate(id=>globalThis.__resourceTouchEvidence[id]?.defaultPrevented===true,id);
    await page.evaluate(t=>emitWx('TouchEnd',[t]),finger);
    assert.equal(handled,true,id+' must reach original HUD touch handler');
  }
  const joy=await page.evaluate(()=>{
    const r=integrationApp.touch.regions.find(x=>x.id==='joystick-zone');
    if(!r)throw Error('Missing joystick region');
    return {x:r.x+r.w/2,y:r.y+r.h/2};
  });
  const joyFinger={identifier:120,clientX:joy.x,clientY:joy.y};
  await page.evaluate(t=>emitWx('TouchStart',[t]),joyFinger);
  await page.evaluate(t=>emitWx('TouchMove',[t]),{...joyFinger,clientX:joyFinger.clientX+34});
  await page.waitForTimeout(20);
  const rightActive=await page.evaluate(()=>integrationApp.document.querySelector('#joystick-base [data-dir="right"]')?.classList.contains('active')===true);
  await page.evaluate(t=>emitWx('TouchEnd',[t]),{...joyFinger,clientX:joyFinger.clientX+34});
  const rightReleased=await page.evaluate(()=>integrationApp.document.querySelector('#joystick-base [data-dir="right"]')?.classList.contains('active')===false);
  assert.equal(rightActive,true,'joystick movement must reach original directional input');
  assert.equal(rightReleased,true,'joystick release must clear directional input');
  result.gameplayInput={visibleButtons,hiddenButtons,resourceButtons:['flasks-btn','seals-btn'],joystickRight:rightActive,joystickRelease:rightReleased};
  assert.deepEqual(errors,[],JSON.stringify(errors,null,2));
  await page.evaluate(()=>integrationApp.dispose());
  await page.waitForTimeout(40);
  assert.deepEqual(errors,[], 'no browser exceptions during or after disposal');
  assert.equal(await page.evaluate(()=>countWx()),0);
  await page.close();page=null;
 }
 assert.equal(report.results.length,2);report.host='pass';
}catch(e){report.error=String(e.stack||e);if(page){try{report.lastState=await page.evaluate(()=>globalThis.integrationApp?.state??null);await page.screenshot({path:path.join(out,'last-screen.png')});}catch{}}throw e;}
finally{if(browser)await browser.close();fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));}

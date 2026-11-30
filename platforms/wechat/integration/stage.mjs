// Assemble only a disposable framework checkout. Original game stays read-only.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
const [targetArg,wasmArg,licenseArg]=process.argv.slice(2);
const target=fs.realpathSync(targetArg),wasm=fs.realpathSync(wasmArg),license=fs.realpathSync(licenseArg);
const git=(cwd,...args)=>{const p=spawnSync('git',args,{cwd,encoding:'utf8'});assert.equal(p.status,0,p.stderr);return p.stdout.trim();};
assert.notEqual(target,root);assert.equal(git(target,'rev-parse','HEAD'),'8990651049df1fb09c4b50f88a9b0ffad4768d15');
assert.equal(git(target,'status','--porcelain','--untracked-files=all'),'');
const core=['runtime/isolated-window.mjs','runtime/frame-scheduler.mjs','runtime/browser-environment.mjs','layout/box-model.mjs','layout/cascade.mjs','original-entry/css-plan-build.mjs','original-entry/pseudo-element-policy.mjs','runtime/css-declarations.mjs','runtime/css-plan-runtime.mjs','runtime/generated-motion.mjs','ui-layout/css-length.mjs','ui-layout/dom-layout.mjs','ui-layout/text-metrics.mjs','ui-layout/svg-geometry.mjs','ui-layout/taffy-runtime.cjs','ui-paint/box-paint.mjs','ui-paint/svg-paint.mjs','ui-paint/generated-paint.mjs','integration/title-overlay.mjs','integration/css-plan-pack.mjs'];
for(const rel of core){const from=path.join(root,'platforms/wechat',rel),to=path.join(target,'platforms/wechat',rel);fs.mkdirSync(path.dirname(to),{recursive:true});fs.copyFileSync(from,to);}
function patch(file,changes){
 const p=path.join(target,'platforms/wechat/canvas-diagnostic',file);let s=fs.readFileSync(p,'utf8');
 for(const [a,b] of changes){assert.equal(s.split(a).length,2,'Pinned staging anchor '+a);s=s.replace(a,b);}
 fs.writeFileSync(p,s);
}
patch('build.mjs',[
 ["import {writeJsonModule,assertWechatEntryRequires} from '../runtime/json-module-build.mjs';","import {assertWechatEntryRequires} from '../runtime/json-module-build.mjs';\nimport {compactCssPlanSource} from '../integration/css-plan-pack.mjs';"],
 ['const layoutPlan=compileRuntimeCssPlan(css);','const layoutPlan=compileRuntimeCssPlan(css);\\n  const paintPlan=compileRuntimeCssPlan(css,{paint:true,effects:true});'.replace('\\n','\n')],
 ["writeJsonModule(project,'layout-plan.js',layoutPlan);","const compact=compactCssPlanSource(layoutPlan,paintPlan);\n  fs.writeFileSync(path.join(project,'css-plans.js'),compact);\n  fs.writeFileSync(path.join(project,'layout-plan.js'),\"'use strict';\\nmodule.exports=require('./css-plans.js').layout;\\n\");\n  fs.writeFileSync(path.join(project,'paint-plan.js'),\"'use strict';\\nmodule.exports=require('./css-plans.js').paint;\\n\");\n  fs.copyFileSync("+JSON.stringify(wasm)+",path.join(project,'taffy-layout.wasm'));\n  fs.copyFileSync("+JSON.stringify(license)+",path.join(project,'taffy-MIT.txt'));\n  console.log(JSON.stringify({cssPlanBytes:Buffer.byteLength(compact),unpackedCssPlanBytes:Buffer.byteLength(JSON.stringify(layoutPlan))+Buffer.byteLength(JSON.stringify(paintPlan))}));"],
 ["    minify:false,\n    logLevel:'warning',\n    define","    minifyWhitespace:true,\n    minifyIdentifiers:false,\n    minifySyntax:false,\n    logLevel:'warning',\n    define"],
 ["if(bytes>4*1024*1024)throw Error('Original-entry diagnostic exceeds 4 MiB planning budget: '+bytes);","console.log(JSON.stringify({packageBytes:bytes,largestFiles:manifest.map(x=>({path:x.path,bytes:fs.statSync(path.join(project,x.path)).size})).sort((a,b)=>b.bytes-a.bytes).slice(0,12)}));\n  if(bytes>4*1024*1024)throw Error('Original-entry diagnostic exceeds 4 MiB planning budget: '+bytes);"],
 ["projectname:'ashen-bell-vow-canvas-diagnostic-052g-NOT-RELEASE'","projectname:'ashen-bell-vow-runtime-055-NOT-RELEASE'"],
 ["kind:'wechat-canvas-diagnostic-052g-not-release',sourceSha","kind:'wechat-runtime-055-not-release',sourceSha"],
 ["kind:'wechat-canvas-diagnostic-052g-not-release',\n    sourceSha","kind:'wechat-runtime-055-not-release',\n    sourceSha"],
 ["layoutBackend:'intentionally-isolated',domPaint:'not-wired',inputBridge:'native-touch-to-original-dom-diagnostic',startup:'synthetic-DOM-start-only'","layoutBackend:'taffy-wasm',domPaint:'live-title-start-path',inputBridge:'native-touch-callback-to-original-start',startup:'wait-for-touch'"],
 ["domPaint:'not-wired',\n    inputBridge:'native-touch-to-original-dom-diagnostic',","domPaint:'live-title-start-path',\n    inputBridge:'native-touch-callback-to-original-start',\n    integrationFramework:"+JSON.stringify(git(root,'rev-parse','HEAD'))+",\n    baselineFramework:"+JSON.stringify(git(target,'rev-parse','HEAD'))+","],

 ["\"module.exports=require('./host.js').startCanvasDiagnostic(wx,()=>require('./engine.js'),html,layoutPlan,globalThis);\"", "\"module.exports=require('./host.js').startCanvasDiagnostic(wx,()=>require('./engine.js'),html,layoutPlan,globalThis,require('./paint-plan.js'));\""],
]);

patch('host.mjs',[
 ["function installPrivate(host,name,value,restore){\n  const before=Object.getOwnPropertyDescriptor(host,name);\n  Object.defineProperty(host,name,{configurable:true,writable:true,value});\n  restore.push(()=>{try{if(before)Object.defineProperty(host,name,before);else delete host[name];}catch{}});\n}","function installPrivate(host,name,value,restore,afterDispose){\n  const before=Object.getOwnPropertyDescriptor(host,name);\n  Object.defineProperty(host,name,{configurable:true,writable:true,value});\n  restore.push(()=>{try{\n    if(before)Object.defineProperty(host,name,before);\n    else if(typeof afterDispose==='function')Object.defineProperty(host,name,{configurable:true,writable:true,value:afterDispose});\n    else delete host[name];\n  }catch{}});\n}"],
 ["for(const [name,value] of Object.entries(aliases))installPrivate(host,name,value,restore);","const afterDispose={\n    __h5WechatWindow:window,\n    __h5WechatDocument:document,\n    __h5WechatNavigator:environment.navigator,\n    __h5WechatFetch:environment.fetch,\n    __h5WechatPerformance:environment.performance,\n    __h5WechatRequestAnimationFrame:()=>null,\n    __h5WechatCancelAnimationFrame:()=>{},\n    __h5WechatLocalStorage:environment.localStorage,\n    __h5WechatURLSearchParams:URLSearchParams,\n    __h5WechatSetTimeout:timers.nativeSet,\n    __h5WechatClearTimeout:timers.nativeClear\n  };\n  for(const [name,value] of Object.entries(aliases))installPrivate(host,name,value,restore,afterDispose[name]);"],
 ["function timerPair(host){\n  const set=typeof host?.setTimeout==='function'?host.setTimeout.bind(host):(typeof setTimeout==='function'?setTimeout:null);\n  const clear=typeof host?.clearTimeout==='function'?host.clearTimeout.bind(host):(typeof clearTimeout==='function'?clearTimeout:null);\n  if(!set||!clear)throw Error('Native timers unavailable');\n  return {set,clear};\n}","function timerPair(host){\n  const nativeSet=typeof host?.setTimeout==='function'?host.setTimeout.bind(host):(typeof setTimeout==='function'?setTimeout:null);\n  const nativeClear=typeof host?.clearTimeout==='function'?host.clearTimeout.bind(host):(typeof clearTimeout==='function'?clearTimeout:null);\n  if(!nativeSet||!nativeClear)throw Error('Native timers unavailable');\n  const pending=new Map();\n  const set=(fn,delay,...args)=>{\n    if(typeof fn!=='function')throw TypeError('Timer callback required');\n    let id;\n    id=nativeSet(()=>{pending.delete(id);fn(...args);},delay);\n    pending.set(id,true);\n    return id;\n  };\n  const clear=id=>{pending.delete(id);return nativeClear(id);};\n  const dispose=()=>{for(const id of pending.keys())nativeClear(id);pending.clear();};\n  return {set,clear,dispose,nativeSet,nativeClear};\n}"],
 ["import {installTouchOverlay} from './touch-overlay.mjs';","import {installTouchOverlay} from './touch-overlay.mjs';\nimport {createTitleOverlay} from '../integration/title-overlay.mjs';\nimport taffy from '../ui-layout/taffy-runtime.cjs';"],
 ['html,layoutPlan,host=globalThis){','html,layoutPlan,host=globalThis,paintPlan){'],
 ['let touch=null;','let touch=null,titleOverlay=null;'],
 ['cb(timestamp);evidence.afterFrame();touch?.draw();','cb(timestamp);evidence.afterFrame();titleOverlay?.draw();touch?.draw();'],
 ['if(evidence.state.playingReady){','if(evidence.state.playingReady){\n      titleOverlay?.dispose();'],
 ["if(evidence.state.titleReady&&!state.syntheticDomStart){","if(evidence.state.titleReady&&!state.syntheticDomStart){\n      if(titleOverlay){state.phase='TITLE_TOUCH_READY';return;}"],
 ["engine=loadEngine();","if(paintPlan){\n        const backend=await taffy.loadTaffy({host,mode:'wx'});\n        titleOverlay=createTitleOverlay({wx,window,document,screen:canvas.screen,viewport:environment.viewport,plan:paintPlan,backend});\n        state.titleOverlay=titleOverlay.stats;state.domPaint='live-title-start-path';state.layoutBackend='taffy-wasm';state.wxWebAssembly='packaged-path';\n      }\n      engine=loadEngine();"],
 ['touch?.dispose();environment.dispose();','titleOverlay?.dispose();touch?.dispose();environment.dispose();timers.dispose();'],
]);
console.log(JSON.stringify({baseline:git(target,'rev-parse','HEAD'),integration:git(root,'rev-parse','HEAD'),stagedFrameworkOnly:true,sourceModified:false}));

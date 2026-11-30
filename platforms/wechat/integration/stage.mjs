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
const core=['layout/box-model.mjs','layout/cascade.mjs','original-entry/css-plan-build.mjs','original-entry/pseudo-element-policy.mjs','runtime/css-declarations.mjs','runtime/css-plan-runtime.mjs','runtime/generated-motion.mjs','ui-layout/css-length.mjs','ui-layout/dom-layout.mjs','ui-layout/text-metrics.mjs','ui-layout/svg-geometry.mjs','ui-layout/taffy-runtime.cjs','ui-paint/box-paint.mjs','ui-paint/svg-paint.mjs','ui-paint/generated-paint.mjs','integration/title-overlay.mjs'];
for(const rel of core){const from=path.join(root,'platforms/wechat',rel),to=path.join(target,'platforms/wechat',rel);fs.mkdirSync(path.dirname(to),{recursive:true});fs.copyFileSync(from,to);}
function patch(file,changes){
 const p=path.join(target,'platforms/wechat/canvas-diagnostic',file);let s=fs.readFileSync(p,'utf8');
 for(const [a,b] of changes){assert.equal(s.split(a).length,2,'Pinned staging anchor '+a);s=s.replace(a,b);}
 fs.writeFileSync(p,s);
}
patch('build.mjs',[
 ['const layoutPlan=compileRuntimeCssPlan(css);','const layoutPlan=compileRuntimeCssPlan(css);\\n  const paintPlan=compileRuntimeCssPlan(css,{paint:true,effects:true});'.replace('\\n','\n')],
 ["writeJsonModule(project,'layout-plan.js',layoutPlan);","writeJsonModule(project,'layout-plan.js',layoutPlan);\n  writeJsonModule(project,'paint-plan.js',paintPlan);\n  fs.copyFileSync("+JSON.stringify(wasm)+",path.join(project,'taffy-layout.wasm'));\n  fs.copyFileSync("+JSON.stringify(license)+",path.join(project,'taffy-MIT.txt'));"],
 ["projectname:'ashen-bell-vow-canvas-diagnostic-052g-NOT-RELEASE'","projectname:'ashen-bell-vow-runtime-055-NOT-RELEASE'"],
 ["kind:'wechat-canvas-diagnostic-052g-not-release',sourceSha","kind:'wechat-runtime-055-not-release',sourceSha"],
 ["kind:'wechat-canvas-diagnostic-052g-not-release',\n    sourceSha","kind:'wechat-runtime-055-not-release',\n    sourceSha"],
 ["layoutBackend:'intentionally-isolated',domPaint:'not-wired',inputBridge:'native-touch-to-original-dom-diagnostic',startup:'synthetic-DOM-start-only'","layoutBackend:'taffy-wasm',domPaint:'live-title-start-path',inputBridge:'native-touch-callback-to-original-start',startup:'wait-for-touch'"],
 ["domPaint:'not-wired',\n    inputBridge:'native-touch-to-original-dom-diagnostic',","domPaint:'live-title-start-path',\n    inputBridge:'native-touch-callback-to-original-start',\n    integrationFramework:"+JSON.stringify(git(root,'rev-parse','HEAD'))+",\n    baselineFramework:"+JSON.stringify(git(target,'rev-parse','HEAD'))+","],

 ["\"module.exports=require('./host.js').startCanvasDiagnostic(wx,()=>require('./engine.js'),html,layoutPlan,globalThis);\"", "\"module.exports=require('./host.js').startCanvasDiagnostic(wx,()=>require('./engine.js'),html,layoutPlan,globalThis,require('./paint-plan.js'));\""],
]);

patch('host.mjs',[
 ["import {installTouchOverlay} from './touch-overlay.mjs';","import {installTouchOverlay} from './touch-overlay.mjs';\nimport {createTitleOverlay} from '../integration/title-overlay.mjs';\nimport taffy from '../ui-layout/taffy-runtime.cjs';"],
 ['html,layoutPlan,host=globalThis){','html,layoutPlan,host=globalThis,paintPlan){'],
 ['let touch=null;','let touch=null,titleOverlay=null;'],
 ['cb(timestamp);evidence.afterFrame();touch?.draw();','cb(timestamp);evidence.afterFrame();titleOverlay?.draw();touch?.draw();'],
 ['if(evidence.state.playingReady){','if(evidence.state.playingReady){\n      titleOverlay?.dispose();'],
 ["if(evidence.state.titleReady&&!state.syntheticDomStart){","if(evidence.state.titleReady&&!state.syntheticDomStart){\n      if(titleOverlay){state.phase='TITLE_TOUCH_READY';return;}"],
 ["engine=loadEngine();","if(paintPlan){\n        const backend=await taffy.loadTaffy({host,mode:'wx'});\n        titleOverlay=createTitleOverlay({wx,window,document,screen:canvas.screen,viewport:environment.viewport,plan:paintPlan,backend});\n        state.titleOverlay=titleOverlay.stats;state.domPaint='live-title-start-path';state.layoutBackend='taffy-wasm';state.wxWebAssembly='packaged-path';\n      }\n      engine=loadEngine();"],
 ['touch?.dispose();environment.dispose();','titleOverlay?.dispose();touch?.dispose();environment.dispose();'],
]);
console.log(JSON.stringify({baseline:git(target,'rev-parse','HEAD'),integration:git(root,'rev-parse','HEAD'),stagedFrameworkOnly:true,sourceModified:false}));

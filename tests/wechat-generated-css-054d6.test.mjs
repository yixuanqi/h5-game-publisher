import test from 'node:test';
import assert from 'node:assert/strict';
import {parseHTML} from 'linkedom/worker';
import {compileRuntimeCssPlan} from '../platforms/wechat/original-entry/css-plan-build.mjs';
import {resolveGeneratedContent} from '../platforms/wechat/runtime/generated-motion.mjs';
import {generatedTextCommand} from '../platforms/wechat/ui-paint/generated-paint.mjs';
import {buildBoxPaintList} from '../platforms/wechat/ui-paint/box-paint.mjs';
test('generated cascade respects specificity, media, variables and focus without mutating DOM',()=>{
 const css=".btn::before{content:'◇';position:absolute;left:6px;top:50%;transform:translateY(-50%);font-size:11px;color:#aaa}.btn.focus::before{content:'◆';color:var(--gold);transform:translateY(-50%) scale(1.18)}@media (max-width:700px){.btn::before{left:4px}}";
 const plan=compileRuntimeCssPlan(css,{paint:true,effects:true}),{document}=parseHTML('<button class="btn">Start</button>'),el=document.querySelector('button');
 const env={width:844,height:390},host={'--gold':'#fea','font-family':'serif'};
 const a=resolveGeneratedContent(plan,el,env,host);assert.equal(a.text,'◇');
 el.classList.add('focus');const b=resolveGeneratedContent(plan,el,{...env,width:640},host);assert.equal(b.text,'◆');assert.equal(b.style.color,'#fea');assert.equal(b.style.left,'4px');assert.equal(el.textContent,'Start');
 const rect={x:10,y:20,width:200,height:40},m={text:'◆',font:'400 11px serif',lang:'en',letterSpacing:0,width:10,height:14,baseline:10};
 const cmd=generatedTextCommand(b,rect,m);assert.equal(cmd.commands[0].x,14);assert.equal(cmd.commands[0].y,50);assert.equal(cmd.matrix[0],1.18);
 const dummy={localName:'div',childNodes:[]},list=buildBoxPaintList({element:dummy,style:{position:'relative'}},{rect:()=>rect},{stacking:true,generatedCommandsOf:()=>[cmd]});
 assert.equal(list.commands[0].commands[0].text,'◆');
 assert.equal(compileRuntimeCssPlan(css).generatedRules,undefined);
});

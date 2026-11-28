import test from 'node:test';
import assert from 'node:assert/strict';
import {textShadows,buildBoxPaintList,replayBoxPaint} from '../platforms/wechat/ui-paint/box-paint.mjs';
import {textDescriptor} from '../platforms/wechat/ui-layout/text-metrics.mjs';
import {typographyRequests} from '../platforms/wechat/ui-layout/isolated-font-provider.mjs';
import {resolvePlanStyle} from '../platforms/wechat/runtime/css-plan-runtime.mjs';
test('text shadows preserve authored order, currentColor and offsets; reject inset/spread',()=>{
 assert.deepEqual(textShadows('0 2px 4px rgba(0, 0, 0, .7), -1px 0 currentColor, 1px 2px','#abc'),[
  {dx:0,dy:2,blur:4,color:'rgba(0, 0, 0, .7)'},{dx:-1,dy:0,blur:0,color:'#abc'},{dx:1,dy:2,blur:0,color:'#abc'}]);
 assert.deepEqual(textShadows('none'),[]);
 for(const v of ['0 0 -2px #000','0 0 2px 1px #000','inset 0 0 #000'])assert.throws(()=>textShadows(v),/shadow/i);
});
test('italic and kerning flow through the authored font metric contract',()=>{
 const d=textDescriptor('AV 灰钟',{'font-size':'16px','font-style':'italic','font-kerning':'none'},{width:844,height:390});
 assert.equal(d.font,'italic 400 16px serif');assert.equal(d.kerning,'none');
 const r=typographyRequests([{...d,lang:'zh-CN',x:500,ink:{width:999}}])[0];
 assert.equal(r.kerning,'none');assert.equal(r.x,undefined);assert.equal(r.ink,undefined);
 assert.throws(()=>textDescriptor('AV',{'font-style':'oblique'},{width:844,height:390}),/Unsupported font/);
});
test('paint cascade inherits text shadows and font kerning without changing layout-only profile',()=>{
 const el={matches:()=>true,getAttribute:()=>null};
 const p={schema:1,rules:[],maxOrder:0},parent={'text-shadow':'1px 2px #000','font-style':'italic','font-kerning':'none'};
 assert.deepEqual(resolvePlanStyle(p,el,{},parent).values,{});
 assert.deepEqual(resolvePlanStyle({...p,paint:true},el,{},parent).values,parent);
});
test('shadow replay draws back-to-front and foreground once; rejects nonunit transform',()=>{
 let depth=0;const calls=[];
 const ctx={save(){depth++},restore(){depth--},letterSpacing:'0px',fontKerning:'auto',getTransform(){return {a:1,b:0,c:0,d:1,e:0,f:0}},measureText(){return {actualBoundingBoxRight:50}},fillText(text,x,y){calls.push({x,y,fill:this.fillStyle,shadow:this.shadowColor,blur:this.shadowBlur})}};
 const cmd={op:'text',text:'AV 灰钟',font:'italic 400 16px serif',lang:'en',letterSpacing:1,kerning:'none',x:30,y:42,color:'#fff',shadows:textShadows('1px 2px 4px #123, 3px 4px #456')};
 replayBoxPaint(ctx,{schema:1,commands:[cmd]});assert.equal(depth,0);assert.equal(calls.length,3);
 assert.deepEqual(calls[0],{x:33,y:46,fill:'#456',shadow:'rgba(0,0,0,0)',blur:0});
 assert.ok(calls[1].x<0);assert.equal(calls[1].shadow,'#123');assert.equal(calls[2].fill,'#fff');assert.equal(calls[2].x,30);assert.equal(calls[2].blur,0);
 ctx.getTransform=()=>({a:2,b:0,c:0,d:2,e:0,f:0});
 assert.throws(()=>replayBoxPaint(ctx,{schema:1,commands:[cmd]}),/Unsupported transformed text shadow/);assert.equal(depth,0);
});
test('text command carries shadow and preserves whole run shaping',()=>{
 const element={localName:'div',childNodes:[{nodeType:3,textContent:'AV 灰钟'}]};
 const tree={element,style:{display:'block'},textStyle:{color:'#fff','white-space':'nowrap','font-style':'italic','font-kerning':'none','text-shadow':'0 2px 4px currentColor'},children:[]};
 const run={text:'AV 灰钟',font:'italic 400 16px serif',lang:'en',letterSpacing:0,kerning:'none',width:60,height:24,baseline:18};
 const list=buildBoxPaintList(tree,{rect:()=>({x:0,y:0,width:100,height:24})},{textRunOf:()=>run});
 assert.equal(list.commands[0].kerning,'none');assert.deepEqual(list.commands[0].shadows,[{dx:0,dy:2,blur:4,color:'#fff'}]);
});

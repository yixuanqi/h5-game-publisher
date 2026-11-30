import test from 'node:test';
import assert from 'node:assert/strict';
import {createStartTouchRouter,measureCanvasRun} from '../platforms/wechat/integration/title-overlay.mjs';
import {parseScale,applyScale} from '../platforms/wechat/integration/gameplay-control-layout.mjs';
test('start uses matching touch start and end on the live region, never on a stale or cancelled touch',()=>{
 let active=true,calls=0;const element={},r={element,x:10,y:20,width:80,height:40};let region=r;
 const router=createStartTouchRouter({region:()=>region,active:()=>active,click:el=>{assert.equal(el,element);calls++;}});
 const e=(id,x=30,y=30)=>({changedTouches:[{identifier:id,clientX:x,clientY:y}]});
 router.end(e(1));router.start(e(1));router.end(e(2));assert.equal(calls,0);router.end(e(1));assert.equal(calls,1);
 router.start(e(2));router.move(e(2,150));router.end(e(2));assert.equal(calls,1);
 router.start(e(3));router.cancel();router.end(e(3));assert.equal(calls,1);
 router.start(e(4));region={...r,element:{}};router.end(e(4));assert.equal(calls,1);
 region=r;router.start(e(5));active=false;router.end(e(5));assert.equal(calls,1);
});
test('runtime font metric provider uses Canvas advances and explicit CSS line height, not oracle boxes',()=>{
 let depth=0;
 const ctx={letterSpacing:'0px',fontKerning:'auto',save(){depth++},restore(){depth--},measureText(){return {width:40,fontBoundingBoxAscent:12,fontBoundingBoxDescent:4}}};
 const d={text:'灰钟',font:'400 16px serif',lang:'zh-CN',letterSpacing:2,lineHeight:20};
 assert.deepEqual(measureCanvasRun(ctx,d),{...d,width:40,height:20,baseline:14});
 assert.equal(ctx.fontKerning,'normal');assert.equal(depth,0);
 delete ctx.letterSpacing;assert.throws(()=>measureCanvasRun(ctx,d),/letterSpacing/);assert.equal(depth,0);
});

test('source CSS touch transforms preserve their authored scale and origin',()=>{
 assert.deepEqual(parseScale('scale(0.88)'),[0.88,0.88]);
 assert.deepEqual(parseScale('scale(calc(1 * 0.86))'),[0.86,0.86]);
 assert.deepEqual(applyScale({x:20,y:20,width:20,height:20},{x:0,y:0,width:100,height:100},'scale(0.5)','right bottom'),{x:60,y:60,width:10,height:10});
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {controlRects,parseScale,applyScale,parseTransform,applyTransform,resolveViewportMinMax} from '../platforms/wechat/integration/gameplay-control-layout.mjs';

test('touch layout refuses the legacy guessed-coordinate API',()=>{
  assert.throws(()=>controlRects(844,390,[]),/Original CSS, Taffy and Canvas metrics are required/);
});

test('touch layout requires the original touch and HUD DOM roots',()=>{
  const options={
    document:{getElementById:()=>null},window:{},wx:{},plan:{},backend:{},
    viewport:{width:844,height:390},measureCtx:{}
  };
  assert.throws(()=>controlRects(options),/Original touch controls or HUD root missing/);
});


test('source touch transforms support centered interaction pills',()=>{
  assert.deepEqual(parseTransform('translateX(-50%) scale(0.94)'),[
    {type:'translate',rawX:'-50%',rawY:'0px'},
    {type:'scale',value:[0.94,0.94]}
  ]);
  const rect={x:400,y:100,width:80,height:36},box={x:400,y:100,width:80,height:36};
  const transformed=applyTransform(rect,box,'translateX(-50%) scale(0.94)','50% 50%');
  assert.ok(Math.abs(transformed.x-362.4)<1e-9);
  assert.ok(Math.abs(transformed.y-101.08)<1e-9);
  assert.ok(Math.abs(transformed.width-75.2)<1e-9);
  assert.ok(Math.abs(transformed.height-33.84)<1e-9);
  assert.throws(()=>parseTransform('rotate(15deg)'),/Unsupported touch transform/);
});
test('source CSS transforms preserve authored scale and transform origin',()=>{
  assert.equal(resolveViewportMinMax('min(42%, 340px)',844),'340px');
  assert.equal(resolveViewportMinMax('min(42%, 340px)',640),'268.8px');
  assert.equal(resolveViewportMinMax('min(62%, 275px)',390),'241.8px');
  assert.deepEqual(parseScale('scale(0.88)'),[0.88,0.88]);
  assert.deepEqual(parseScale('scale(calc(1 * 0.86))'),[0.86,0.86]);
  assert.deepEqual(applyScale({x:20,y:20,width:20,height:20},{x:0,y:0,width:100,height:100},'scale(0.5)','right bottom'),{x:60,y:60,width:10,height:10});
  assert.throws(()=>parseScale('translateY(-5px) scale(0.9)'),/Unsupported touch transform/);
});

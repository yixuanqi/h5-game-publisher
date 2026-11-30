import test from 'node:test';
import assert from 'node:assert/strict';
import {controlRects} from '../platforms/wechat/integration/gameplay-control-layout.mjs';

function assertInsideAndDisjoint(rects,width,height){
  for(const r of rects){
    assert.ok(r.x>=0&&r.y>=0&&r.x+r.w<=width&&r.y+r.h<=height,JSON.stringify(r));
  }
  for(let i=0;i<rects.length;i++)for(let j=i+1;j<rects.length;j++){
    const a=rects[i],b=rects[j];
    const overlap=a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
    assert.equal(overlap,false,a.id+' overlaps '+b.id);
  }
}
test('full nine-button touch layout fits common landscape viewports without overlap',()=>{
  const ids=['fan-attack','fan-jump','fan-parry','fan-dash','fan-spell','fan-heal','fan-grapple','fan-swap','fan-seal'];
  for(const [w,h] of [[844,390],[640,360]]){
    const rects=controlRects(w,h,ids);
    assert.equal(rects.length,10);
    assertInsideAndDisjoint(rects,w,h);
    assert.deepEqual(rects.slice(1).map(r=>r.id).sort(),ids.sort());
  }
});
test('hidden dynamic controls and contextual interact button are not laid out',()=>{
  const ids=['fan-attack','fan-jump','fan-parry','fan-dash','fan-spell','fan-heal'];
  const rects=controlRects(844,390,ids);
  assert.equal(rects.length,7);
  assert.equal(rects.some(r=>['fan-grapple','fan-swap','fan-seal','mobile-interact-btn'].includes(r.id)),false);
  assert.throws(()=>controlRects(200,120,ids),/landscape/);
});

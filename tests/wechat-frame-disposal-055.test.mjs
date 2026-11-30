import test from 'node:test';
import assert from 'node:assert/strict';
import {createFrameScheduler} from '../platforms/wechat/runtime/frame-scheduler.mjs';

test('frame scheduler cancels pending callbacks and ignores callbacks after disposal',()=>{
  const queued=new Map(),cancelled=[];
  let next=1,seen=0;
  const host={requestAnimationFrame(fn){const id=next++;queued.set(id,fn);return id;},cancelAnimationFrame(id){cancelled.push(id);queued.delete(id);}};
  const scheduler=createFrameScheduler(null,{now:()=>12.5},host);
  const first=scheduler.requestAnimationFrame(()=>seen++);
  const second=scheduler.requestAnimationFrame(()=>seen++);
  assert.equal(first,1);assert.equal(second,2);
  scheduler.dispose();
  assert.deepEqual(cancelled,[1,2]);
  queued.get(first)?.();
  assert.equal(seen,0);
  assert.equal(scheduler.requestAnimationFrame(()=>seen++),null);
  scheduler.dispose();
});

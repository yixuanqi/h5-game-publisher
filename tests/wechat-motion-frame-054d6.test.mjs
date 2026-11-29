import test from 'node:test';
import assert from 'node:assert/strict';
import {createMotionFrameRenderer,createMotionLoop} from '../platforms/wechat/ui-paint/motion-frame.mjs';
const node=(paintStyle,style={},children=[])=>({element:{localName:'div',childNodes:[]},paintStyle,style,children});
const child=node({background:'#abc',opacity:'1',transform:'translateY(0)'});
const root=node({background:'#111','z-index':'0'},{position:'relative'},[child]);
const plan={effects:true,keyframes:[]};
const snapshot={rect:()=>({x:0,y:0,width:100,height:50})};
test('frame renderer samples authored endpoints, reuses geometry and does not mutate tree',()=>{
 const before={opacity:'0',transform:'translateY(10px)'},after={opacity:'1',transform:'translateY(0)',transition:'opacity 1s linear, transform 1s linear'};
 const renderer=createMotionFrameRenderer({tree:root,snapshot,plan,env:{},tracks:new Map([[child.element,{transition:{before,after,start:100}}]])});
 before.opacity='0.9';
 const a=renderer.frame(0),b=renderer.frame(600),c=renderer.frame(1100);
 assert.equal(a.commands[1].opacity,0);assert.equal(b.commands[1].opacity,.5);assert.equal(b.commands[1].matrix[5],5);
 assert.equal(c.commands[1].matrix[5],0);assert.equal(child.paintStyle.opacity,'1');assert.deepEqual(renderer.frame(600),b);
 assert.throws(()=>renderer.frame(-1),/clock/);
});
test('owned overlay clears once per draw and restores context',()=>{
 let depth=0,clears=0,fills=0;
 const renderer=createMotionFrameRenderer({tree:root,snapshot,plan,env:{}});
 const ctx={canvas:{width:100,height:50},save(){depth++},restore(){depth--},setTransform(){},clearRect(){clears++},transform(){},beginPath(){},rect(){},fill(){fills++}};
 renderer.draw(ctx,0);renderer.draw(ctx,10);
 assert.equal(depth,0);assert.equal(clears,2);assert.equal(fills,4);
});
test('scheduler samples monotonic elapsed time, cancels and invalidates stale callbacks',()=>{
 let next=0;const queued=new Map(),seen=[],cancelled=[];
 const loop=createMotionLoop({requestFrame:cb=>{queued.set(++next,cb);return next},cancelFrame:id=>cancelled.push(id),draw:t=>seen.push(t)});
 assert.equal(loop.start(),true);assert.equal(loop.start(),false);
 queued.get(1)(100);queued.get(2)(116);loop.stop();queued.get(3)(132);
 assert.deepEqual(seen,[0,16]);assert.deepEqual(cancelled,[3]);assert.equal(loop.active,false);
 loop.start();queued.get(4)(300);assert.deepEqual(seen,[0,16,0]);loop.stop();
});
test('scheduler stops on nonmonotonic clock or rendering error',()=>{
 let cb,error;const loop=createMotionLoop({requestFrame:f=>{cb=f;return 1},cancelFrame(){},draw(){},onError:e=>error=e});
 loop.start();cb(20);cb(19);assert.match(error.message,/Nonmonotonic/);assert.equal(loop.active,false);
});

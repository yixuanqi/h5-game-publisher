import test from 'node:test';
import assert from 'node:assert/strict';
import {easing,interpolateMotion,sampleTransitions,sampleKeyframeAnimation} from '../platforms/wechat/runtime/generated-motion.mjs';
test('transition delay, endpoints, CSS ease and transform functions',()=>{
 const a={opacity:'0',transform:'translateY(10px) scale(.95)'},b={opacity:'1',transform:'translateY(0) scale(1)',transition:'opacity 0.85s ease 0.05s, transform 0.85s ease 0.05s'};
 assert.equal(sampleTransitions(a,b,0).opacity,'0');assert.equal(sampleTransitions(a,b,900).opacity,'1');
 assert.ok(Math.abs(Number(sampleTransitions(a,b,475).opacity)-.8024033876)<1e-8);
 assert.equal(interpolateMotion('transform','translateY(10px) scale(.95)','translateY(0) scale(1)',.5),'translateY(5px) scale(0.975, 0.975)');
 assert.equal(easing('ease-in-out',.5),.5);assert.throws(()=>sampleTransitions({color:'#000'},{color:'#fff',transition:'color 1s'},500),/Unsupported changed/);
});
test('infinite keyframes repeat and apply segment timing',()=>{
 const plan={effects:true,keyframes:[{name:'float',media:[],frames:[{selectors:['0%','100%'],declarations:[{prop:'transform',value:'translateY(0)'}]},{selectors:['50%'],declarations:[{prop:'transform',value:'translateY(-4px)'}]}]}]};
 const s={animation:'float 4.6s ease-in-out infinite'};
 assert.equal(sampleKeyframeAnimation(plan,s,{},2300).transform,'translateY(-4px)');
 assert.equal(sampleKeyframeAnimation(plan,s,{},1150).transform,'translateY(-2px)');
 assert.equal(sampleKeyframeAnimation(plan,s,{},4600).transform,'translateY(0px)');
 assert.deepEqual(sampleKeyframeAnimation(plan,{animation:'none'},{},99),{animation:'none'});
});

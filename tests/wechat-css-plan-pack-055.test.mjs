import test from 'node:test';
import assert from 'node:assert/strict';
import {packCssPlans,decodeCssPlans,compactCssPlanSource} from '../platforms/wechat/integration/css-plan-pack.mjs';
const rule=i=>({selector:'.title-menu-btn',media:['(max-width:700px)'],specificity:[0,1,0],declarations:[{prop:'font-family',value:'宋体',important:false,order:i},{prop:'background',value:'rgba(0,0,0,.5)',important:true,order:i+1}]});
const layout={schema:1,rules:Array.from({length:100},(_,i)=>rule(i*2)),maxOrder:200,deferredPseudoRules:[],skippedPseudoElements:[]};
const paint={schema:1,paint:true,effects:true,generatedRules:[{selector:'.title-menu-btn',pseudo:'before',declarations:[{prop:'content',value:'"◇"',important:false,order:201}]}],keyframes:[],rules:layout.rules,maxOrder:201,deferredPseudoRules:[],skippedPseudoElements:[]};
test('compact CSS plans roundtrip exact schema and declaration order and share repeated strings',()=>{
 const packed=packCssPlans(layout,paint),decoded=decodeCssPlans(packed);
 assert.deepEqual(decoded,{layout,paint});assert.equal(JSON.stringify(decoded.layout),JSON.stringify(layout));assert.equal(JSON.stringify(decoded.paint),JSON.stringify(paint));
 assert.equal(packed[1].filter(x=>x==='宋体').length,1);
 const source=compactCssPlanSource(layout,paint),module={exports:null};new Function('module',source)(module);
 assert.deepEqual(module.exports,{layout,paint});
 assert.ok(source.length<JSON.stringify(layout).length+JSON.stringify(paint).length);
});
test('reject malformed compact values and preserve prototype-named own keys safely',()=>{
 assert.throws(()=>packCssPlans({x:-1},paint),/Invalid CSS plan number/);
 assert.throws(()=>decodeCssPlans([1,[],[-1,0]]),/string reference/);
 assert.throws(()=>decodeCssPlans([1,['x'],[[1,0,true,0,false],0]]),/Duplicate/);
 const a=JSON.parse('{"__proto__":{"x":1},"constructor":null}');
 const result=decodeCssPlans(packCssPlans(a,paint)).layout;
 assert.equal(Object.getPrototypeOf(result),Object.prototype);assert.deepEqual(result,a);assert.equal(result.x,undefined);
});

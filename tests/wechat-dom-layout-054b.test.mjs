import test from 'node:test';
import assert from 'node:assert/strict';
import {createLayoutSnapshot} from '../platforms/wechat/ui-layout/dom-layout.mjs';
function mock(){
 const records=new Map();let seq=0;const log=[];
 return {log,reset(){records.clear();log.push(['reset']);},createNode(){records.set(++seq,{});return seq;},append(p,c){records.get(c).parent=p;},setStyle(h,k,v){records.get(h)[k]=v;log.push([k,v]);},calculate(){},rect(h){return records.get(h).parent?{x:3,y:4,width:10,height:20}:{x:5,y:6,width:100,height:100};}};
}
const el=()=>({childNodes:[]});
test('root-relative geometry, zero length and definite containing width',()=>{
 const a=el(),b=el(),m=mock();
 const s=createLayoutSnapshot(m,{element:a,style:{display:'grid',width:'min(760px, 94%)'},children:[{element:b,style:{'min-width':'0'}}]},{width:800,height:390});
 assert.deepEqual(s.rect(b),{x:8,y:10,width:10,height:20});
 assert.ok(m.log.some(x=>x[0]==='width'&&x[1]==='752px'));
 assert.ok(m.log.some(x=>x[0]==='min-width'&&x[1]==='0px'));
 assert.deepEqual(m.log.at(-1),['reset']);
});
test('hidden subtree never sends unsupported descendant styles to backend',()=>{
 const a=el(),b=el(),c=el(),m=mock();
 const s=createLayoutSnapshot(m,{element:a,style:{display:'block'},children:[{element:b,style:{display:'none'},children:[{element:c,style:{order:'2'}}]}]},{width:800,height:390});
 assert.equal(s.nodeCount,3);assert.deepEqual(s.rect(c),{x:0,y:0,width:0,height:0});
});
test('unsupported style, direct text, and unresolved expression fail closed and reset',()=>{
 for(const [style,element] of [[{order:'2.5'},el()],[{width:'calc(100% - 1em)'},el()],[{}, {childNodes:[{nodeType:3,textContent:'text'}]}]]){
 const m=mock();assert.throws(()=>createLayoutSnapshot(m,{element,style},{width:800,height:390}));assert.deepEqual(m.log.at(-1),['reset']);
 }
});
test('repeated element and invalid viewport are rejected',()=>{
 const a=el(),m=mock();assert.throws(()=>createLayoutSnapshot(m,{element:a,children:[{element:a}]},{width:800,height:390}),/Invalid/);
 assert.throws(()=>createLayoutSnapshot(m,{element:a},{width:NaN,height:390}),/viewport/);
});

test('flex and grid order uses stable insertion without changing DOM identity',()=>{
 for(const display of ['flex','grid']){
  const root=el(),a=el(),b=el(),c=el(),d=el(),m=mock();
  const kids=[{element:a,style:{order:'2',width:'11px'}},{element:b,style:{order:'-1',width:'22px'}},{element:c,style:{order:'2',width:'33px'}},{element:d,style:{width:'44px'}}];
  const s=createLayoutSnapshot(m,{element:root,style:{display},children:kids},{width:800,height:390});
  assert.deepEqual(m.log.filter(x=>x[0]==='width').map(x=>x[1]),['22px','44px','11px','33px']);
  assert.deepEqual(kids.map(x=>x.element),[a,b,c,d]);
  assert.equal(s.nodeCount,5);for(const child of kids)assert.equal(s.rect(child.element).width,10);
 }
});
test('block flow ignores valid CSS order',()=>{
 const a=el(),b=el(),c=el(),m=mock();
 createLayoutSnapshot(m,{element:a,style:{display:'block'},children:[{element:b,style:{order:'2',width:'11px'}},{element:c,style:{order:'-1',width:'22px'}}]},{width:800,height:390});
 assert.deepEqual(m.log.filter(x=>x[0]==='width').map(x=>x[1]),['11px','22px']);
});

test('absolute text button preserves fixed height and measures intrinsic width',()=>{
 const root=el(),button={localName:'button',id:'mobile-interact-btn',childNodes:[{nodeType:3,textContent:'交互'}],children:[],getAttribute(){return null;}},m=mock();
 createLayoutSnapshot(m,{element:root,style:{display:'block',width:'844px',height:'390px'},children:[{
  element:button,style:{display:'block',position:'absolute',left:'50%',bottom:'18px',width:'auto',height:'36px','padding-left':'18px','padding-right':'18px','border-left-width':'1.8px','border-right-width':'1.8px'},
  textStyle:{'white-space':'nowrap'},children:[]
 }]},{width:844,height:390},{measureSingleLine:()=>({width:22,height:15})});
 assert.ok(m.log.some(x=>x[0]==='width'&&x[1]==='22px'),'absolute auto width must use measured text width');
 assert.ok(m.log.some(x=>x[0]==='height'&&x[1]==='36px'),'authored fixed button height must be preserved');
 assert.ok(m.log.some(x=>x[0]==='position'&&x[1]==='absolute'));
});


test('absolute child min/max percentages resolve against a definite fixed root',()=>{
 const root=el(),joystick=el(),m=mock();
 createLayoutSnapshot(m,{element:root,style:{display:'block',position:'fixed',left:'0px',top:'0px',width:'844px',height:'390px'},children:[
  {element:joystick,style:{display:'block',position:'absolute',width:'min(42%, 340px)',height:'min(62%, 275px)'}}
 ]},{width:844,height:390});
 assert.ok(m.log.some(x=>x[0]==='width'&&x[1]==='340px'),'42% of 844px is capped at 340px');
 assert.ok(m.log.some(x=>x[0]==='height'&&x[1]==='241.8px'),'62% of 390px resolves to 241.8px');
});


test('absolute descendants use the nearest positioned ancestor content box through static wrappers',()=>{
 const root=el(),fan=el(),wrapper=el(),svg={...el(),namespaceURI:'http://www.w3.org/2000/svg',localName:'svg'},m=mock();
 createLayoutSnapshot(m,{element:root,style:{display:'block',position:'fixed',left:'0px',top:'0px',width:'844px',height:'390px'},children:[
  {element:fan,style:{display:'flex',position:'relative',width:'60px',height:'60px'},children:[
   {element:wrapper,style:{display:'block'},children:[
    {element:svg,style:{display:'block',position:'absolute',width:'calc(100% + 8px)',height:'calc(100% + 8px)'}}
   ]}
  ]}
 ]},{width:844,height:390});
 assert.ok(m.log.some(x=>x[0]==='width'&&x[1]==='68px'),'SVG width uses the nearest positioned 60px ancestor');
 assert.ok(m.log.some(x=>x[0]==='height'&&x[1]==='68px'),'SVG height uses the nearest positioned 60px ancestor');
});

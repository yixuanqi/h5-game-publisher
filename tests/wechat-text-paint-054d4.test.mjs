import test from 'node:test';
import assert from 'node:assert/strict';
import {buildBoxPaintList,replayBoxPaint} from '../platforms/wechat/ui-paint/box-paint.mjs';
const rect={x:10,y:20,width:100,height:32},snap={rect:()=>rect};
const leaf=(style={},textStyle={},paintStyle={})=>({element:{localName:'div',childNodes:[{nodeType:3,textContent:'灰钟 '},{nodeType:3,textContent:'AV'}]},style:{display:'block','padding-top':'4px','padding-bottom':'4px','padding-left':'6px','padding-right':'6px',...style},textStyle:{'white-space':'nowrap',color:'#abc',...textStyle},paintStyle,children:[]});
const run={text:'灰钟 AV',font:'400 16px serif',lang:'en',letterSpacing:1,width:60,height:24,baseline:18};
const build=n=>buildBoxPaintList(n,snap,{textRunOf:()=>run});
test('text uses layout content edges, baseline and all three alignments',()=>{
 for(const [align,x] of [['left',16],['center',30],['right',44]]){
  const c=build(leaf({}, {'text-align':align})).commands[0];
  assert.deepEqual(c,{op:'text',text:run.text,font:run.font,lang:'en',letterSpacing:1,x,y:42,color:'#abc'});
 }
});
test('text paints after background and remains inside transform and opacity group',()=>{
 const n=leaf({}, {},{background:'#123',opacity:'.5',transform:'translateX(2px)'});
 const list=buildBoxPaintList(n,snap,{stacking:true,crossAncestor:true,textRunOf:()=>run});
 assert.equal(list.commands[0].op,'group');
 assert.deepEqual(list.commands[0].commands.map(c=>c.op),['fill','text']);
 assert.equal(list.commands[0].matrix[4],2);
});
test('missing metrics, wrapping, mixed markup and unstyled native button are rejected',()=>{
 assert.throws(()=>buildBoxPaintList(leaf(),snap),/Unsupported text paint/);
 assert.throws(()=>buildBoxPaintList(leaf(),snap,{textRunOf:()=>({...run,width:120})}),/Unsupported text content box/);
 const mixed=leaf();mixed.element.childNodes.push({nodeType:1});assert.throws(()=>build(mixed),/Unsupported mixed/);
 const button=leaf();button.element.localName='button';assert.throws(()=>build(button),/Unsupported replaced/);
 button.paintStyle.appearance='none';assert.equal(build(button).commands[0].op,'text');
 assert.throws(()=>build(leaf({}, {'text-shadow':'1px 2px -3px #000'})),/Invalid text shadow/);
});
test('Canvas replays complete shaped text run with spacing and restores state',()=>{
 let depth=0;const calls=[];
 const ctx={save(){depth++},restore(){depth--},letterSpacing:'0px',fontKerning:'auto',lang:'en',fillText(...args){calls.push([...args,this.textBaseline,this.letterSpacing]);}};
 const list=build(leaf());
 replayBoxPaint(ctx,list);assert.equal(depth,0);assert.deepEqual(calls,[[run.text,16,42,'alphabetic','1px']]);
 delete ctx.letterSpacing;assert.throws(()=>replayBoxPaint(ctx,list),/Unsupported Canvas letter spacing/);assert.equal(depth,0);
});

test('CSS auto kerning maps to normal Canvas kerning, preserving authored none and explicit normal',()=>{
 const calls=[];let depth=0;
 const ctx={save(){depth++},restore(){depth--},letterSpacing:'0px',fontKerning:'auto',fillText(){calls.push(this.fontKerning)}};
 const cmd=build(leaf()).commands[0];
 for(const kerning of [undefined,'auto','normal','none'])replayBoxPaint(ctx,{schema:1,commands:[{...cmd,kerning}]});
 assert.deepEqual(calls,['normal','normal','normal','none']);assert.equal(depth,0);
});

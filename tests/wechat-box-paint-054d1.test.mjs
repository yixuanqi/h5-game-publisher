import test from 'node:test';
import assert from 'node:assert/strict';
import {buildBoxPaintList,replayBoxPaint,transformMatrix} from '../platforms/wechat/ui-paint/box-paint.mjs';
const el=()=>({localName:'div',childNodes:[]});
const rect={x:0,y:0,width:100,height:50};
const snap={rect:()=>rect};
test('paint commands preserve parent fill, clip scope and child order',()=>{
 const tree={element:el(),paintStyle:{background:'#123','border-radius':'40px','overflow-x':'hidden','overflow-y':'hidden'},children:[{element:el(),paintStyle:{'background-color':'rgba(0, 0, 0, 0.5)'}},{element:el(),style:{display:'none'},paintStyle:{background:'unsupported'}}]};
 const list=buildBoxPaintList(tree,snap);
 assert.deepEqual(list.commands.map(c=>c.op),['fill','pushClip','fill','popClip']);
 assert.equal(list.commands[0].radius,25);
 assert.equal(list.commands[2].color,'rgba(0, 0, 0, 0.5)');
});
test('unknown effects, text and unsupported stacking cannot produce a successful plan',()=>{
 for(const n of [{paintStyle:{background:'linear-gradient(red,blue)'}},{paintStyle:{opacity:'0.5'}},{paintStyle:{'box-shadow':'1px 1px black'}},{style:{position:'absolute'}},{paintStyle:{'overflow-x':'hidden'}},{element:{localName:'div',childNodes:[{nodeType:3,textContent:'hi'}]}}])
  assert.throws(()=>buildBoxPaintList({element:el(),...n},snap),/Unsupported/);
});
test('replay balances saved canvas state on success and failure',()=>{
 let depth=0;const calls=[];
 const ctx={save(){depth++;},restore(){depth--;},beginPath(){},rect(){},clip(){calls.push('clip');},fill(){calls.push('fill');}};
 const list={schema:1,commands:[{op:'pushClip',rect,radius:0},{op:'fill',rect,radius:0,color:'#abc'},{op:'popClip'}]};
 replayBoxPaint(ctx,list);assert.equal(depth,0);assert.deepEqual(calls,['clip','fill']);
 assert.throws(()=>replayBoxPaint(ctx,{schema:1,commands:[list.commands[0],{op:'unknown'}]}),/Unsupported/);assert.equal(depth,0);
 assert.throws(()=>replayBoxPaint(ctx,{schema:1,commands:[list.commands[0]]}),/Unbalanced/);assert.equal(depth,0);
});

test('authored mobile buttons may paint nested text children',()=>{
 const root={localName:'div',childNodes:[],children:[],getAttribute(){return null;}};
 const button={localName:'button',childNodes:[],children:[],getAttribute(){return null;}};
 const label={localName:'span',childNodes:[{nodeType:3,textContent:'攻击'}],children:[],getAttribute(){return null;}};
 const tree={element:root,style:{display:'block',position:'relative',width:'320px',height:'180px'},
  textStyle:{},paintStyle:{'z-index':'0'},children:[{element:button,style:{display:'flex',position:'absolute',left:'10px',top:'10px',width:'64px',height:'64px','border-bottom-width':'1px'},
   textStyle:{'font-family':'serif'},paintStyle:{background:'#333333','border-radius':'12px','border-bottom-style':'solid','border-bottom-color':'#fde047',appearance:'none','z-index':'1'},
   children:[{element:label,style:{display:'block'},textStyle:{'font-family':'serif'},paintStyle:{},children:[]}]}]};
 const snapshot={rect(el){return el===root?{x:0,y:0,width:320,height:180}:el===button?{x:10,y:10,width:64,height:64}:{x:28,y:34,width:28,height:16};}};
 const list=buildBoxPaintList(tree,snapshot,{stacking:true,crossAncestor:true,staticViewport:{x:0,y:0,width:320,height:180},
  textRunOf:el=>el===label?{text:'攻击',font:'16px serif',lang:'zh-CN',letterSpacing:0,width:28,height:16,baseline:12}:null});
 assert.ok(list.commands.length>0);
});
test('canvas placeholders preserve their CSS box without requiring a raster source',()=>{
 const element={localName:'canvas',childNodes:[],children:[],getAttribute(){return null;}};
 const tree={element,style:{display:'block',width:'100px',height:'40px'},textStyle:{},paintStyle:{background:'#101820'},children:[],canvasPlaceholder:true};
 const snapshot={rect(){return {x:4,y:5,width:100,height:40};}};
 const list=buildBoxPaintList(tree,snapshot);
 assert.ok(list.commands.some(c=>c.op==='fill'));
});

test('CSS border-radius shorthand and percentage circles map to bounded paint radii',()=>{
 const make=value=>buildBoxPaintList({element:el(),style:{display:'block'},paintStyle:{background:'#123','border-radius':value},children:[]},snap);
 assert.equal(make('3px 3px 5px 5px').commands[0].radius,5);
 assert.equal(make('50%').commands[0].radius,25);
});

test('inset shadows are painted over the background and replay within the box clip',()=>{
 const tree={element:el(),style:{display:'block'},paintStyle:{background:'#123','box-shadow':'inset 0px 2px 4px rgba(0,0,0,0.5)'},children:[]};
 const list=buildBoxPaintList(tree,snap);
 assert.deepEqual(list.commands.map(c=>c.op),['fill','insetShadow']);
 let depth=0,clips=0,fills=0;
 const ctx={globalAlpha:1,shadowBlur:0,shadowColor:'transparent',shadowOffsetX:0,shadowOffsetY:0,
  getTransform(){return {a:1,b:0,c:0,d:1,e:0,f:0};},
  save(){depth++;},restore(){depth--;},beginPath(){},rect(){},clip(){clips++;},moveTo(){},lineTo(){},arcTo(){},closePath(){},fill(){fills++;}};
 replayBoxPaint(ctx,list);
 assert.equal(depth,0);assert.equal(clips,1);assert.equal(fills,2);
});

test('transformed box shadows scale blur and offsets with the Canvas matrix',()=>{
 let observed=null;
 const ctx={globalAlpha:1,shadowBlur:0,shadowColor:'transparent',shadowOffsetX:0,shadowOffsetY:0,
  save(){},restore(){},getTransform(){return {a:2,b:0,c:0,d:2,e:0,f:0};},
  beginPath(){},rect(){},clip(){},moveTo(){},lineTo(){},arcTo(){},closePath(){},
  fill(){observed={blur:this.shadowBlur,offsetY:this.shadowOffsetY};}};
 const rect={x:0,y:0,width:100,height:50};
 replayBoxPaint(ctx,{schema:1,commands:[{op:'shadow',rect,radius:0,shadow:{dx:2,dy:3,blur:4,spread:0,
  caster:{x:0,y:0,width:100,height:50},casterRadius:0,color:'#000'}}]});
 assert.equal(observed.blur,8);
 assert.equal(observed.offsetY,6);
});

test('transformed text shadows scale blur and offsets using the Canvas matrix',()=>{
 const observed=[];
 const ctx={globalAlpha:1,shadowBlur:0,shadowColor:'transparent',shadowOffsetX:0,shadowOffsetY:0,canvas:{width:320,height:180},
  save(){},restore(){},getTransform(){return {a:2,b:0,c:0,d:2,e:0,f:0};},
  measureText(){return {actualBoundingBoxRight:10};},fillText(text,x,y){observed.push({text,x,y,blur:this.shadowBlur,offsetY:this.shadowOffsetY,color:this.shadowColor});}};
 replayBoxPaint(ctx,{schema:1,commands:[{op:'text',text:'A',font:'16px serif',lang:'en',x:10,y:20,letterSpacing:0,color:'#fff',shadows:[{dx:1,dy:2,blur:3,color:'#000'}]}]});
 assert.equal(observed[0].blur,6);
 assert.equal(observed[0].offsetY,4);
});


test('CSS numeric calc products resolve in transform matrices',()=>{
 const matrix=transformMatrix('scale(calc(0.90 * 0.48))',{x:0,y:0,width:100,height:100});
 assert.ok(Math.abs(matrix[0]-0.432)<1e-12);
 assert.ok(Math.abs(matrix[3]-0.432)<1e-12);
});


test('fractional CSS border widths remain fractional in Canvas paint geometry',()=>{
 const style={display:'block','border-top-width':'1.8px','border-right-width':'1.8px','border-bottom-width':'1.8px','border-left-width':'1.8px'};
 const paintStyle={};
 for(const side of ['top','right','bottom','left']){
  paintStyle['border-'+side+'-style']='solid';
  paintStyle['border-'+side+'-color']='#d8cfb8';
 }
 const list=buildBoxPaintList({element:el(),style,paintStyle,children:[]},snap);
 const ring=list.commands.find(c=>c.op==='ring');
 assert.ok(ring,'uniform fractional borders use the ring painter');
 assert.equal(ring.inner.x,1.8);assert.equal(ring.inner.y,1.8);
 assert.ok(Math.abs(ring.inner.width-96.4)<1e-9);
 assert.ok(Math.abs(ring.inner.height-46.4)<1e-9);
});


test('dashed and dotted rounded borders replay as Canvas strokes',()=>{
 for(const style of ['dashed','dotted']){
  const styleMap={};
  for(const side of ['top','right','bottom','left']){
   styleMap['border-'+side+'-style']=style;
   styleMap['border-'+side+'-color']='#d8cfb8';
  }
  const tree={element:el(),style:{display:'block','border-top-width':'1px','border-right-width':'1px','border-bottom-width':'1px','border-left-width':'1px'},paintStyle:{background:'transparent','border-radius':'50%',...styleMap},children:[]};
  const list=buildBoxPaintList(tree,snap);
  const ring=list.commands.find(c=>c.op==='ring');
  assert.equal(ring.style,style);
  let strokes=0,dashes=[];
  const ctx={save(){},restore(){},beginPath(){},moveTo(){},lineTo(){},arcTo(){},closePath(){},fill(){},stroke(){strokes++;},setLineDash(v){dashes=v;}};
  replayBoxPaint(ctx,list);
  assert.equal(strokes,1);
  assert.ok(dashes.length>0);
 }
});


test('2D-compatible translate3d and translateZ transforms are supported',()=>{
 assert.deepEqual(transformMatrix('translate3d(12px, 8px, 0px)',{x:0,y:0,width:100,height:100},'0 0'),[1,0,0,1,12,8]);
 assert.deepEqual(transformMatrix('translateZ(0)',{x:0,y:0,width:100,height:100},'0 0'),[1,0,0,1,0,0]);
 assert.throws(()=>transformMatrix('translate3d(12px, 8px, 1px)',{x:0,y:0,width:100,height:100}),/Unsupported nonzero translate3d z/);
});


test('DOM canvas placeholders draw their live native bridge surface',()=>{
 const canvas={...el(),localName:'canvas'};
 const tree={element:canvas,style:{display:'block'},paintStyle:{},canvasPlaceholder:true,children:[]};
 const list=buildBoxPaintList(tree,snap);
 const command=list.commands.find(c=>c.op==='canvas');
 assert.equal(command.sourceNode,canvas);
 const source={width:16,height:8};let draws=0;
 const ctx={save(){},restore(){},beginPath(){},rect(){},moveTo(){},lineTo(){},arcTo(){},closePath(){},clip(){},drawImage(image,...args){assert.equal(image,source);draws++;}};
 replayBoxPaint(ctx,list,{canvasSourceOf:node=>node===canvas?source:null});
 assert.equal(draws,1);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {buildBoxPaintList,replayBoxPaint} from '../platforms/wechat/ui-paint/box-paint.mjs';
const R={x:0,y:0,width:100,height:80},opts={stacking:true,crossAncestor:true,staticViewport:R};
const n=(style={},paintStyle={},children=[],tag='div',text='')=>({element:{localName:tag,childNodes:text?[{nodeType:3,textContent:text}]:[]},style,paintStyle,children});
const snapshot=(pairs)=>({rect:el=>pairs.get(el)??R});
const root=children=>n({position:'absolute'},{'z-index':'30','overflow-x':'hidden','overflow-y':'hidden'},children);
test('viewport fixed background accepts only equivalent root clipping',()=>{
 const fixed=n({position:'fixed'},{background:'#123'});
 const tree=root([fixed]),snap=snapshot(new Map());
 assert.ok(buildBoxPaintList(tree,snap,opts).commands.some(c=>c.color==='#123'));
 assert.throws(()=>buildBoxPaintList(tree,snap,{stacking:true,crossAncestor:true}),/fixed paint/);
 assert.throws(()=>buildBoxPaintList(tree,snapshot(new Map([[fixed.element,{...R,width:90}]])),opts),/fixed paint/);
 tree.paintStyle['border-radius']='4px';assert.throws(()=>buildBoxPaintList(tree,snap,opts),/fixed paint/);
 delete tree.paintStyle['border-radius'];fixed.fixedAncestorOutsideTree=true;
 assert.throws(()=>buildBoxPaintList(tree,snap,opts),/fixed paint/);
});
test('author-painted buttons use centered line and rounded bottom border without changing source',()=>{
 const button=n({position:'relative','padding-top':'8px','padding-bottom':'8px','padding-left':'10px','border-bottom-width':'1px'},{background:'#123','border-radius':'3px','border-bottom-style':'solid','border-bottom-color':'#abc'},[],'button','Start');
 button.textStyle={'font-family':'serif','text-align':'left',color:'#fff'};
 const run={text:'Start',font:'400 14px serif',lang:'en',letterSpacing:0,width:30,height:18,baseline:13};
 const tree=root([button]),snap=snapshot(new Map([[button.element,{x:0,y:0,width:100,height:36}]]));
 const list=buildBoxPaintList(tree,snap,{...opts,textRunOf:()=>run});
 const text=list.commands.find(c=>c.op==='text'),ring=list.commands.find(c=>c.op==='bottomRing');
 assert.equal(text.x,10);assert.equal(text.y,21.5);assert.equal(ring.inner.height,35);
 assert.equal(button.paintStyle.appearance,undefined);
 let depth=0,ellipses=0;
 const ctx={save(){depth++},restore(){depth--},beginPath(){},rect(){},moveTo(){},lineTo(){},arcTo(){},ellipse(){ellipses++},closePath(){},clip(){},fill(){},fillText(){}};
 replayBoxPaint(ctx,list);assert.equal(depth,0);assert.equal(ellipses,4);
 assert.throws(()=>buildBoxPaintList(tree,snap,{stacking:true,crossAncestor:true,textRunOf:()=>run}),/control paint/);
});
test('static auto overflow can be clipped only when all children fit',()=>{
 const child=n({},{background:'#abc'}),scroll=n({}, {'overflow-y':'auto'},[child]),tree=root([scroll]);
 const snap=snapshot(new Map([[scroll.element,{x:0,y:0,width:100,height:50}],[child.element,{x:0,y:0,width:90,height:40}]]));
 assert.ok(buildBoxPaintList(tree,snap,opts).commands.some(c=>c.op==='pushClip'&&c.rect.height===50));
 assert.throws(()=>buildBoxPaintList(tree,snapshot(new Map([[scroll.element,{x:0,y:0,width:100,height:50}]])),opts),/scrolling paint/);
});

// Layout rectangles captured from the actual failed title audit (both
// viewport cases), not browser oracle coordinates. Reproduce nested nav,
// settled transform, hidden save drawer and four authored menu rows.
test('settled original title navigation fits its static scroll container at both measured sizes',()=>{
 for(const [x,y,width] of [[453.6775245666504,120.5,339.6149597167969],[346.29289627075195,105.5,255.25588989257812]]){
  const hidden=n({display:'none'}, {},[n({position:'absolute'})]);
  const buttons=Array.from({length:4},()=>n({position:'relative'},{background:'#123'}));
  const nav=n({display:'flex'},{opacity:'1',transform:'translateY(0)'},[hidden,...buttons]);
  const scroll=n({display:'flex'},{'overflow-y':'auto'},[nav,n({display:'none'}, {},[n({position:'fixed'})])]);
  const rect={x,y,width,height:156};
  const pairs=new Map([[scroll.element,rect],[nav.element,rect],...buttons.map((b,i)=>[b.element,{x,y:y+i*40,width,height:36}])]);
  const tree=root([scroll]);
  const list=buildBoxPaintList(tree,snapshot(pairs),opts);
  assert.ok(list.commands.some(c=>c.op==='pushClip'&&c.rect.height===156));
  nav.paintStyle.transform='translateY(0px) scale(1)';
  assert.ok(buildBoxPaintList(tree,snapshot(pairs),opts).commands.length);
  nav.paintStyle.transform='translateY(1px)';
  assert.throws(()=>buildBoxPaintList(tree,snapshot(pairs),opts),/scrolling paint/);
 }
});

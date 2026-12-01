import test from 'node:test';
import assert from 'node:assert/strict';
import {svgPathCommands,buildSvgPaintCommand,replaySvgPaint} from '../platforms/wechat/ui-paint/svg-paint.mjs';
import {buildBoxPaintList,replayBoxPaint} from '../platforms/wechat/ui-paint/box-paint.mjs';
const e=(localName,a={},children=[])=>({localName,namespaceURI:'http://www.w3.org/2000/svg',attributes:Object.keys(a).map(name=>({name})),getAttribute:k=>a[k]??null,children,childNodes:children});
const r={x:10,y:20,width:100,height:100};
test('authored absolute SVG paths retain subpaths, quadratic control and arc conversion',()=>{
 assert.deepEqual(svgPathCommands('M 0 0 Q 10 20 20 0 H 30 V 10 Z M 1 2 L 3 4'),[['M',0,0],['Q',10,20,20,0],['L',30,0],['L',30,10],['Z'],['M',1,2],['L',3,4]]);
 const a=svgPathCommands('M 0 0 A 10 10 0 0 1 20 0')[1];assert.equal(a[0],'E');assert.ok(Math.abs(a[1]-10)<1e-8&&Math.abs(a[2])<1e-8&&Math.abs(a[7]-Math.PI*2)<1e-8);
 assert.deepEqual(svgPathCommands('M 0 0 C 1 2 3 4 5 6'),[['M',0,0],['C',1,2,3,4,5,6]]);
  assert.deepEqual(svgPathCommands('M10 24 C10 14,15 9,25 11 C25 21,20 26,10 24 Z'),[['M',10,24],['C',10,14,15,9,25,11],['C',25,21,20,26,10,24],['Z']]);
});
test('object bounding box radial stops, meet viewport, dash and opacity',()=>{
 const grad=e('radialgradient',{id:'g',cx:'50%',cy:'54%',r:'50%'},[e('stop',{offset:'0%','stop-color':'#f59e0b','stop-opacity':'.42'}),e('stop',{offset:'100%','stop-color':'#000','stop-opacity':'0'})]);
 const svg=e('svg',{viewBox:'0 0 100 50'},[e('defs',{},[grad]),e('ellipse',{cx:'50',cy:'25',rx:'20',ry:'10',fill:'url(#g)'}),e('path',{d:'M 0 0 L 30 30',fill:'none',stroke:'#abc','stroke-width':'1.3','stroke-dasharray':'4 4',opacity:'.5'})]);
 const c=buildSvgPaintCommand(svg,r);assert.deepEqual(c.matrix,[1,0,0,1,10,45]);assert.equal(c.shapes.length,2);
 assert.deepEqual(c.shapes[0].fill.bounds,{x:30,y:15,width:40,height:20});assert.equal(c.shapes[0].fill.gradient.stops[0].color,'rgba(245,158,11,0.42)');
 assert.deepEqual(c.shapes[1].dash,[4,4]);assert.equal(c.shapes[1].opacity,.5);
});
test('unsupported SVG attributes, unresolved resources and combined group opacity fail closed',()=>{
 for(const shape of [e('circle',{r:'2',transform:'translate(1)'}),e('circle',{r:'2',fill:'url(#missing)'}),e('circle',{r:'2',fill:'#fff',stroke:'#000',opacity:'.5'})])assert.throws(()=>buildSvgPaintCommand(e('svg',{viewBox:'0 0 100 50'},[shape]),r),/Unsupported SVG/);
});
test('SVG vector command uses outer box snapshot, not HTML descendants, and replays via explicit adapter',()=>{
 const svg=e('svg',{viewBox:'0 0 100 50'},[e('circle',{r:'2',cx:'5',cy:'5',fill:'#abc'})]),tree={element:svg,children:[{element:svg.children[0]}]};
 const snap={rect(el){assert.equal(el,svg);return r;}};
 const list=buildBoxPaintList(tree,snap,{svgCommandOf:buildSvgPaintCommand});assert.equal(list.commands.length,1);
 let depth=0,filled=0;
 const ctx={globalAlpha:1,save(){depth++;},restore(){depth--;},beginPath(){},rect(){},clip(){},transform(){},ellipse(){},closePath(){},fill(){filled++;}};
 replayBoxPaint(ctx,list,{replaySvg:replaySvgPaint});assert.equal(depth,0);assert.equal(filled,1);
 assert.throws(()=>replayBoxPaint(ctx,list),/Unsupported SVG replay/);assert.equal(depth,0);
});

test('SVG paint resolves presentation properties from the live CSS cascade',()=>{
 const root=e('svg',{viewBox:'0 0 24 24'},[e('circle',{cx:'12',cy:'12',r:'8',class:'charge'})]);
 const cmd=buildSvgPaintCommand(root,{x:0,y:0,width:24,height:24},{styleOf:()=>({fill:'none',stroke:'#fde047','stroke-width':'2px','stroke-dasharray':'4 2','stroke-dashoffset':'1px',opacity:'0.8'})});
 assert.equal(cmd.shapes[0].stroke,'rgba(253,224,71,1)');
 assert.equal(cmd.shapes[0].width,2);
 assert.deepEqual(cmd.shapes[0].dash,[4,2]);
 assert.equal(cmd.shapes[0].dashOffset,1);
});

test('SVG polygon primitives preserve their points and bounds',()=>{
 const polygon=e('polygon',{points:'14,2 25,8.5 25,19.5 14,26 3,19.5 3,8.5',fill:'#fde047'});
 const cmd=buildSvgPaintCommand(e('svg',{viewBox:'0 0 28 28'},[polygon]),{x:0,y:0,width:28,height:28});
 assert.deepEqual(cmd.shapes[0].path,[['M',14,2],['L',25,8.5],['L',25,19.5],['L',14,26],['L',3,19.5],['L',3,8.5],['Z']]);
 assert.equal(cmd.shapes[0].fill.color,'rgba(253,224,71,1)');
});

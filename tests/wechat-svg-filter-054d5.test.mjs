import test from 'node:test';
import assert from 'node:assert/strict';
import {parseSvgFilter,blurAlpha,buildSvgPaintCommand,replaySvgPaint} from '../platforms/wechat/ui-paint/svg-paint.mjs';
import {buildBoxPaintList,replayBoxPaint} from '../platforms/wechat/ui-paint/box-paint.mjs';
test('authored CSS drop shadow uses standard deviation and resolves color alpha',()=>{
 assert.deepEqual(parseSvgFilter('drop-shadow(0 0 18px rgba(245, 158, 11, 0.28))'),{dx:0,dy:0,sigma:18,color:'rgba(245,158,11,0.28)'});
 assert.deepEqual(parseSvgFilter('drop-shadow(#abc -2px 4px)'),{dx:-2,dy:4,sigma:0,color:'rgba(170,187,204,1)'});
 assert.equal(parseSvgFilter('none'),null);
 for(const s of ['blur(2px)','drop-shadow(0 0 -1px #abc)','drop-shadow(0 0 2px #abc) blur(2px)','drop-shadow(0 0 2px 3px #abc)'])assert.throws(()=>parseSvgFilter(s),/SVG/);
});
test('separable Gaussian normalizes a centered impulse, is symmetric and does not wrap edges',()=>{
 const a=new Float32Array(81);a[40]=255;const b=blurAlpha(a,9,9,1);
 assert.ok(b[40]>b[39]&&b[39]>b[38]);
 assert.ok(Math.abs(b[39]-b[41])<1e-6&&Math.abs(b[31]-b[49])<1e-6);
 assert.ok(Math.abs(b.reduce((s,v)=>s+v,0)-255)<1e-4);
 assert.deepEqual(blurAlpha(a,9,9,0),a);
 const edge=new Float32Array(81);edge[0]=255;const c=blurAlpha(edge,9,9,1);
 assert.equal(c[8],0);assert.equal(c[72],0);assert.ok(c.reduce((s,v)=>s+v,0)<255);
 assert.throws(()=>blurAlpha(a,9,8,1),/buffer/);
});
const e=(localName,a={},children=[])=>({localName,namespaceURI:'http://www.w3.org/2000/svg',attributes:Object.keys(a).map(name=>({name})),getAttribute:k=>a[k]??null,children,childNodes:children});
const svg=e('svg',{viewBox:'0 0 100 50'},[e('circle',{r:'5',cx:'20',cy:'20',fill:'#abc'})]);
const r={x:10,y:20,width:100,height:50};
test('box paint forwards filter through vector adapter and rejects non-SVG effect',()=>{
 const list=buildBoxPaintList({element:svg,paintStyle:{filter:'drop-shadow(0 0 2px #abc)'}},{rect:()=>r},{svgCommandOf:buildSvgPaintCommand});
 assert.equal(list.commands[0].filter.sigma,2);
 assert.throws(()=>buildBoxPaintList({element:{localName:'div',childNodes:[]},paintStyle:{filter:'blur(2px)'}},{rect:()=>r}),/non-SVG/);
});
test('filtered replay rasterizes source once, composites glow plus source once, and restores caller',()=>{
 const log=[];let depth=0,n=0;
 const makeContext=(canvas,id)=>({canvas,globalAlpha:1,save(){depth++},restore(){depth--},setTransform(){},clearRect(){},beginPath(){},rect(){},clip(){},transform(){},ellipse(){},closePath(){},fill(){log.push([id,'fill'])},getTransform(){return {a:1,b:0,c:0,d:1,e:0,f:0}},getImageData(x,y,w,h){const data=new Uint8ClampedArray(w*h*4);data[3]=255;return {data}},createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData(){log.push([id,'tint'])},drawImage(surface,x,y){log.push([id,'draw',surface.id,x,y])}});
 const main=makeContext({id:'main'},'main'),createSurface=(w,h)=>{const surface={id:++n,width:w,height:h};const ctx=makeContext(surface,surface.id);surface.getContext=()=>ctx;return surface;};
 const cmd=buildSvgPaintCommand(svg,r,{filter:'drop-shadow(0 0 2px #abc)'});
 replayBoxPaint(main,{schema:1,commands:[cmd]},{replaySvg:replaySvgPaint,createSurface});
 assert.equal(depth,0);assert.equal(n,3);assert.equal(log.filter(x=>x[1]==='fill').length,1);
 assert.deepEqual(log.filter(x=>x[1]==='draw').map(x=>x.slice(0,3)),[[2,'draw',3],[2,'draw',1],['main','draw',2]]);
 assert.throws(()=>replaySvgPaint(main,cmd),/filter surface/);
 main.getTransform=()=>({a:2,b:0,c:0,d:2,e:0,f:0});
 assert.throws(()=>replaySvgPaint(main,cmd,{createSurface}),/filter transform/);assert.equal(depth,0);
});

test('standard canvas shadow composites the source and glow once; blur uses twice sigma',()=>{
 let id=0,depth=0;const log=[];
 const context=(canvas,label)=>({canvas,globalAlpha:1,shadowColor:'rgba(0,0,0,0)',shadowBlur:0,shadowOffsetX:0,shadowOffsetY:0,save(){depth++},restore(){depth--},setTransform(){},clearRect(){},beginPath(){},rect(){},clip(){},transform(){},ellipse(){},closePath(){},fill(){},getTransform(){return {a:1,b:0,c:0,d:1,e:0,f:0}},drawImage(surface,x,y){log.push([label,surface.id,x,y,this.shadowBlur,this.shadowColor,this.shadowOffsetX,this.shadowOffsetY])}});
 const main=context({id:'main'},'main'),createSurface=(w,h)=>{const surface={id:++id,width:w,height:h};const g=context(surface,id);surface.getContext=()=>g;return surface;};
 const c=buildSvgPaintCommand(svg,r,{filter:'drop-shadow(2px -3px 18px rgba(245,158,11,.28))'});
 replaySvgPaint(main,c,{createSurface});
 assert.equal(id,2);assert.equal(depth,0);
 assert.deepEqual(log[0],[2,1,0,0,36,'rgba(245,158,11,0.28)',2,-3]);
 assert.equal(log[1][0],'main');assert.equal(log[1][1],2);assert.equal(log[1][4],0);
});

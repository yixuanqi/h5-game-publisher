// V0.5.4d1 bounded, serializable box paint list. No browser box reads.
// All unsupported paint effects are rejected rather than silently discarded.
const finite=n=>Number.isFinite(n)&&Math.abs(n)<=1e6;
const paintProps=new Set('background background-color border-radius overflow-x overflow-y opacity z-index transform transform-origin visibility appearance filter box-shadow border-top-color border-right-color border-bottom-color border-left-color border-top-style border-right-style border-bottom-style border-left-style'.split(' '));
function color(v){
 v=String(v).trim().toLowerCase();
 if(v==='transparent')return 'rgba(0,0,0,0)';
 if(/^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(v))return v;
 const m=v.match(/^(rgb|rgba)\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*(\d*(?:\.\d+)?))?\s*\)$/);
 if(m&&m.slice(2,5).every(s=>Number(s)<=255)&&((m[1]==='rgb'&&m[5]===undefined)||(m[1]==='rgba'&&m[5]&&Number(m[5])<=1)))return v;
 throw Error('Unsupported paint color '+v);
}
// CSS legacy-sRGB gradients interpolate premultiplied RGBA; Canvas
// gradient implementations can interpolate straight RGBA instead. Preserve
// exact authored stops and insert bounded intermediate samples of the CSS
// curve only when both RGB and alpha change. Opaque and constant-RGB
// gradients retain their original native paths.
function rgbaComponents(value){
 const v=color(value);
 if(v.startsWith('#')){
  let h=v.slice(1);if(h.length===3||h.length===4)h=[...h].map(c=>c+c).join('');
  return [parseInt(h.slice(0,2),16),parseInt(h.slice(2,4),16),parseInt(h.slice(4,6),16),h.length===8?parseInt(h.slice(6,8),16)/255:1];
 }
 const a=v.match(/[\d.]+/g).map(Number);
 return [a[0],a[1],a[2],a.length===4?a[3]:1];
}
export function premultipliedGradientStops(stops){
 if(!Array.isArray(stops)||stops.length<2||stops.length>64)throw Error('Invalid gradient stops');
 const rgba=stops.map((s,i)=>{
  if(!finite(s.offset)||s.offset<0||s.offset>1||i&&s.offset<stops[i-1].offset)throw Error('Invalid gradient offset');
  return rgbaComponents(s.color);
 });
 const out=[];
 for(let i=0;i<stops.length-1;i++){
  const a=rgba[i],b=rgba[i+1],lo=stops[i].offset,hi=stops[i+1].offset;
  out.push({offset:lo,color:color(stops[i].color)});
  if(hi===lo||a[3]===b[3]||a.slice(0,3).every((v,k)=>v===b[k]))continue;
  for(let j=1;j<64;j++){
   const t=j/64,alpha=a[3]*(1-t)+b[3]*t;
   const rgb=a.slice(0,3).map((x,k)=>alpha?Math.max(0,Math.min(255,(x*a[3]*(1-t)+b[k]*b[3]*t)/alpha)):0);
   out.push({offset:lo+(hi-lo)*t,color:'rgba('+rgb.join(',')+','+alpha+')'});
  }
 }
 out.push({offset:stops.at(-1).offset,color:color(stops.at(-1).color)});
 return out;
}
function opaqueBackgroundLayer(c){
 if(c.op==='fill')return rgbaComponents(c.color)[3]===1;
 return c.gradient.stops.every(s=>rgbaComponents(s.color)[3]===1);
}
// CSS angle convention: 0deg points up, 90deg right. CSS gradient line
// spans the projection of the entire padding box onto that direction.
function splitLayers(value,space=false){
 const parts=[];let depth=0,start=0;
 for(let i=0;i<value.length;i++){
  const ch=value[i];if(ch==='(')depth++;if(ch===')')depth--;
  if(depth<0)throw Error('Invalid paint syntax');
  if(depth===0&&(space?/\s/.test(ch):ch===',')){
   const p=value.slice(start,i).trim();if(p)parts.push(p);else if(!space)throw Error('Empty paint layer');
   start=i+1;
  }
 }
 if(depth)throw Error('Invalid paint syntax');
 const tail=value.slice(start).trim();if(tail)parts.push(tail);else if(!space)throw Error('Empty paint layer');
 if(parts.length>64)throw Error('Too many paint layers');
 return parts;
}
function gradientStops(parts){
 if(parts.length<2||parts.length>64)throw Error('Unsupported gradient stops');
 const stops=parts.map(s=>{
  const p=s.match(/^(.*?)\s+([+-]?(?:\d+(?:\.\d+)?|\.\d+))%$/);
  return {color:color(p?p[1]:s),offset:p?Number(p[2])/100:null};
 });
 if(stops.some(s=>s.offset!==null&&(!finite(s.offset)||s.offset<0||s.offset>1)))throw Error('Unsupported gradient stop offset');
 stops[0].offset??=0;stops.at(-1).offset??=1;
 let last=0;
 for(let i=1;i<stops.length;i++)if(stops[i].offset!==null){
  stops[i].offset=Math.max(stops[last].offset,stops[i].offset);
  for(let j=last+1;j<i;j++)stops[j].offset=stops[last].offset+(stops[i].offset-stops[last].offset)*(j-last)/(i-last);
  last=i;
 }
 return stops;
}
export function linearGradient(value,r){
 const m=String(value).trim().match(/^linear-gradient\((.*)\)$/s);
 if(!m)throw Error('Unsupported linear gradient '+value);
 const parts=splitLayers(m[1]);
 let angle=180;
 const a=parts[0].match(/^([+-]?(?:\d+(?:\.\d+)?|\.\d+))deg$/);
 const directions={'to top':0,'to right':90,'to bottom':180,'to left':270};
 if(a){angle=Number(a[1]);parts.shift();}
 else if(Object.hasOwn(directions,parts[0]))angle=directions[parts.shift()];
 if(!finite(angle))throw Error('Invalid gradient angle');
 const stops=gradientStops(parts);
 const t=angle*Math.PI/180,dx=Math.sin(t),dy=-Math.cos(t);
 const half=(Math.abs(dx)*r.width+Math.abs(dy)*r.height)/2,cx=r.x+r.width/2,cy=r.y+r.height/2;
 return {x0:cx-dx*half,y0:cy-dy*half,x1:cx+dx*half,y1:cy+dy*half,stops};
}
export function radialGradient(value,r){
 const m=String(value).trim().match(/^radial-gradient\((.*)\)$/s);
 if(!m)throw Error('Unsupported radial gradient '+value);
 const parts=splitLayers(m[1]);let shape='ellipse',extent='farthest-corner',px=.5,py=.5,explicit=null;
 // Bounded shape/size/position grammar; default is ellipse farthest-corner.
 if(/^(?:ellipse|circle|closest-side|farthest-side|closest-corner|farthest-corner|at\b)/.test(parts[0])){
  const p=parts.shift(),pieces=p.split(/\s+at\s+|^at\s+/);
  if(pieces.length>2)throw Error('Unsupported radial position');
  const header=pieces[0].trim().split(/\s+/).filter(Boolean);
  if(['ellipse','circle'].includes(header[0]))shape=header.shift();
  if(header.length===1&&['closest-side','farthest-side','closest-corner','farthest-corner'].includes(header[0]))extent=header[0];
  else if(header.length){
   if(header.length!==(shape==='circle'?1:2)||header.some(v=>!/^(?:\d+(?:\.\d+)?|\.\d+)(px|%)$/.test(v))||shape==='circle'&&header[0].endsWith('%'))throw Error('Unsupported radial size');
   explicit=header;
  }
  if(pieces.length===2){
   const xy=pieces[1].trim().split(/\s+/);
   if(xy.length!==2||xy.some(v=>!/^(?:\d+(?:\.\d+)?|\.\d+)%$/.test(v)))throw Error('Unsupported radial center');
   [px,py]=xy.map(v=>parseFloat(v)/100);
   if(px>1||py>1)throw Error('Unsupported radial center');
  }
 }
 const x=r.width*px,y=r.height*py,dx=[x,r.width-x],dy=[y,r.height-y];
 const closest=extent.startsWith('closest'),corner=extent.endsWith('corner'),choose=closest?Math.min:Math.max;
 let rx,ry;
 if(explicit){const len=(v,b)=>parseFloat(v)*(v.endsWith('%')?b/100:1);rx=len(explicit[0],r.width);ry=shape==='circle'?rx:len(explicit[1],r.height);}
 else if(shape==='circle'){
  rx=ry=corner?choose(...dx.flatMap(a=>dy.map(b=>Math.hypot(a,b)))):choose(...dx,...dy);
 }else{
  rx=choose(...dx);ry=choose(...dy);
  if(corner){if(rx<=0||ry<=0)throw Error('Degenerate radial ellipse');const scale=choose(...dx.flatMap(a=>dy.map(b=>Math.hypot(a/rx,b/ry))));rx*=scale;ry*=scale;}
 }
 if(![rx,ry].every(v=>finite(v)&&v>0))throw Error('Degenerate radial gradient');
 return {cx:r.x+x,cy:r.y+y,rx,ry,stops:gradientStops(parts)};
}
export function outerShadows(value,r,round){
 if(value===undefined||value==='none')return [];
 return splitLayers(value).map(layer=>{
  const tokens=splitLayers(layer,true),lengths=[],colors=[];let inset=false;
  for(const t of tokens){
   if(t==='inset'){if(inset)throw Error('Duplicate inset shadow keyword');inset=true;continue;}
   if(/^(?:0|[+-]?(?:\d+(?:\.\d+)?|\.\d+)px)$/.test(t))lengths.push(parseFloat(t));
   else colors.push(t);
  }
  if(lengths.length<2||lengths.length>4||colors.length!==1)throw Error('Unsupported box shadow '+layer);
  const [dx,dy,blur=0,spread=0]=lengths;
  if(!lengths.every(v=>finite(v)&&Math.abs(v)<=512)||blur<0)throw Error('Invalid shadow length');
  if(inset){
   const hole={x:r.x+spread,y:r.y+spread,width:r.width-2*spread,height:r.height-2*spread};
   if(hole.width<=0||hole.height<=0)throw Error('Unsupported collapsed inset shadow');
   return {inset:true,dx,dy,blur,spread,hole,holeRadius:Math.max(0,Math.min(round-spread,hole.width/2,hole.height/2)),color:color(colors[0])};
  }
  const caster={x:r.x-spread,y:r.y-spread,width:r.width+2*spread,height:r.height+2*spread};
  if(caster.width<=0||caster.height<=0)throw Error('Unsupported collapsed shadow');
  if(round&&spread!==0)throw Error('Unsupported rounded shadow spread');
  return {inset:false,dx,dy,blur,spread,caster,casterRadius:Math.min(round,caster.width/2,caster.height/2),color:color(colors[0])};
 });
}
const sides=['top','right','bottom','left'];
function borderInfo(layout,s,r,round,authoredControls=false){
 const widths=sides.map(side=>{
  const v=String(layout['border-'+side+'-width']??'0');
  if(!/^(?:0|\d+(?:\.\d+)?px)$/.test(v))throw Error('Unsupported border width '+v);
  const w=Number.parseFloat(v);if(!Number.isFinite(w)||w<0||w>1e6)throw Error('Invalid border width');
  return w;
 });
 const styles=widths.map((w,i)=>{
  const style=s['border-'+sides[i]+'-style']??'none';
  if(!w||style==='none'||style==='hidden'){widths[i]=0;return 'none';}
  if(!['solid','dashed','dotted'].includes(style))throw Error('Unsupported border style '+style);
  return style;
 });
 const colors=widths.map((w,i)=>w?color(s['border-'+sides[i]+'-color']):null);
 const [t,right,b,l]=widths;
 const inner={x:r.x+l,y:r.y+t,width:r.width-l-right,height:r.height-t-b};
 if(inner.width<0||inner.height<0)throw Error('Unsupported collapsed border box');
 const uniform=widths.every(w=>w===t)&&colors.every(c=>c===colors[0])&&(t===0||styles.every(v=>v===styles[0]));
 const style=t===0?'solid':styles[0];
 const roundedBottom=!!(authoredControls&&round&&b>0&&!t&&!right&&!l&&b<=round&&inner.height>=round&&styles[2]==='solid');
 if(round&&widths.some(Boolean)&&!uniform&&!roundedBottom)throw Error('Unsupported nonuniform rounded border');
 if(!uniform&&widths.some(Boolean)&&styles.some((v,i)=>widths[i]&&v!=='solid'))throw Error('Unsupported nonuniform dashed border');
 return {widths,colors,styles,style,inner,roundedBottom,innerRadius:Math.min(Math.max(0,round-t),inner.width/2,inner.height/2),uniform};
}
function contentBox(layout,border){
 const pad=side=>{
  const v=String(layout['padding-'+side]??'0');
  if(!/^(?:0|(?:\d+(?:\.\d*)?|\.\d+)px)$/.test(v))throw Error('Unsupported canvas padding '+v);
  return v==='0'?0:Number.parseFloat(v);
 };
 const left=pad('left'),right=pad('right'),top=pad('top'),bottom=pad('bottom');
 const rect={x:border.inner.x+left,y:border.inner.y+top,width:border.inner.width-left-right,height:border.inner.height-top-bottom};
 if(rect.width<0||rect.height<0)throw Error('Collapsed canvas content box');
 return {rect,radius:Math.max(0,border.innerRadius-Math.max(left,right,top,bottom))};
}
function radius(v,r){
 v=String(v??'0').trim();if(v==='0')return 0;
 if(v.includes('/'))throw Error('Unsupported elliptical border radius '+v);
 const parts=v.split(/\s+/);
 if(parts.length<1||parts.length>4)throw Error('Unsupported border radius '+v);
 const values=parts.map(part=>{
  if(part==='0')return 0;
  if(/^(?:\d+(?:\.\d+)?|\.\d+)px$/.test(part))return Number.parseFloat(part);
  if(/^(?:\d+(?:\.\d+)?|\.\d+)%$/.test(part))return Math.min(r.width,r.height)*Number.parseFloat(part)/100;
  throw Error('Unsupported border radius '+v);
 });
 if(!values.every(finite))throw Error('Invalid radius');
 // The paint kernel currently uses a circular corner radius. For asymmetric
 // CSS shorthand, use the largest authored corner, clamped to the box.
 return Math.min(Math.max(...values),r.width/2,r.height/2);
}
function rectOf(snapshot,el){
 const r=snapshot.rect(el);
 if(!r||!['x','y','width','height'].every(k=>finite(r[k]))||r.width<0||r.height<0)throw Error('Invalid paint rect');
 return {x:r.x,y:r.y,width:r.width,height:r.height};
}
// Affine matrices follow Canvas [a,b,c,d,e,f], CSS function order.
const identity=()=>[1,0,0,1,0,0];
const mul=(m,n)=>[m[0]*n[0]+m[2]*n[1],m[1]*n[0]+m[3]*n[1],m[0]*n[2]+m[2]*n[3],m[1]*n[2]+m[3]*n[3],m[0]*n[4]+m[2]*n[5]+m[4],m[1]*n[4]+m[3]*n[5]+m[5]];
const translation=(x,y)=>[1,0,0,1,x,y];
const numeric=v=>{
 let s=String(v).trim();
 if(s.startsWith('calc(')&&s.endsWith(')')){
  s=s.slice(5,-1).replace(/\s+/g,'');
  const product=s.match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))\*([+-]?(?:\d+(?:\.\d*)?|\.\d+))$/);
  if(product)s=String(Number(product[1])*Number(product[2]));
 }
 if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(s)||!finite(Number(s)))throw Error('Unsupported transform number '+v);
 return Number(s);
};
const distance=(v,base)=>{if(v==='0')return 0;const m=String(v).match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(px|%)$/);if(!m)throw Error('Unsupported transform length '+v);return numeric(m[1])*(m[2]==='%'?base/100:1);};
export function transformMatrix(value,r,origin='50% 50%'){
 if(value===undefined||value==='none')return identity();
 const axes=String(origin).trim().split(/\s+/);
 if(axes.length===1)axes.push('50%');
 if(axes.length!==2)throw Error('Unsupported transform origin');
 const ox=r.x+distance(({left:'0%',center:'50%',right:'100%'})[axes[0]]??axes[0],r.width);
 const oy=r.y+distance(({top:'0%',center:'50%',bottom:'100%'})[axes[1]]??axes[1],r.height);
 let matrix=identity(),rest=String(value).trim().replace(/calc\(([^()]*)\)/g,(_,expr)=>String(numeric('calc('+expr+')'))),count=0;
 while(rest){
  const m=rest.match(/^([A-Za-z][A-Za-z0-9]*)\(\s*([^()]*)\s*\)/);
  if(!m||++count>32)throw Error('Unsupported transform syntax '+rest);
  const args=m[2].trim().split(/\s*,\s*/);
  let next;
  switch(m[1]){
   case 'translate':if(args.length<1||args.length>2)throw Error('Invalid translate');next=translation(distance(args[0],r.width),distance(args[1]??'0',r.height));break;
   case 'translateX':case 'translateY':if(args.length!==1)throw Error('Invalid translate axis');next=m[1]==='translateX'?translation(distance(args[0],r.width),0):translation(0,distance(args[0],r.height));break;
   case 'translate3d':if(args.length!==3)throw Error('Invalid translate3d');if(distance(args[2],0)!==0)throw Error('Unsupported nonzero translate3d z');next=translation(distance(args[0],r.width),distance(args[1],r.height));break;
   case 'translateZ':if(args.length!==1||distance(args[0],0)!==0)throw Error('Unsupported nonzero translateZ');next=identity();break;
   case 'scale':if(args.length<1||args.length>2)throw Error('Invalid scale');next=[numeric(args[0]),0,0,numeric(args[1]??args[0]),0,0];break;
   case 'scaleX':case 'scaleY':if(args.length!==1)throw Error('Invalid scale axis');next=m[1]==='scaleX'?[numeric(args[0]),0,0,1,0,0]:[1,0,0,numeric(args[0]),0,0];break;
   case 'rotate':{if(args.length!==1||!args[0].endsWith('deg'))throw Error('Unsupported rotation');const a=numeric(args[0].slice(0,-3))*Math.PI/180,c=Math.cos(a),s=Math.sin(a);next=[c,s,-s,c,0,0];break;}
   case 'matrix':if(args.length!==6)throw Error('Invalid CSS matrix');next=args.map(numeric);break;
   default:throw Error('Unsupported transform '+m[1]);
  }
  matrix=mul(matrix,next);rest=rest.slice(m[0].length).trim();
 }
 const out=mul(mul(translation(ox,oy),matrix),translation(-ox,-oy));
 if(!out.every(finite))throw Error('Invalid transform matrix');
 return out;
}
function stackMeta(n,parent){
 const s=n.paintStyle??{},layout=n.style??{};
 const position=layout.position??'static';
 if(!['static','relative','absolute','fixed'].includes(position))throw Error('Unsupported position for paint '+position);
 if(layout.order!==undefined&&layout.order!=='0')throw Error('Unsupported reordered paint');
 const opacity=s.opacity===undefined?1:numeric(s.opacity);
 if(opacity<0||opacity>1)throw Error('Unsupported opacity');
 const transformed=s.transform!==undefined&&s.transform!=='none';
 const item=['flex','grid','inline-flex','inline-grid'].includes(parent?.style?.display);
 const z=s['z-index']??'auto';
 let level=0;
 if(z!=='auto'){
  if(position==='static'&&!item)throw Error('Unsupported z-index on non-positioned non-item');
  if(!/^[+-]?\d+$/.test(z)||!Number.isSafeInteger(Number(z)))throw Error('Invalid z-index');
  level=Number(z);
 }
 const context=z!=='auto'||opacity<1||transformed||position==='fixed';
 const special=context||position!=='static';
 return {position,opacity,transformed,context,special,level,phase:level<0?0:!special?1:level===0?2:3};
}
// The adapter supplies authored typography plus independent intrinsic
// metrics. Geometry is computed solely from the layout snapshot and edges.
export function textShadows(value,currentColor='#000'){
 if(value===undefined||value==='none')return [];
 return splitLayers(value).map(layer=>{
  const lengths=[],colors=[];
  for(const t of splitLayers(layer,true)){
   if(/^(?:0|[+-]?(?:\d+(?:\.\d+)?|\.\d+)px)$/.test(t))lengths.push(parseFloat(t));
   else colors.push(t);
  }
  if(lengths.length<2||lengths.length>3||colors.length>1)throw Error('Unsupported text shadow '+layer);
  const [dx,dy,blur=0]=lengths;
  if(!lengths.every(v=>finite(v)&&Math.abs(v)<=128)||blur<0)throw Error('Invalid text shadow length');
  const raw=colors[0]??'currentColor';
  return {dx,dy,blur,color:color(raw.toLowerCase()==='currentcolor'?currentColor:raw)};
 });
}
export function singleLineTextCommand(n,r,border,run,{authoredControl=false}={}){
 const style=n.textStyle??{},layout=n.style??{};
 const nodes=Array.from(n.element.childNodes??[]);
 if((n.children??[]).length||n.element.children?.length||nodes.some(x=>![3,8].includes(x.nodeType)))throw Error('Unsupported mixed text paint');
 const raw=nodes.filter(x=>x.nodeType===3).map(x=>String(x.textContent??'')).join('').replace(/[\t\n\f\r ]+/g,' ').replace(/^ +| +$/g,'');
 const transform=style['text-transform']??'none';
 const expected=transform==='uppercase'?raw.toUpperCase():transform==='lowercase'?raw.toLowerCase():raw;
 if(!['none','uppercase','lowercase'].includes(transform)||!raw||run?.text!==expected||run.text.length>4096||
    typeof run.font!=='string'||!run.font.trim()||typeof run.lang!=='string'||!/^[A-Za-z0-9-]{0,64}$/.test(run.lang)||
    ![run.width,run.height,run.baseline,run.letterSpacing].every(finite)||run.width<0||run.height<=0||Math.abs(run.baseline)>4096||Math.abs(run.letterSpacing)>512)
  throw Error('Invalid single-line text paint metrics');
 if(!['normal','nowrap'].includes(style['white-space']??'normal')||
    !['block','inline-block','inline',undefined].includes(layout.display)||
    !['normal','italic',undefined].includes(style['font-style'])||
    !['auto','normal','none',undefined].includes(style['font-kerning'])||
    (run.kerning??'auto')!==(style['font-kerning']??'auto')||
    (run.font.startsWith('italic ')!==(style['font-style']==='italic'))||
    !['none',undefined].includes(style['text-decoration'])||
    !['ltr',undefined].includes(style.direction))
  throw Error('Unsupported single-line typography');
 const pad=side=>{
  const v=String(layout['padding-'+side]??'0');
  if(!/^(?:0|(?:\d+(?:\.\d*)?|\.\d+)px)$/.test(v))throw Error('Unsupported text padding '+v);
  return Number.parseFloat(v);
 };
 const l=pad('left'),t=pad('top'),rr=pad('right'),b=pad('bottom');
 const w=border.inner.width-l-rr,h=border.inner.height-t-b;
 // d4a accepts one line in an auto-height content box. Do not invent
 // multiline wrapping, native button vertical centering, or overflow ellipsis.
 if(w<0||h<0||(authoredControl? h+0.5<run.height:Math.abs(h-run.height)>0.5)||run.width>w+0.5)throw Error('Unsupported text content box');
 const align=style['text-align']??(authoredControl?'center':'start');
 if(!['left','start','center','right','end'].includes(align))throw Error('Unsupported text alignment');
 const x=border.inner.x+l+(['right','end'].includes(align)?w-run.width:align==='center'?(w-run.width)/2:0);
 const y=border.inner.y+t+run.baseline+(authoredControl?Math.max(0,h-run.height)/2:0);
 const fill=color(style.color??'#000'),shadows=textShadows(style['text-shadow'],fill);
 return {op:'text',text:run.text,font:run.font,lang:run.lang,letterSpacing:run.letterSpacing,x,y,color:fill,
  ...(run.kerning&&run.kerning!=='auto'?{kerning:run.kerning}:{}),...(shadows.length?{shadows}:{})};
}
export function buildBoxPaintList(tree,snapshot,{stacking=false,crossAncestor=false,textRunOf,svgCommandOf,generatedCommandsOf,staticViewport}={}){
 if(crossAncestor&&!stacking)throw Error('Cross-ancestor paint requires stacking mode');
 const commands=[],seen=new Set();
 const bounded=staticViewport!==undefined;
 if(bounded&&(!crossAncestor||!['x','y','width','height'].every(k=>finite(staticViewport[k]))||staticViewport.width<=0||staticViewport.height<=0))throw Error('Invalid static paint viewport');
 const sameRect=(a,b)=>['x','y','width','height'].every(k=>Math.abs(a[k]-b[k])<=1e-6);
 const contains=(outer,inner)=>inner.x>=outer.x-0.05&&inner.y>=outer.y-0.05&&inner.x+inner.width<=outer.x+outer.width+0.05&&inner.y+inner.height<=outer.y+outer.height+0.05;
 function fitsStaticScroll(n,rect){
  for(const child of n.children??[]){
   if(child.style?.display==='none')continue;
   const s=child.paintStyle??{};
   if(['absolute','fixed'].includes(child.style?.position))return false;
   const childRect=rectOf(snapshot,child.element);
   // A settled CSS animation still has an authored transform, but its
   // resolved affine matrix is identity. Test the actual matrix rather
   // than matching one spelling of a zero transform.
   if(s.transform&&s.transform!=='none'){
    const m=transformMatrix(s.transform,childRect,s['transform-origin']);
    if(m.some((v,i)=>Math.abs(v-identity()[i])>1e-9))return false;
   }
   if(!contains(rect,childRect)||!fitsStaticScroll(child,rect))return false;
  }
  return true;
 }
 let sequence=0,fragmentBudget=0;
 // A fragment belongs to its nearest actual stacking context. Its original
 // ancestor clips travel with it, not with the sibling it is sorted beside.
 function emit(scope,phase,level,body,clips){
  if(!body.length)return;
  fragmentBudget+=body.length+2*clips.length;
  if(fragmentBudget>65536)throw Error('Oversized stacking fragments');
  scope.push({phase,level,sequence:sequence++,commands:[...clips,...body,...clips.map(()=>({op:'popClip'}))]});
 }
 function orderedFragments(scope){
  scope.sort((a,b)=>a.phase-b.phase||a.level-b.level||a.sequence-b.sequence);
  return scope.flatMap(f=>f.commands);
 }
 function visit(n,depth,target,parent=null,ancestor={transformed:false,clipped:false},scope=null,inheritedPhase=1,clips=[]){
  const commands=[];
  if(depth>128||seen.size>=8192||!n?.element||seen.has(n.element)||!Array.isArray(n.children??[]))throw Error('Invalid paint tree');
  seen.add(n.element);
  try{
  const layout=n.style??{},s=n.paintStyle??{};
  if(layout.display==='none')return;
  const hasText=Array.from(n.element.childNodes??[]).some(x=>x.nodeType===3&&/[^\t\n\f\r ]/.test(String(x.textContent??'')));
  const button=n.element.localName==='button';
  // Buttons with nested spans/SVG are painted as a box followed by their live
  // child nodes; only direct text needs a text-run provider on the button.
  const hasButtonContent=hasText||(n.children??[]).some(child=>child.style?.display!=='none');
  const authoredControl=bounded&&button&&(s.appearance===undefined||s.appearance==='none')&&s.background!==undefined&&s['border-bottom-style']!==undefined&&s['border-radius']!==undefined&&n.textStyle?.['font-family']!==undefined;
  const controlDisplay=['block','inline-block','flex','inline-flex'].includes(layout.display)||(authoredControl&&layout.display===undefined);
  const svg=n.element.namespaceURI==='http://www.w3.org/2000/svg'&&n.element.localName==='svg';
  const replaced=['img','video','input','textarea'].includes(n.element.localName)||(n.element.localName==='canvas'&&!n.canvasPlaceholder);
  if((n.element.namespaceURI==='http://www.w3.org/2000/svg'&&(!svg||typeof svgCommandOf!=='function'))||replaced||
     (button&&(!hasButtonContent||(hasText&&typeof textRunOf!=='function')||(s.appearance!=='none'&&!authoredControl)||!controlDisplay)))throw Error('Unsupported replaced or control paint');
  if(hasText&&typeof textRunOf!=='function')throw Error('Unsupported text paint');
  if(s.appearance!==undefined&&s.appearance!=='none')throw Error('Unsupported native appearance');
  if(s.filter!==undefined&&s.filter!=='none'&&!svg)throw Error('Unsupported non-SVG filter');
  for(const k of Object.keys(s))if(!paintProps.has(k))throw Error('Unsupported paint property '+k);
  if(s.visibility!==undefined&&s.visibility!=='visible')throw Error('Unsupported paint visibility');
  if(!stacking&&(s.opacity!==undefined&&s.opacity!=='1'||s['z-index']!==undefined&&s['z-index']!=='auto'||s.transform!==undefined&&s.transform!=='none'||s['transform-origin']!==undefined||layout.position&&layout.position!=='static'||layout.order!==undefined&&layout.order!=='0'))throw Error('Unsupported paint stacking or positioning');
  const meta=stacking?stackMeta(n,parent):null;
  if(stacking&&meta.position==='fixed'&&(ancestor.transformed||ancestor.clipped)){
   // A direct fixed child of an untransformed, viewport-sized root can
   // retain the root clip only when that clip is exactly the viewport.
   if(!(bounded&&depth===1&&parent===tree&&!ancestor.transformed&&!n.fixedAncestorOutsideTree&&ancestor.viewportClip===true&&sameRect(rectOf(snapshot,n.element),staticViewport)))throw Error('Unsupported fixed paint containing block or clip');
  }
  if(stacking&&meta.position==='absolute'&&parent&&(!parent.style?.position||parent.style.position==='static'))throw Error('Unsupported absolute paint containing block');
  let ox=s['overflow-x']??'visible',oy=s['overflow-y']??'visible';
  if(s.background!==undefined&&s['background-color']!==undefined)throw Error('Ambiguous background cascade');
  const r=rectOf(snapshot,n.element),round=radius(s['border-radius'],r);
  let border;try{border=borderInfo(layout,s,r,round,bounded);}catch(error){throw Error('Gameplay paint node '+(n.element.id||String(n.element.className||n.element.localName))+' : '+error.message);}
  if(bounded&&[ox,oy].includes('auto')&&['auto','visible','hidden'].includes(ox)&&['auto','visible','hidden'].includes(oy)){
   if(!fitsStaticScroll(n,border.inner))throw Error('Unsupported scrolling paint');
   ox=oy='hidden';
  }
  if(ox!==oy||!['visible','hidden'].includes(ox))throw Error('Unsupported overflow paint');
  const bg=s.background??s['background-color'];
  if(r.width&&r.height){
   const shadows=outerShadows(s['box-shadow'],r,round).reverse();
   for(const shadow of shadows.filter(v=>!v.inset))commands.push({op:'shadow',rect:r,radius:round,shadow});
   if(bg!==undefined){
    const layers=splitLayers(bg),backgroundCommands=[];
    for(let i=layers.length-1;i>=0;i--){
     const v=layers[i];
     if(v.startsWith('linear-gradient('))backgroundCommands.push({op:'gradient',rect:r,radius:round,gradient:linearGradient(v,border.inner)});
     else if(v.startsWith('radial-gradient('))backgroundCommands.push({op:'radial',rect:r,radius:round,gradient:radialGradient(v,border.inner)});
     else{if(i!==layers.length-1)throw Error('Unsupported background color layer');backgroundCommands.push({op:'fill',rect:r,radius:round,color:color(v)});}
    }
    // Composite translucent layered backgrounds before blending them onto
    // the parent. An opaque rectangular bottom layer already isolates them.
    if(backgroundCommands.length>1&&(round!==0||!opaqueBackgroundLayer(backgroundCommands[0])))
     commands.push({op:'group',opacity:1,matrix:identity(),isolate:true,commands:backgroundCommands});
    else commands.push(...backgroundCommands);
   }
   for(const shadow of shadows.filter(v=>v.inset))commands.push({op:'insetShadow',rect:r,radius:round,shadow});
  }
  if(border.widths.some(Boolean)){
   if(border.uniform)commands.push({op:'ring',rect:r,radius:round,inner:border.inner,innerRadius:border.innerRadius,color:border.colors[0],style:border.style,borderWidth:border.widths[0]});
   else if(border.roundedBottom)commands.push({op:'bottomRing',rect:r,radius:round,inner:border.inner,color:border.colors[2]});
   else{
    // Only nonoverlapping single-side borders or identical colors are safe.
    const active=border.colors.filter(c=>c!==null);
    if(active.length>1&&!active.every(c=>c===active[0]))throw Error('Unsupported nonuniform border colors');
    const [t,rr,b,l]=border.widths;
    const strips=[{x:r.x,y:r.y,width:r.width,height:t},{x:r.x+r.width-rr,y:r.y+t,width:rr,height:r.height-t-b},{x:r.x,y:r.y+r.height-b,width:r.width,height:b},{x:r.x,y:r.y+t,width:l,height:r.height-t-b}];
    strips.forEach((rect,i)=>{if(border.widths[i])commands.push({op:'fill',rect,radius:0,color:border.colors[i]});});
   }
  }
  if(n.canvasPlaceholder){
   const content=contentBox(layout,border);
   if(content.rect.width>0&&content.rect.height>0)commands.push({op:'canvas',rect:content.rect,radius:content.radius,sourceNode:n.element});
  }
  if(hasText){
   const cmd=singleLineTextCommand(n,r,border,textRunOf(n.element),{authoredControl});
   if(ox==='hidden')commands.push({op:'pushClip',rect:border.inner,radius:border.innerRadius});
   commands.push(cmd);
   if(ox==='hidden')commands.push({op:'popClip'});
  }
  if(generatedCommandsOf){
   const extra=generatedCommandsOf(n,r,border.inner);
   if(!Array.isArray(extra)||extra.length>2||extra.some(c=>c?.op!=='group'||c.commands?.length!==1||c.commands[0]?.op!=='text'))throw Error('Unsupported generated paint commands');
   if(extra.length&&(svg||!['relative','absolute','fixed'].includes(layout.position)))throw Error('Unsupported generated containing block');
   if(extra.length&&ox==='hidden')commands.push({op:'pushClip',rect:border.inner,radius:border.innerRadius});
   commands.push(...extra);
   if(extra.length&&ox==='hidden')commands.push({op:'popClip'});
  }
  if(svg){
   if(hasText||border.widths.some(Boolean)||round||Object.keys(layout).some(k=>/^padding-/.test(k)&&!['0','0px'].includes(layout[k])))throw Error('Unsupported SVG outer box decoration');
   if(s.filter&&s.filter!=='none'&&(bg!==undefined||s['box-shadow']&&s['box-shadow']!=='none'||ox!=='visible'))throw Error('Unsupported filtered SVG outer decoration');
   const cmd=svgCommandOf(n.element,r,{filter:s.filter??'none'});
   if(cmd?.op!=='svg')throw Error('Invalid SVG command');
   commands.push(cmd);
  }
  const kids=svg?[]:(n.children??[]);
  if(crossAncestor){
   const clip=ox==='hidden'?{op:'pushClip',rect:border.inner,radius:border.innerRadius}:null;
   const nextAncestor={transformed:ancestor.transformed||meta.transformed,clipped:ancestor.clipped||!!clip,viewportClip:bounded&&depth===0&&!!clip&&clip.radius===0&&sameRect(clip.rect,staticViewport)};
   if(depth===0||meta.context){
    // The root is a closed painting scope. Requiring an explicit context
    // prevents silently treating an arbitrary document fragment as a root.
    if(depth===0&&!meta.context)throw Error('Cross-ancestor paint requires explicit root context');
    const local=[];
    for(const child of kids)visit(child,depth+1,null,n,nextAncestor,local,1,[]);
    if(clip)commands.push(clip);
    commands.push(...orderedFragments(local));
    if(clip)commands.push({op:'popClip'});
    const body=meta.opacity<1||meta.transformed?
     [{op:'group',opacity:meta.opacity,matrix:transformMatrix(s.transform,r,s['transform-origin']),commands}]:commands;
    if(depth===0)target.push(...body);
    else emit(scope,meta.phase,meta.level,body,clips);
   }else{
    // Positioned auto-z boxes are not true stacking contexts. Their own
    // normal-flow content paints in phase 2, but positioned descendants and
    // real contexts continue to participate in the nearest real context.
    const phase=meta.special?2:inheritedPhase;
    emit(scope,phase,0,commands,clips);
    const nextClips=clip?[...clips,clip]:clips;
    for(const child of kids)visit(child,depth+1,null,n,nextAncestor,scope,phase,nextClips);
   }
   return;
  }
  if(ox==='hidden')commands.push({op:'pushClip',rect:border.inner,radius:border.innerRadius});
  const ordered=stacking?kids.map((child,index)=>({child,index,meta:child.style?.display==='none'?null:stackMeta(child,n)})):
   kids.map((child,index)=>({child,index,meta:null}));
  if(stacking){
   if(depth>0&&!meta.context&&ordered.some(x=>x.meta?.special))throw Error('Unsupported escaping stacking descendant');
   if(!meta.context&&ordered.some(x=>x.meta?.level<0))throw Error('Unsupported negative z-index outside explicit context');
   ordered.sort((a,b)=>(a.meta?.phase??1)-(b.meta?.phase??1)||(a.meta?.level??0)-(b.meta?.level??0)||a.index-b.index);
  }
  for(const {child} of ordered)visit(child,depth+1,commands,n,{transformed:ancestor.transformed||!!meta?.transformed,clipped:ancestor.clipped||ox==='hidden'});
  if(ox==='hidden')commands.push({op:'popClip'});
  if(stacking&&(meta.opacity<1||meta.transformed)){
   const matrix=transformMatrix(s.transform,r,s['transform-origin']);
   target.push({op:'group',opacity:meta.opacity,matrix,commands});
  }else target.push(...commands);
  }catch(e){if(!e.paintElement){e.paintElement=n.element;}throw e;}
 }
 visit(tree,0,commands);
 return {schema:1,commands};
}
function path(ctx,r,round,append=false){
 if(!append)ctx.beginPath();
 const {x,y,width:w,height:h}=r;
 if(!round){ctx.rect(x,y,w,h);return;}
 ctx.moveTo(x+round,y);ctx.arcTo(x+w,y,x+w,y+h,round);ctx.arcTo(x+w,y+h,x,y+h,round);
 ctx.arcTo(x,y+h,x,y,round);ctx.arcTo(x,y,x+w,y,round);ctx.closePath();
}
function transformedShadow(ctx,s){
 const m=ctx.getTransform?.()??{a:1,b:0,c:0,d:1,e:0,f:0};
 if(![m.a,m.b,m.c,m.d].every(finite))throw Error('Unsupported Canvas shadow transform matrix');
 const trace=m.a*m.a+m.b*m.b+m.c*m.c+m.d*m.d,det=m.a*m.d-m.b*m.c;
 const disc=Math.max(0,trace*trace-4*det*det);
 const scale=Math.sqrt((trace+Math.sqrt(disc))/2);
 if(!finite(scale)||scale<=0)throw Error('Invalid Canvas shadow transform scale');
 return {dx:m.a*s.dx+m.c*s.dy,dy:m.b*s.dx+m.d*s.dy,blur:s.blur*scale,m,scale};
}
export function replayBoxPaint(ctx,list,{createSurface,replaySvg,canvasSourceOf}={}){
 if(list?.schema!==1||!Array.isArray(list.commands))throw Error('Invalid paint list');
 let total=0,livePixels=0;
 function run(ctx,commands,groupDepth){
 if(!Array.isArray(commands)||groupDepth>16)throw Error('Invalid paint group');
 let depth=0;
 ctx.save();
 try{
  for(const c of commands){
   if(++total>65536)throw Error('Oversized paint list');
   if(c.op==='group'){
    if(!finite(c.opacity)||c.opacity<0||c.opacity>1||!Array.isArray(c.matrix)||c.matrix.length!==6||!c.matrix.every(finite)||!Array.isArray(c.commands)||groupDepth>=16)throw Error('Invalid paint group');
    if(c.opacity===0)continue;
    ctx.save();
    try{
     ctx.transform(...c.matrix);
     if(c.isolate!==undefined&&typeof c.isolate!=='boolean')throw Error('Invalid isolated paint group');
     if(c.opacity===1&&!c.isolate)run(ctx,c.commands,groupDepth+1);
     else{
      const w=ctx.canvas?.width,h=ctx.canvas?.height,pixels=w*h;
      if(typeof createSurface!=='function'||!Number.isInteger(w)||!Number.isInteger(h)||w<=0||h<=0||pixels>4194304||livePixels+pixels>16777216)throw Error('Unsupported opacity surface allocation');
      const layer=createSurface(w,h),g=layer?.getContext?.('2d');
      if(!g||layer===ctx.canvas||layer.width!==w||layer.height!==h)throw Error('Invalid opacity surface');
      livePixels+=pixels;
      try{
       const m=ctx.getTransform();
       g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,w,h);
       g.globalAlpha=1;g.globalCompositeOperation='source-over';
       g.setTransform(m.a,m.b,m.c,m.d,m.e,m.f);
       run(g,c.commands,groupDepth+1);
       ctx.setTransform(1,0,0,1,0,0);
       ctx.globalAlpha*=c.opacity;ctx.drawImage(layer,0,0);
      }finally{livePixels-=pixels;}
     }
    }finally{ctx.restore();}
    continue;
   }
   if(c.op==='svg'){
    if(typeof replaySvg!=='function')throw Error('Unsupported SVG replay adapter');
    replaySvg(ctx,c,{createSurface});continue;
   }
   if(c.op==='text'){
    if(typeof c.text!=='string'||!c.text||c.text.length>4096||typeof c.font!=='string'||!c.font.trim()||typeof c.lang!=='string'||!/^[A-Za-z0-9-]{0,64}$/.test(c.lang)||![c.x,c.y,c.letterSpacing].every(finite)||Math.abs(c.letterSpacing)>512)throw Error('Invalid text paint command');
    ctx.save();
    try{
     // Shape the entire run once; splitting by code point breaks kerning,
     // ligatures and combining marks. Nonzero spacing requires native API.
     ctx.font=c.font;ctx.textAlign='left';ctx.textBaseline='alphabetic';ctx.direction='ltr';
     if('lang' in ctx)ctx.lang=c.lang||'inherit';
     if(c.kerning!==undefined&&!['auto','normal','none'].includes(c.kerning))throw Error('Invalid text kerning');
     // CSS text-rendering:auto in the supported Host profile applies font
     // kerning even where Canvas auto disables it. Preserve explicit none.
     if('fontKerning' in ctx)ctx.fontKerning=c.kerning==='none'?'none':'normal';
     else if(c.kerning&&c.kerning!=='auto')throw Error('Unsupported Canvas font kerning');
     if('letterSpacing' in ctx)ctx.letterSpacing=c.letterSpacing+'px';
     else if(c.letterSpacing!==0)throw Error('Unsupported Canvas letter spacing');
     if(c.shadows!==undefined){
      if(!Array.isArray(c.shadows)||c.shadows.length>64)throw Error('Invalid text shadow command');
      const m=ctx.getTransform?.()??{a:1,b:0,c:0,d:1,e:0,f:0};
      const ink=ctx.measureText(c.text);
      if(!finite(ink.actualBoundingBoxRight)||![m.a,m.b,m.c,m.d,m.e,m.f].every(finite))throw Error('Invalid text shadow transform or ink bounds');
      for(const s of [...c.shadows].reverse()){
       if(![s.dx,s.dy,s.blur].every(v=>finite(v)&&Math.abs(v)<=128)||s.blur<0)throw Error('Invalid text shadow command');
       const t=transformedShadow(ctx,s);
       ctx.shadowColor='rgba(0,0,0,0)';ctx.shadowBlur=0;ctx.shadowOffsetX=0;ctx.shadowOffsetY=0;
       if(s.blur===0){
        ctx.fillStyle=color(s.color);ctx.fillText(c.text,c.x+s.dx,c.y+s.dy);
       }else{
        // Move the opaque source outside the viewport in transformed local-X
        // direction, then compensate that displacement in device-space offsets.
        const axis=Math.hypot(t.m.a,t.m.b);
        if(axis<1e-8)throw Error('Collapsed text shadow transform axis');
        const reach=Math.hypot(ctx.canvas?.width??0,ctx.canvas?.height??0)+Math.hypot(c.x,c.y)+
         Math.abs(ink.actualBoundingBoxRight)+4*s.blur+32;
        const shift=-reach/axis;
        ctx.shadowColor=color(s.color);ctx.shadowBlur=t.blur;
        ctx.shadowOffsetX=t.dx-t.m.a*shift;ctx.shadowOffsetY=t.dy-t.m.b*shift;
        ctx.fillStyle='#000';ctx.fillText(c.text,c.x+shift,c.y);
       }
      }
     }
     ctx.shadowColor='rgba(0,0,0,0)';ctx.shadowBlur=0;ctx.shadowOffsetX=0;ctx.shadowOffsetY=0;
     ctx.fillStyle=color(c.color);ctx.fillText(c.text,c.x,c.y);
    }finally{ctx.restore();}
    continue;
   }
   if(c.op==='popClip'){if(!depth)throw Error('Unbalanced paint clips');ctx.restore();depth--;continue;}
   if(!['fill','pushClip','gradient','ring','radial','shadow','insetShadow','bottomRing','canvas'].includes(c.op))throw Error('Unsupported paint command');
   const r=c.rect;if(!r||!['x','y','width','height'].every(k=>finite(r[k]))||r.width<0||r.height<0||!finite(c.radius)||c.radius<0||c.radius>Math.min(r.width,r.height)/2)throw Error('Invalid paint command geometry');
   if(c.op==='pushClip'){ctx.save();depth++;path(ctx,r,c.radius);ctx.clip();}
   else if(c.op==='canvas'){
    const source=canvasSourceOf?.(c.sourceNode);
    if(source){
     const sw=Number(source.width),sh=Number(source.height);
     if(!finite(sw)||!finite(sh)||sw<=0||sh<=0||typeof ctx.drawImage!=='function')throw Error('Invalid DOM Canvas source');
     ctx.save();
     try{path(ctx,r,c.radius);ctx.clip();ctx.drawImage(source,0,0,sw,sh,r.x,r.y,r.width,r.height);}
     finally{ctx.restore();}
    }
   }else if(c.op==='gradient'){
    const g=c.gradient;
    if(!g||![g.x0,g.y0,g.x1,g.y1].every(finite)||!Array.isArray(g.stops)||g.stops.length<2||g.stops.length>64)throw Error('Invalid gradient command');
    const brush=ctx.createLinearGradient(g.x0,g.y0,g.x1,g.y1);
    for(const s of premultipliedGradientStops(g.stops))brush.addColorStop(s.offset,s.color);
    path(ctx,r,c.radius);ctx.fillStyle=brush;ctx.fill();
   }else if(c.op==='radial'){
    const g=c.gradient;
    if(!g||![g.cx,g.cy,g.rx,g.ry].every(finite)||g.rx<=0||g.ry<=0||!Array.isArray(g.stops)||g.stops.length<2||g.stops.length>64)throw Error('Invalid radial command');
    ctx.save();
    try{
     // Canvas paths retain their construction-space coordinates; the
     // gradient is painted in the scaled unit-circle coordinate system.
     path(ctx,r,c.radius);ctx.translate(g.cx,g.cy);ctx.scale(g.rx,g.ry);
     const brush=ctx.createRadialGradient(0,0,0,0,0,1);
     for(const s of premultipliedGradientStops(g.stops))brush.addColorStop(s.offset,s.color);
     ctx.fillStyle=brush;ctx.fill();
    }finally{ctx.restore();}
   }else if(c.op==='insetShadow'){
    const s=c.shadow,h=s?.hole;
    if(!s||!h||![s.dx,s.dy,s.blur,s.spread,s.holeRadius,h.x,h.y,h.width,h.height].every(finite)||
       s.blur<0||s.blur>512||Math.abs(s.dx)>512||Math.abs(s.dy)>512||Math.abs(s.spread)>512||
       h.width<=0||h.height<=0||s.holeRadius<0||s.holeRadius>Math.min(h.width,h.height)/2)throw Error('Invalid inset shadow');
    const t=transformedShadow(ctx,s),pad=4*s.blur+Math.abs(s.dx)+Math.abs(s.dy)+Math.abs(s.spread)+4;
    ctx.save();
    try{
     path(ctx,r,c.radius);ctx.clip();
     ctx.shadowColor=color(s.color);ctx.shadowBlur=t.blur;ctx.shadowOffsetX=t.dx;ctx.shadowOffsetY=t.dy;
     ctx.beginPath();ctx.rect(h.x-pad,h.y-pad,h.width+2*pad,h.height+2*pad);
     path(ctx,h,s.holeRadius,true);ctx.fillStyle='#000';ctx.fill('evenodd');
    }finally{ctx.restore();}
   }else if(c.op==='shadow'){
    const s=c.shadow,b=s?.caster;
    if(!s||!b||![s.dx,s.dy,s.blur,s.spread,s.casterRadius,b.x,b.y,b.width,b.height].every(finite)||s.blur<0||s.blur>512||Math.abs(s.dx)>512||Math.abs(s.dy)>512||Math.abs(s.spread)>512||b.width<=0||b.height<=0||s.casterRadius<0||s.casterRadius>Math.min(b.width,b.height)/2)throw Error('Invalid shadow command');
    // Clip out the original border box, even for a transparent background.
    // The opaque caster is displaced outside the clip; only its shadow is
    // visible. Zero blur is the exact translated mask.
    const t=transformedShadow(ctx,s),pad=4*s.blur+Math.abs(s.dx)+Math.abs(s.dy)+Math.abs(s.spread)+4;
    const clip={x:Math.min(r.x,b.x+s.dx)-pad,y:Math.min(r.y,b.y+s.dy)-pad,width:Math.max(r.x+r.width,b.x+b.width+s.dx)-Math.min(r.x,b.x+s.dx)+2*pad,height:Math.max(r.y+r.height,b.y+b.height+s.dy)-Math.min(r.y,b.y+s.dy)+2*pad};
    ctx.save();
    try{
     path(ctx,clip,0);path(ctx,r,c.radius,true);ctx.clip('evenodd');
     if(s.blur===0){path(ctx,{...b,x:b.x+s.dx,y:b.y+s.dy},s.casterRadius);ctx.fillStyle=color(s.color);ctx.fill();}
     else{
      const shift=clip.x-b.x-b.width-4*s.blur-4;
      ctx.shadowColor=color(s.color);ctx.shadowBlur=t.blur;
      ctx.shadowOffsetX=t.dx-t.m.a*shift;ctx.shadowOffsetY=t.dy-t.m.b*shift;
      path(ctx,{...b,x:b.x+shift},s.casterRadius);ctx.fillStyle='#000';ctx.fill();
     }
    }finally{ctx.restore();}
   }else if(c.op==='bottomRing'){
    const i=c.inner,b=r.y+r.height-(i?.y+i?.height),rx=c.radius,ry=rx-b;
    if(!i||!['x','y','width','height'].every(k=>finite(i[k]))||i.x!==r.x||i.y!==r.y||i.width!==r.width||b<=0||ry<0||i.height<rx)throw Error('Invalid rounded bottom border');
    path(ctx,r,rx);
    // Inner top corners are unchanged, bottom corner vertical radii
    // subtract the bottom border thickness. Horizontal radii are intact.
    const x=i.x,y=i.y,w=i.width,h=i.height;
    ctx.moveTo(x+rx,y);ctx.lineTo(x+w-rx,y);
    ctx.ellipse(x+w-rx,y+rx,rx,rx,0,-Math.PI/2,0);
    ctx.lineTo(x+w,y+h-ry);
    if(ry)ctx.ellipse(x+w-rx,y+h-ry,rx,ry,0,0,Math.PI/2);else ctx.lineTo(x+w-rx,y+h);
    ctx.lineTo(x+rx,y+h);
    if(ry)ctx.ellipse(x+rx,y+h-ry,rx,ry,0,Math.PI/2,Math.PI);else ctx.lineTo(x,y+h);
    ctx.lineTo(x,y+rx);ctx.ellipse(x+rx,y+rx,rx,rx,0,Math.PI,3*Math.PI/2);ctx.closePath();
    ctx.fillStyle=color(c.color);ctx.fill('evenodd');
   }else if(c.op==='ring'){
    const i=c.inner;
    if(!i||!['x','y','width','height'].every(k=>finite(i[k]))||i.width<0||i.height<0||!finite(c.innerRadius)||c.innerRadius<0||c.innerRadius>Math.min(i.width,i.height)/2||i.x<r.x||i.y<r.y||i.x+i.width>r.x+r.width+1e-6||i.y+i.height>r.y+r.height+1e-6)throw Error('Invalid border ring');
    if(c.style==='dashed'||c.style==='dotted'){
     const w=c.borderWidth;
     if(!finite(w)||w<=0||typeof ctx.setLineDash!=='function')throw Error('Invalid dashed border ring');
     const inset=w/2,center={x:r.x+inset,y:r.y+inset,width:r.width-w,height:r.height-w};
     if(center.width<0||center.height<0)throw Error('Collapsed dashed border ring');
     ctx.save();
     try{
      ctx.lineWidth=w;ctx.strokeStyle=color(c.color);ctx.lineJoin='round';
      ctx.lineCap=c.style==='dotted'?'round':'butt';ctx.lineDashOffset=0;
      ctx.setLineDash(c.style==='dotted'?[0,2*w]:[3*w,3*w]);
      path(ctx,center,Math.max(0,c.radius-inset));ctx.stroke();
     }finally{ctx.restore();}
    }else{
     path(ctx,r,c.radius);if(i.width&&i.height)path(ctx,i,c.innerRadius,true);
     ctx.fillStyle=color(c.color);ctx.fill('evenodd');
    }
}else{const fill=color(c.color);path(ctx,r,c.radius);ctx.fillStyle=fill;ctx.fill();}
  }
  if(depth)throw Error('Unbalanced paint clips');
 }finally{while(depth>0){ctx.restore();depth--;}ctx.restore();}
 }
 run(ctx,list.commands,0);
}

// Geometry for the original V46.1 mobile controls, resolved from its frozen
// CSS plan and the packaged Taffy runtime. No replacement grid or guessed boxes.
import {resolvePlanStyle} from '../runtime/css-plan-runtime.mjs';
import {createLayoutSnapshot} from '../ui-layout/dom-layout.mjs';
import {textDescriptor,directTextRun} from '../ui-layout/text-metrics.mjs';
import {measureCanvasRun} from './title-overlay.mjs';

const layoutKeys=new Set('display width height min-width min-height max-width max-height column-gap row-gap flex-direction flex-wrap justify-content align-items align-self flex-grow flex-shrink flex-basis grid-template-columns grid-template-rows position top right bottom left padding-top padding-right padding-bottom padding-left margin-top margin-right margin-bottom margin-left border-top-width border-right-width border-bottom-width border-left-width box-sizing aspect-ratio grid-column-start grid-column-end grid-row-start grid-row-end order'.split(' '));
const textKeys=new Set('font-family font-size font-weight line-height letter-spacing text-align text-transform color white-space font-style font-kerning text-shadow text-decoration direction'.split(' '));
const labels=Object.freeze({
  'joystick-zone':'DRAG','fan-attack':'ATK','fan-jump':'JUMP','fan-parry':'PARRY',
  'fan-dash':'DASH','fan-spell':'SPELL','fan-heal':'HEAL','fan-grapple':'HOOK',
  'fan-swap':'SWAP','fan-seal':'SEAL','mobile-interact-btn':'USE',
  'flasks-btn':'灯油','seals-btn':'墨印'
});
const fixed=v=>['transform','filter','backdrop-filter','perspective','contain','will-change'].some(k=>v[k]&&!['none','normal','auto'].includes(v[k]));
const finite=n=>Number.isFinite(n)&&Math.abs(n)<=1e6;

function lang(el){for(let p=el;p;p=p.parentElement){const value=p.getAttribute?.('lang');if(value!=null)return value;}return '';}
function ancestorsStyle(el,plan,env){
  const chain=[];for(let p=el.parentElement;p;p=p.parentElement)chain.push(p);
  let parent={};
  for(let i=chain.length-1;i>=0;i--){
    const resolved=resolvePlanStyle(plan,chain[i],env,parent);
    if(resolved.unsupportedSelectors.length)throw Error('Unsupported ancestor CSS selector '+JSON.stringify(resolved.unsupportedSelectors));
    parent=resolved.values;
  }
  return parent;
}
function resolveViewportMinMax(value,base){
  const m=String(value??'').trim().match(/^(min|max)\((.*)\)$/i);
  if(!m)return null;
  const args=[];let depth=0,start=0;
  for(let i=0;i<m[2].length;i++){
    if(m[2][i]==='(')depth++;else if(m[2][i]===')')depth--;
    else if(m[2][i]===','&&depth===0){args.push(m[2].slice(start,i).trim());start=i+1;}
  }
  args.push(m[2].slice(start).trim());
  if(args.length<2)return null;
  const values=args.map(token=>{
    const pct=token.match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))%$/);
    if(pct)return base*Number(pct[1])/100;
    const px=token.match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))px$/);
    if(px)return Number(px[1]);
    const n=Number(token);return finite(n)?n:null;
  });
  if(values.some(v=>v===null))return null;
  const result=m[1].toLowerCase()==='min'?Math.min(...values):Math.max(...values);
  return finite(result)?result+'px':null;
}
function buildTree(root,{plan,env,measureCtx,pruneChildren}){
  const runs=new Map(),styles=new Map();
  function visit(el,parentStyle,hiddenAncestor=false){
    const resolved=resolvePlanStyle(plan,el,env,parentStyle);
    if(resolved.unsupportedSelectors.length)throw Error('Unsupported control CSS selector '+JSON.stringify(resolved.unsupportedSelectors));
    const values=resolved.values;styles.set(el,values);
    const hidden=hiddenAncestor||values.display==='none';
    const style=Object.fromEntries([...layoutKeys].filter(k=>values[k]!==undefined).map(k=>[k,values[k]]));
    // These two DOM roots are full-screen overlays; make their containing block definite
    // so descendant min()/max() percentages (for example joystick-zone width) resolve.
    if(el===root){style.width=env.width+'px';style.height=env.height+'px';}
    // The original joystick width is min(42%, 340px). The Taffy bridge cannot
    // resolve a percentage nested in min() here, so evaluate that authored
    // expression against its full-screen parent rather than guessing a box.
    if(el.parentElement?.id==='touch-controls'){
      for(const [property,base] of [['width',env.width],['min-width',env.width],['max-width',env.width],['height',env.height],['min-height',env.height],['max-height',env.height]]){
        const resolved=resolveViewportMinMax(style[property],base);
        if(resolved)style[property]=resolved;
      }
    }
    const textStyle=Object.fromEntries([...textKeys].filter(k=>values[k]!==undefined).map(k=>[k,values[k]]));
    const children=pruneChildren?pruneChildren(el):[...(el.children??[])];
    const textNodes=[...(el.childNodes??[])].filter(n=>n.nodeType===3&&/[^\t\n\f\r ]/.test(String(n.textContent??'')));
    if(!hidden&&textNodes.length&&children.length)throw Error('Mixed text content in control layout: '+(el.id||el.localName||'node'));
    const text=hidden?null:directTextRun(el);
    if(text){
      // A text-only inline-flex badge is a single text box, not a nested flex
      // layout. Blockifying that leaf lets the bounded text measurer size it.
      if(['inline-flex','inline-grid','flex','grid'].includes(style.display))style.display='block';
      runs.set(el,measureCanvasRun(measureCtx,{...textDescriptor(text,textStyle,env),lang:lang(el)}));
    }
    return {
      element:el,style,textStyle,paintStyle:{},
      establishesFixedContainingBlock:fixed(values),fixedAncestorOutsideTree:false,
      children:children.map(child=>visit(child,values,hidden))
    };
  }
  return {tree:visit(root,ancestorsStyle(root,plan,env)),runs,styles};
}
function safeAreaFrom(wx,viewport){
  let info={};
  try{info=wx.getWindowInfo?.()??wx.getSystemInfoSync?.()??{};}catch{}
  const area=info.safeArea;
  if(!area)return {top:0,right:0,bottom:0,left:0};
  const width=Number(info.windowWidth??info.screenWidth??viewport.width);
  const height=Number(info.windowHeight??info.screenHeight??viewport.height);
  return {
    top:Math.max(0,Number(area.top)||0),
    right:Math.max(0,width-(Number(area.right)||width)),
    bottom:Math.max(0,height-(Number(area.bottom)||height)),
    left:Math.max(0,Number(area.left)||0)
  };
}
function parseScale(transform){
  if(!transform||transform==='none')return [1,1];
  const m=String(transform).trim().match(/^scale\((.*)\)$/);
  if(!m)throw Error('Unsupported touch transform '+transform);
  const args=[];let depth=0,start=0;
  for(let i=0;i<m[1].length;i++){
    if(m[1][i]==='(')depth++;else if(m[1][i]===')')depth--;
    else if(m[1][i]===','&&depth===0){args.push(m[1].slice(start,i).trim());start=i+1;}
  }
  args.push(m[1].slice(start).trim());
  if(args.length<1||args.length>2||args.some(x=>!x))throw Error('Unsupported touch scale arguments '+transform);
  const number=value=>{
    let s=String(value).trim();
    if(s.startsWith('calc(')&&s.endsWith(')')){
      s=s.slice(5,-1).replace(/\s+/g,'');
      const product=s.match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))\*([+-]?(?:\d+(?:\.\d*)?|\.\d+))$/);
      if(product)s=String(Number(product[1])*Number(product[2]));
    }
    const n=Number(s);if(!finite(n)||n<=0||n>4)throw Error('Unsupported touch scale '+value);return n;
  };
  const x=number(args[0]);return [x,args.length===1?x:number(args[1])];
}
function originOffset(value,size,axis){
  const token=String(value??'50% 50%').trim().split(/\s+/)[axis]??'50%';
  if(token==='left'||token==='top')return 0;
  if(token==='center')return size/2;
  if(token==='right'||token==='bottom')return size;
  const m=token.match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))%$/);
  if(m)return size*Number(m[1])/100;
  const px=token.match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))px$/);
  if(px)return Number(px[1]);
  throw Error('Unsupported touch transform origin '+value);
}
function applyScale(rect,box,transform,origin){
  const [sx,sy]=parseScale(transform),ox=box.x+originOffset(origin,box.width,0),oy=box.y+originOffset(origin,box.height,1);
  return {x:ox+(rect.x-ox)*sx,y:oy+(rect.y-oy)*sy,width:rect.width*sx,height:rect.height*sy};
}
function parseTransform(transform){
  const source=String(transform??'').trim();
  if(!source||source==='none')return [];
  const operations=[];let i=0;
  const length=(value,size)=>{
    const s=String(value).trim();
    const pct=s.match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))%$/);
    if(pct)return size*Number(pct[1])/100;
    const px=s.match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))px$/);
    if(px)return Number(px[1]);
    if(Number(s)===0)return 0;
    throw Error('Unsupported touch translation '+value);
  };
  while(i<source.length){
    while(/\s/.test(source[i]??''))i++;
    if(i>=source.length)break;
    const nameMatch=/^[a-zA-Z][a-zA-Z0-9]*/.exec(source.slice(i));
    if(!nameMatch)throw Error('Unsupported touch transform '+transform);
    const name=nameMatch[0].toLowerCase();i+=nameMatch[0].length;
    while(/\s/.test(source[i]??''))i++;
    if(source[i]!=='(')throw Error('Unsupported touch transform '+transform);
    const start=++i;let depth=1;
    while(i<source.length&&depth){if(source[i]==='(')depth++;else if(source[i]===')')depth--;i++;}
    if(depth)throw Error('Unclosed touch transform '+transform);
    const args=source.slice(start,i-1).trim();
    if(name==='scale'){
      operations.push({type:'scale',value:parseScale('scale('+args+')')});
    }else if(name==='translatex'){
      operations.push({type:'translate',x:length(args,0),y:0,percentX:/%$/.test(args)});
    }else if(name==='translatey'){
      operations.push({type:'translate',x:0,y:length(args,0),percentY:/%$/.test(args)});
    }else if(name==='translate'){
      const parts=args.split(/\s*,\s*|\s+/).filter(Boolean);
      if(parts.length<1||parts.length>2)throw Error('Unsupported touch translate '+transform);
      operations.push({type:'translate',x:length(parts[0],0),y:parts[1]?length(parts[1],0):0,rawX:parts[0],rawY:parts[1]??'0px'});
    }else throw Error('Unsupported touch transform '+transform);
    while(/\s/.test(source[i]??''))i++;
  }
  return operations;
}
function applyTransform(rect,box,transform,origin){
  const operations=parseTransform(transform);let result={...rect};
  for(let i=operations.length-1;i>=0;i--){
    const op=operations[i];
    if(op.type==='scale'){
      const [sx,sy]=op.value,ox=box.x+originOffset(origin,box.width,0),oy=box.y+originOffset(origin,box.height,1);
      result={x:ox+(result.x-ox)*sx,y:oy+(result.y-oy)*sy,width:result.width*sx,height:result.height*sy};
    }else{
      const dx=op.rawX!==undefined?lengthForTransform(op.rawX,box.width):op.x;
      const dy=op.rawY!==undefined?lengthForTransform(op.rawY,box.height):op.y;
      result={...result,x:result.x+dx,y:result.y+dy};
    }
  }
  return result;
}
function lengthForTransform(value,size){
  const s=String(value).trim(),pct=s.match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))%$/);
  if(pct)return size*Number(pct[1])/100;
  const px=s.match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))px$/);
  if(px)return Number(px[1]);
  if(Number(s)===0)return 0;
  throw Error('Unsupported touch translation '+value);
}
function transformedRect(element,root,snapshot,styles){
  let rect={...snapshot.rect(element)};
  const chain=[];for(let p=element;p;p=p.parentElement){if(styles.has(p))chain.push(p);if(p===root)break;}
  const applied=[];
  for(const ancestor of chain.reverse()){
    const style=styles.get(ancestor),transform=style.transform;
    if(!transform||transform==='none')continue;
    let box={...snapshot.rect(ancestor)};
    for(const outer of applied)box=applyTransform(box,outer.box,outer.transform,outer.origin);
    const origin=style['transform-origin']??'50% 50%';
    rect=applyTransform(rect,box,transform,origin);
    applied.push({box,transform,origin});
  }
  return rect;
}
function snapshotFor(root,options,pruneChildren){
  const built=buildTree(root,{...options,pruneChildren});
  const snapshot=createLayoutSnapshot(options.backend,built.tree,options.env,{
    safeArea:options.safeArea,
    measureSingleLine:({element})=>built.runs.get(element)
  });
  return {...built,snapshot};
}
function region(id,document,root,built){
  const element=built.snapshot&&document.getElementById(id);
  if(!element||!built.styles.has(element))return null;
  const rect=transformedRect(element,root,built.snapshot,built.styles);
  if(!(rect.width>0&&rect.height>0))return null;
  return {id,label:labels[id]??id,x:rect.x,y:rect.y,w:rect.width,h:rect.height};
}

export function controlRects({document,window,wx,plan,backend,viewport,measureCtx}){
  if(!document||!window||!wx||!plan||!backend||!measureCtx)throw Error('Original CSS, Taffy and Canvas metrics are required for control geometry');
  const width=Number(viewport?.width),height=Number(viewport?.height);
  if(!(width>=320&&height>=180))throw Error('Control layout requires a landscape viewport');
  const env={width,height,pointer:'coarse'};
  const safeArea=safeAreaFrom(wx,{width,height});
  const options={document,window,wx,plan,backend,env,measureCtx,safeArea};
  const touchRoot=document.getElementById('touch-controls'),hudRoot=document.getElementById('hud');
  if(!touchRoot||!hudRoot)throw Error('Original touch controls or HUD root missing');
  const touch=snapshotFor(touchRoot,options,el=>{
    // Only outer interactive boxes participate in hit testing. Their decorative
    // descendants (joystick arrows, SVG arcs, labels) remain in the DOM but are
    // deliberately excluded from geometry; several are absolutely positioned.
    if(el===touchRoot)return [...el.children].filter(child=>['joystick-zone','mobile-interact-btn','action-fan'].includes(child.id));
    if(el.id==='action-fan')return [...el.children].filter(child=>child.classList?.contains('fan-btn'));
    if(el.id==='joystick-zone'||el.id==='mobile-interact-btn'||el.classList?.contains('fan-btn'))return [];
    return [...(el.children??[])];
  });
  const hud=snapshotFor(hudRoot,options,el=>{
    if(el===hudRoot)return [...el.children].filter(child=>child.classList?.contains('hud-top'));
    if(el.classList?.contains('hud-top'))return [...el.children].filter(child=>child.classList?.contains('player-status'));
    // HUD hitboxes do not depend on SVG artwork. Keep their DOM wrappers and
    // CSS boxes, but omit vector descendants so live relic emblems cannot make
    // a flask/seal layout pass fail on unsupported decorative path commands.
    return [...(el.children??[])].filter(child=>child.namespaceURI!=='http://www.w3.org/2000/svg');
  });
  const ids=['joystick-zone','mobile-interact-btn',...[...document.querySelectorAll('#action-fan .fan-btn')].map(el=>el.id)];
  const result=[];
  for(const id of ids){const r=region(id,document,touchRoot,touch);if(r)result.push(r);}
  for(const id of ['flasks-btn','seals-btn']){const r=region(id,document,hudRoot,hud);if(r)result.push(r);}
  return result;
}

export {parseScale,applyScale,parseTransform,applyTransform,resolveViewportMinMax};

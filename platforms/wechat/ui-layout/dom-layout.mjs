/** Bounded geometry adapter. No painting or game-specific selectors. */
import {evaluateCssLength} from './css-length.mjs';
import {validateSingleLineMetrics,directTextRun} from './text-metrics.mjs';
import {SVG_NS,svgDescendantRects} from './svg-geometry.mjs';
export function createLayoutSnapshot(backend,tree,viewport,{rootContainingWidth=viewport.width,rootContainingHeight=viewport.height,safeArea,measureTextLeaf,measureSingleLine}={}){
  // Bounded static geometry; publish only after the complete tree computes.
  const rects=new Map(),records=[],seen=new Set(),fixedGroups=[],svgRoots=[];
  const props=new Set('display width height min-width min-height max-width max-height column-gap row-gap flex-direction flex-wrap justify-content align-items align-self flex-grow flex-shrink flex-basis grid-template-columns grid-template-rows position top right bottom left padding-top padding-right padding-bottom padding-left margin-top margin-right margin-bottom margin-left border-top-width border-right-width border-bottom-width border-left-width box-sizing aspect-ratio grid-column-start grid-column-end grid-row-start grid-row-end'.split(' '));
  const lengthProps=/^(?:width|height|min-width|min-height|max-width|max-height|column-gap|row-gap|flex-basis|top|right|bottom|left|padding-(?:top|right|bottom|left)|margin-(?:top|right|bottom|left)|border-(?:top|right|bottom|left)-width)$/;
  if(![viewport.width,viewport.height,rootContainingWidth,rootContainingHeight].every(n=>Number.isFinite(n)&&n>=0&&n<=1e6))throw Error('Invalid layout viewport');
  function absoluteContainingBase(parent,axis){
    for(let p=parent;p;p=p.layoutParent??p.parent){
      if(p.style?.position&&p.style.position!=='static')return p.childBases?.[axis];
    }
    return undefined;
  }
  function normalize(p,v,isRoot,parent,style={}){
    if(typeof v!=='string')throw Error('Invalid style '+p);
    v=v.trim();
    if(lengthProps.test(p)){
      if(/^[+-]?(?:0+(?:\.0*)?|\.0+)$/.test(v))return '0px';
      if((p==='column-gap'||p==='row-gap')&&v==='normal')return '0px';
      if((p==='max-width'||p==='max-height')&&v==='none')return 'auto';
      const unit=v.match(/^(-?(?:\d+(?:\.\d+)?|\.\d+))(vw|vh|dvw|dvh)$/);
      if(unit)return Number(unit[1])*(unit[2].endsWith('vw')?viewport.width:viewport.height)/100+'px';
      if(/\b(?:min|max|clamp|calc|env|var)\s*\(/.test(v)){
        const vertical=/^(?:height|min-height|max-height|top|bottom)$/.test(p);
        const normalFlow=!style.position||['static','relative'].includes(style.position);
        const nestedProperty=/^(?:width|height|min-width|min-height|max-width|max-height|padding-|margin-)/.test(p);
        const percentageBase=style.position==='fixed'&&!/^(?:flex-basis|column-gap|row-gap|border-)/.test(p)
          ? (vertical?viewport.height:viewport.width)
          : isRoot&&!/^(?:flex-basis|column-gap|row-gap|border-)/.test(p)
          ? (vertical?rootContainingHeight:rootContainingWidth)
          : nestedProperty&&style.position==='absolute'
            ? absoluteContainingBase(parent,vertical?'height':'width')
            : nestedProperty&&normalFlow?parent?.childBases?.[vertical?'height':'width']:undefined;
        const px=evaluateCssLength(v,{viewport,percentageBase,safeArea});
        if(px<0&&!/^(?:top|right|bottom|left|margin-)/.test(p))throw Error('Negative resolved length '+p);
        return px+'px';
      }
    }
    if(p==='aspect-ratio'){const m=v.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);if(m&&Number(m[2])>0)return String(Number(m[1])/Number(m[2]));}
    return v;
  }
  // Only propagate explicit content-box dimensions in normal block flow.
  // Flex/grid tracks, auto sizing, constraints and out-of-flow boxes need the
  // actual backend containing block, never a guessed viewport.
  function stableBlock(s,parent,isRoot){
    return (!s.display||s.display==='block')&&(!s.position||['static','relative'].includes(s.position))&&
      (!s['box-sizing']||s['box-sizing']==='content-box')&&
      (!s['aspect-ratio']||s['aspect-ratio']==='auto')&&
      (isRoot||parent?.stableBlock===true);
  }
  function definiteSize(s,axis,isRoot,parent){
    if(!s[axis]||s[axis]==='auto'||
       (s['min-'+axis]&&s['min-'+axis]!=='auto')||
       (s['max-'+axis]&&!['auto','none'].includes(s['max-'+axis])))return undefined;
    const value=normalize(axis,s[axis],isRoot,parent,s);
    const base=isRoot?(axis==='width'?rootContainingWidth:rootContainingHeight):parent?.childBases?.[axis];
    if(!/^(?:[+-]?(?:\d+(?:\.\d*)?|\.\d+))(?:px|%)$/.test(value))return undefined;
    if(value.endsWith('%')&&!Number.isFinite(base))return undefined;
    const n=evaluateCssLength(value,{viewport,percentageBase:base,safeArea});
    return n>=0&&n<=1e6?n:undefined;
  }
  // Viewport-fixed boxes form independent layout roots. A synthetic definite
  // viewport parent gives Taffy the CSS containing block for absolute insets.
  // Transformed/filter ancestors or static-position fallback require a later
  // containing-block implementation; do not approximate those cases.
  function fixedGroup(s,parent,n){
    if(parent?.fixedContainingBlock||n.fixedAncestorOutsideTree)
      throw Error('Unsupported fixed containing block');
    for(const [start,end,size] of [['left','right','width'],['top','bottom','height']]){
      const definite=p=>s[p]!==undefined&&s[p]!=='auto';
      if(!definite(start)&&!definite(end))throw Error('Unsupported fixed static position: '+size);
      if(!definite(size)&&!(definite(start)&&definite(end)))throw Error('Unsupported fixed auto size: '+size);
    }
    if(['margin-left','margin-right','margin-top','margin-bottom'].some(p=>s[p]==='auto'))
      throw Error('Unsupported fixed auto margin');
    if(records.length+fixedGroups.length>=8192)throw Error('Oversized fixed layout forest');
    const handle=backend.createNode();
    for(const [p,v] of Object.entries({display:'block',width:viewport.width+'px',height:viewport.height+'px'}))backend.setStyle(handle,p,v);
    const group={handle,records:[],width:viewport.width,height:viewport.height};
    fixedGroups.push(group);return group;
  }
  function textBoxEdges(s,isRoot,parent){
    const edge=p=>{
      const raw=s[p]??'0px',v=normalize(p,raw,isRoot,parent,s);
      if(!/^(?:\d+(?:\.\d*)?|\.\d+)px$/.test(v))throw Error('Unresolved text box edge '+p+': '+v);
      return Number.parseFloat(v);
    };
    const axis=(a,b)=>edge('padding-'+a)+edge('padding-'+b)+edge('border-'+a+'-width')+edge('border-'+b+'-width');
    return {x:axis('left','right'),y:axis('top','bottom')};
  }
  function measuredSingleLine(n,s,parent,isRoot,text){
    const whiteSpace=n.textStyle?.['white-space']??'normal';
    const positioned=s.position==='absolute';
    if(!['normal','nowrap'].includes(whiteSpace)||!['block',undefined].includes(s.display)||
       (s.position&&!['relative','static','absolute'].includes(s.position))||
       s['aspect-ratio']&&s['aspect-ratio']!=='auto')
      throw Error('Unsupported single-line text leaf');
    if(n.element.localName==='input'||n.element.localName==='textarea')throw Error('Unsupported editable text control');
    const m=validateSingleLineMetrics(measureSingleLine({element:n.element,text,style:n.textStyle??{},viewport}));
    const edges=textBoxEdges(s,isRoot,parent),borderBox=s['box-sizing']==='border-box';
    const box={...s};
    // Preserve authored fixed height (e.g. the 36px interaction pill). Only
    // synthesize height when CSS leaves it intrinsic.
    if(!s.height||s.height==='auto')box.height=(m.height+(borderBox?edges.y:0))+'px';
    // Absolutely positioned text controls with auto width use the measured
    // text run plus their authored padding/border. If both horizontal insets
    // are set, CSS stretches the auto width and Taffy remains authoritative.
    const stretchAbsolute=positioned&&s.left!==undefined&&s.left!=='auto'&&s.right!==undefined&&s.right!=='auto';
    if(!s.width||s.width==='auto'||s.width==='max-content'){
      const parentStyle=parent?.style??{};
      const align=s['align-self']??parentStyle['align-items']??'stretch';
      const nonStretch=parentStyle.display==='flex'&&
        (['row','row-reverse',undefined].includes(parentStyle['flex-direction'])||['flex-start','flex-end','center','start','end'].includes(align));
      if(s.width==='max-content'||(positioned&&!stretchAbsolute)||nonStretch)
        box.width=(m.width+(borderBox?edges.x:0))+'px';
    }
    return {style:box,check:{width:m.width,edges:edges.x,whiteSpace}};
  }
  function blockify(s,parent,isRoot,n,kids){
    const display=s.display;
    if(!['inline','inline-block','inline-flex','inline-grid'].includes(display))return s;
    const outOfFlow=['absolute','fixed'].includes(s.position);
    const item=parent&&['flex','grid'].includes(parent.style?.display);
    if(!isRoot&&!outOfFlow&&!item)throw Error('Unsupported inline formatting: '+display);
    if(display==='inline-block'&&kids.length)throw Error('Unsupported inline-block formatting context with children');
    const mapped={'inline':'block','inline-block':'block','inline-flex':'flex','inline-grid':'grid'}[display];
    return {...s,display:mapped};
  }
  function resolvedEdge(s,p,isRoot,parent){
    const raw=s[p]??'0px';
    if(raw==='auto')return undefined;
    const normalized=normalize(p,raw,isRoot,parent,s);
    if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:px|%)$/.test(normalized))return undefined;
    const base=isRoot?rootContainingWidth:parent?.childBases?.width;
    if(normalized.endsWith('%')&&!Number.isFinite(base))return undefined;
    const n=evaluateCssLength(normalized,{viewport,percentageBase:base,safeArea});
    return Number.isFinite(n)?n:undefined;
  }
  function edgeSum(s,props,isRoot,parent){
    const values=props.map(p=>resolvedEdge(s,p,isRoot,parent));
    return values.every(Number.isFinite)?values.reduce((a,b)=>a+b,0):undefined;
  }
  function fillRoot(s,isRoot,parent){
    if(!isRoot||s.position!=='absolute')return s;
    let out=s;
    for(const [axis,first,last,bound] of [['width','left','right',rootContainingWidth],['height','top','bottom',rootContainingHeight]]){
      if(s[axis]&&s[axis]!=='auto')continue;
      if(![first,last].every(k=>s[k]!==undefined&&normalize(k,s[k],true,parent,s)==='0px'))continue;
      const margins=edgeSum(s,['margin-'+first,'margin-'+last],true,parent);
      if(margins!==0||['margin-'+first,'margin-'+last].some(k=>resolvedEdge(s,k,true,parent)!==0))continue;
      const edges=edgeSum(s,['padding-'+first,'padding-'+last,'border-'+first+'-width','border-'+last+'-width'],true,parent);
      if(!Number.isFinite(edges)||edges<0)continue;
      out={...out,[axis]:Math.max(0,bound-(s['box-sizing']==='border-box'?0:edges))+'px'};
    }
    return out;
  }
  // Prove the content inline size independently of actual Taffy results.
  // A column flex item's cross size is independent of main-axis flexing;
  // a row item or grid track's size is not assumed from its authored width.
  function definiteContentWidth(s,parent,isRoot){
    if(s.position==='fixed'||(!isRoot&&s.position==='absolute')||
       (s['aspect-ratio']&&s['aspect-ratio']!=='auto')||
       (s['min-width']&&!['auto','0','0px'].includes(s['min-width']))||
       (s['max-width']&&!['auto','none'].includes(s['max-width']))||
       !['block','flex','grid',undefined].includes(s.display))return undefined;
    const ps=parent?.style??{};
    const column=ps.display==='flex'&&['column','column-reverse'].includes(ps['flex-direction'])&&(!ps['flex-wrap']||ps['flex-wrap']==='nowrap');
    if(!isRoot&&(!parent||ps.display==='grid'||(ps.display==='flex'&&!column)))return undefined;
    if(!isRoot&&(!Number.isFinite(parent.childBases?.width)))return undefined;
    const edges=edgeSum(s,['padding-left','padding-right','border-left-width','border-right-width'],isRoot,parent);
    if(!Number.isFinite(edges)||edges<0)return undefined;
    const value=s.width??'auto';
    if(value==='auto'){
      if(!column)return undefined;
      const align=s['align-self']==='auto'||!s['align-self']?(ps['align-items']??'stretch'):s['align-self'];
      if(!['stretch','normal'].includes(align))return undefined;
      const margins=edgeSum(s,['margin-left','margin-right'],isRoot,parent);
      if(!Number.isFinite(margins))return undefined;
      return Math.max(0,parent.childBases.width-margins-edges);
    }
    const v=normalize('width',value,isRoot,parent,s);
    if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:px|%)$/.test(v))return undefined;
    const w=evaluateCssLength(v,{viewport,percentageBase:isRoot?rootContainingWidth:parent.childBases.width,safeArea});
    if(w<0||w>1e6)return undefined;
    return Math.max(0,w-(s['box-sizing']==='border-box'?edges:0));
  }
  function cssOrder(n){
    const value=String(n?.style?.order??'0').trim();
    if(!/^[+-]?\d+$/.test(value)||!Number.isSafeInteger(Number(value)))throw Error('Invalid layout order: '+value);
    return Number(value);
  }
  function visit(n,parent,isRoot=false,depth=0){
    if(depth>128||records.length+fixedGroups.length>=8192||!n?.element||seen.has(n.element))throw Error('Invalid or oversized layout tree');
    seen.add(n.element);
    let s=n.style??{};
    const kids=n.children??[];
    if(!Array.isArray(kids))throw Error('Invalid children');
    const hidden=parent?.hidden||s.display==='none';
    // SVG descendants are vector geometry, never ordinary CSS boxes.
    const vectorOwner=parent?.vectorOwner??(parent?.svgRoot?parent:null);
    if(vectorOwner&&!hidden){
      const record={element:n.element,parent,hidden:false,vectorOwner};records.push(record);
      for(const child of kids)visit(child,record,false,depth+1);
      return record;
    }
    const record={element:n.element,parent,layoutParent:parent,hidden:!!hidden,handle:null,stableBlock:false,childBases:{},group:parent?.group??null,fixedContainingBlock:!!(parent?.fixedContainingBlock||n.establishesFixedContainingBlock)};records.push(record);
    if(!hidden){
      s=fillRoot(blockify(s,parent,isRoot,n,kids),isRoot,parent);
      if(n.element.namespaceURI===SVG_NS){
        if(n.element.localName!=='svg')throw Error('SVG node outside vector root');
        if(textBoxEdges(s,isRoot,parent).x!==0||textBoxEdges(s,isRoot,parent).y!==0)throw Error('Unsupported SVG box edges');
        record.svgRoot=true;svgRoots.push(record);
      }
      const textNodes=Array.from(n.element.childNodes??[]).filter(x=>x.nodeType===3&&/[^\t\n\f\r ]/.test(String(x.textContent??'')));
      if(textNodes.length){
        const text=directTextRun(n.element);
        const identity=n.element.id||n.element.getAttribute?.('data-i18n')||n.element.className||n.element.localName||'leaf';
        if(!text||kids.length)throw Error('Intrinsic text measurement required: unsupported text leaf '+identity+' (mixed content)');
        const whiteSpace=n.textStyle?.['white-space']??'normal';
        const intrinsic=s.width==='max-content'&&whiteSpace==='nowrap';
        const constrained=whiteSpace==='normal'&&stableBlock(s,parent,isRoot)&&
          !['min-width','max-width','min-height','max-height'].some(p=>s[p]&&!['auto','none'].includes(s[p]));
        if(typeof measureSingleLine==='function'&&!intrinsic&&!constrained){
          try{const measured=measuredSingleLine(n,s,parent,isRoot,text);s=measured.style;record.textCheck=measured.check;}
          catch(e){throw Error('Single-line text '+(n.element.id||n.element.localName||'leaf')+': '+e.message);}
        }else{
        if(typeof measureTextLeaf!=='function'||
           (s.height&&s.height!=='auto')||
           (s['box-sizing']&&s['box-sizing']!=='content-box')||
           (s.display&&s.display!=='block')||(!intrinsic&&!constrained))
          throw Error('Intrinsic text measurement required: unsupported text leaf '+identity);
        const maxWidth=constrained?definiteSize(s,'width',isRoot,parent):undefined;
        if(constrained&&!Number.isFinite(maxWidth))throw Error('Unresolved text width constraint');
        const metrics=measureTextLeaf({element:n.element,text,style:n.textStyle,viewport,maxWidth});
        if(![metrics?.width,metrics?.height].every(v=>Number.isFinite(v)&&v>=0&&v<=1e6))throw Error('Invalid text metrics');
        // The provider measures content, not the containing box. Preserve the
        // authored width for wrapping text; Taffy still owns padding/borders.
        s={...s,...(intrinsic?{width:metrics.width+'px'}:{}),height:metrics.height+'px'};
        }
      }
      record.style=s;
      record.stableBlock=stableBlock(s,parent,isRoot);
      if(record.stableBlock||['relative','absolute','fixed'].includes(s.position)){
        const width=definiteSize(s,'width',isRoot,parent),height=definiteSize(s,'height',isRoot,parent);
        if(Number.isFinite(width))record.childBases.width=width;
        if(Number.isFinite(height))record.childBases.height=height;
      }
      // Full-screen fixed roots (HUD/touch overlays) have a definite viewport
      // content box even though fixed positioning is not normal block flow.
      // Publish only explicit definite dimensions as containing-block bases.
      if(isRoot){
        const width=definiteSize(s,'width',true,parent),height=definiteSize(s,'height',true,parent);
        if(Number.isFinite(width))record.childBases.width=width;
        if(Number.isFinite(height))record.childBases.height=height;
      }
      // Grid percentages use track area, not container width. Preserve the
      // legacy fail-closed grid policy even for definite grid containers.
      if(s.display!=='grid'){
        const width=definiteContentWidth(s,parent,isRoot);
        if(Number.isFinite(width))record.childBases.width=width;
      }
      if(s.position==='fixed'){
        record.group=fixedGroup(s,parent,n);
        record.layoutParent=null;
      }
      record.handle=backend.createNode();
      if(s.position==='fixed')backend.append(record.group.handle,record.handle);
      else if(parent)backend.append(parent.handle,record.handle);
      if(record.group)record.group.records.push(record);
      for(const [p,v] of Object.entries(s)){
        if(p==='order'){cssOrder(n);continue;}
        if(!props.has(p))throw Error('Unmapped layout property '+p);
        try{backend.setStyle(record.handle,p,p==='position'&&v==='fixed'?'absolute':normalize(p,v,isRoot,parent,s));}
        catch(e){throw Error('Layout '+(n.element.id||n.element.localName||'node')+' '+p+'='+v+': '+e.message);}
      }
    }
    // CSS order affects flex/grid layout, never the actual DOM order.
    const ordered=!hidden&&['flex','grid'].includes(s.display)
      ? kids.map((child,index)=>({child,index,order:child?.style?.display==='none'?0:cssOrder(child)}))
        .sort((a,b)=>a.order-b.order||a.index-b.index).map(x=>x.child)
      : kids;
    for(const child of ordered)visit(child,record,false,depth+1);
    return record;
  }
  backend.reset();
  try{
    const root=visit(tree,null,true);
    function capture(r){
      const local=backend.rect(r.handle),p=r.layoutParent?rects.get(r.layoutParent.element):{x:0,y:0};
      if(![local.x,local.y,local.width,local.height].every(Number.isFinite)||local.width<0||local.height<0)throw Error('Invalid backend geometry');
      if(r.textCheck?.whiteSpace==='normal'&&local.width-r.textCheck.edges+0.02<r.textCheck.width)throw Error('Text wrapping required: '+(r.element.id||r.element.localName||'leaf'));
      rects.set(r.element,Object.freeze({x:p.x+local.x,y:p.y+local.y,width:local.width,height:local.height}));
    }
    for(const r of records)if(r.hidden)rects.set(r.element,Object.freeze({x:0,y:0,width:0,height:0}));
    if(!root.hidden&&!root.group){
      backend.calculate(root.handle,{width:rootContainingWidth,height:rootContainingHeight});
      for(const r of records)if(!r.hidden&&!r.group&&!r.vectorOwner)capture(r);
    }
    // Each compute invalidates previous WASM geometry: snapshot each group
    // completely before computing the next, then publish atomically.
    for(const g of fixedGroups){
      backend.calculate(g.handle,{width:g.width,height:g.height});
      for(const r of g.records)capture(r);
    }
    for(const r of svgRoots){
      const geometry=svgDescendantRects(r.element,rects.get(r.element));
      for(const [element,rect] of geometry){if(!seen.has(element))throw Error('SVG geometry outside layout tree');if(!rects.has(element))rects.set(element,Object.freeze(rect));}
    }
    for(const r of records)if(!rects.has(r.element))throw Error('Missing layout geometry');
    return Object.freeze({nodeCount:records.length,rect(el){if(!rects.has(el))throw Error('Element not in layout snapshot');return rects.get(el);}});
  }finally{backend.reset();}
}

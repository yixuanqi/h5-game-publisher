// Bounded SVG vector display list. No SVG images, DOM rasterization or Path2D.
// This module uses ordinary Canvas commands; host and WX capability differ.
const NS='http://www.w3.org/2000/svg',TAU=2*Math.PI;
const finite=v=>Number.isFinite(v)&&Math.abs(v)<=1e6;
const num=v=>{if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(String(v))||!finite(Number(v)))throw Error('Invalid SVG number '+v);return Number(v);};
const unit=v=>{const n=num(v);if(n<0||n>1)throw Error('Invalid SVG opacity');return n;};
const fraction=v=>{v=String(v);return unit(v.endsWith('%')?num(v.slice(0,-1))/100:v);};
const tag=e=>e.localName.toLowerCase();
const get=(e,k,d)=>e.getAttribute(k)??e.getAttribute(k.toLowerCase())??d;
function attrs(e,allowed){
 if(e.namespaceURI!==NS)throw Error('Unsupported SVG namespace');
 for(const a of Array.from(e.attributes??[]))if(!allowed.includes(a.name.toLowerCase()))throw Error('Unsupported SVG attribute '+a.name);
}
function rgba(v,alpha=1){
 v=String(v).trim().toLowerCase();
 let m=v.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
 if(m){const h=m[1].length===3?[...m[1]].map(x=>x+x).join(''):m[1];return 'rgba('+[0,2,4].map(i=>parseInt(h.slice(i,i+2),16)).join(',')+','+alpha+')';}
 m=v.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([.\d]+))?\s*\)$/);
 if(m&&m.slice(1,4).every(x=>Number(x)<=255))return 'rgba('+m.slice(1,4).join(',')+','+alpha*unit(m[4]??1)+')';
 if(v==='black')return 'rgba(0,0,0,'+alpha+')';
 if(v==='transparent')return 'rgba(0,0,0,0)';
 throw Error('Unsupported SVG color '+v);
}
export function svgPathCommands(d){
 if(typeof d!=='string'||d.length>16384||d.replace(/[A-Za-z]|[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[\s,]/g,''))throw Error('Invalid SVG path');
 const t=d.match(/[A-Za-z]|[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/g)??[];
 let i=0,x=0,y=0,sx=0,sy=0,cmd='',started=false;
 const out=[],read=()=>num(t[i++]),add=(op,...a)=>{if(!a.every(finite)||out.length>=4096)throw Error('Invalid SVG path command');out.push([op,...a]);};
 const line=(nx,ny)=>{add('L',nx,ny);x=nx;y=ny;};
 while(i<t.length){
  if(/^[A-Za-z]$/.test(t[i]))cmd=t[i++];
  if(!started&&cmd!=='M')throw Error('SVG path must begin with M');
  if(cmd==='M'){x=read();y=read();sx=x;sy=y;started=true;add('M',x,y);cmd='L';continue;}
  if(cmd==='L'){line(read(),read());continue;}
  if(cmd==='H'){line(read(),y);continue;}
  if(cmd==='V'){line(x,read());continue;}
  if(cmd==='Z'){add('Z');x=sx;y=sy;cmd='';continue;}
  if(cmd==='Q'){const a=read(),b=read(),nx=read(),ny=read();add('Q',a,b,nx,ny);x=nx;y=ny;continue;}
  if(cmd==='A'){
   let rx=Math.abs(read()),ry=Math.abs(read());const phi=read()*Math.PI/180,large=read(),sweep=read(),nx=read(),ny=read();
   if(![0,1].includes(large)||![0,1].includes(sweep))throw Error('Invalid SVG arc flag');
   if(x===nx&&y===ny)continue;
   if(!rx||!ry){line(nx,ny);continue;}
   const cp=Math.cos(phi),sp=Math.sin(phi),dx=(x-nx)/2,dy=(y-ny)/2,xp=cp*dx+sp*dy,yp=-sp*dx+cp*dy;
   const scale=Math.sqrt(xp*xp/(rx*rx)+yp*yp/(ry*ry));if(scale>1){rx*=scale;ry*=scale;}
   const a=rx*rx*yp*yp,b=ry*ry*xp*xp;
   const f=(large===sweep?-1:1)*Math.sqrt(Math.max(0,(rx*rx*ry*ry-a-b)/(a+b)));
   const cxp=f*rx*yp/ry,cyp=-f*ry*xp/rx,cx=cp*cxp-sp*cyp+(x+nx)/2,cy=sp*cxp+cp*cyp+(y+ny)/2;
   const start=Math.atan2((yp-cyp)/ry,(xp-cxp)/rx),end=Math.atan2((-yp-cyp)/ry,(-xp-cxp)/rx);
   let delta=end-start;if(sweep&&delta<0)delta+=TAU;if(!sweep&&delta>0)delta-=TAU;
   add('E',cx,cy,rx,ry,phi,start,start+delta,sweep?0:1);x=nx;y=ny;continue;
  }
  throw Error('Unsupported SVG path command '+cmd);
 }
 if(!started)throw Error('Empty SVG path');return out;
}
function primitive(e){
 const n=(k,d=0)=>num(get(e,k,d));const kind=tag(e);
 if(kind==='path')return {path:svgPathCommands(get(e,'d','')),bounds:null};
 if(kind==='line')return {path:[['M',n('x1'),n('y1')],['L',n('x2'),n('y2')]],bounds:null};
 if(kind==='circle'||kind==='ellipse'){
  const x=n('cx'),y=n('cy'),rx=n(kind==='circle'?'r':'rx'),ry=n(kind==='circle'?'r':'ry');
  if(rx<=0||ry<=0)throw Error('Unsupported SVG ellipse radius');
  return {path:[['E',x,y,rx,ry,0,0,TAU,0],['Z']],bounds:{x:x-rx,y:y-ry,width:2*rx,height:2*ry}};
 }
 if(kind==='rect'){const x=n('x'),y=n('y'),w=n('width'),h=n('height');if(w<=0||h<=0)throw Error('Invalid SVG rect');return {path:[['R',x,y,w,h]],bounds:{x,y,width:w,height:h}};}
 throw Error('Unsupported SVG shape '+kind);
}
function gradient(e){
 attrs(e,['id','cx','cy','r','gradientunits']);
 if(tag(e)!=='radialgradient'||get(e,'gradientUnits','objectBoundingBox')!=='objectBoundingBox')throw Error('Unsupported SVG gradient');
 const cx=fraction(get(e,'cx','50%')),cy=fraction(get(e,'cy','50%')),r=fraction(get(e,'r','50%'));
 if(!r)throw Error('Invalid SVG gradient radius');
 const stops=[];let last=0;
 for(const s of e.children??[]){
  attrs(s,['offset','stop-color','stop-opacity']);
  if(tag(s)!=='stop'||s.children?.length)throw Error('Unsupported SVG gradient stop');
  const offset=Math.max(last,fraction(get(s,'offset','0')));last=offset;
  stops.push({offset,color:rgba(get(s,'stop-color','black'),unit(get(s,'stop-opacity','1')))});
 }
 if(stops.length<2||stops.length>64)throw Error('Invalid SVG gradient stops');
 return {cx,cy,r,stops};
}
export function buildSvgPaintCommand(root,rect){
 if(tag(root)!=='svg'||![rect?.x,rect?.y,rect?.width,rect?.height].every(finite)||rect.width<=0||rect.height<=0)throw Error('Invalid SVG viewport');
 attrs(root,['class','id','xmlns','viewbox','preserveaspectratio','width','height','aria-hidden']);
 const view=String(get(root,'viewBox','')).trim().split(/[\s,]+/).map(num);
 if(view.length!==4||view[2]<=0||view[3]<=0)throw Error('Unsupported SVG viewBox');
 const [vx,vy,vw,vh]=view,aspect=get(root,'preserveAspectRatio','xMidYMid meet');
 let sx=rect.width/vw,sy=rect.height/vh,x=rect.x,y=rect.y;
 if(['xMidYMid meet','xMidYMid'].includes(aspect)){sx=sy=Math.min(sx,sy);x+=(rect.width-vw*sx)/2;y+=(rect.height-vh*sy)/2;}
 else if(aspect!=='none')throw Error('Unsupported SVG preserveAspectRatio');
 const defs=new Map(),shapes=[];
 for(const el of root.children??[]){
  if(tag(el)!=='defs')continue;attrs(el,[]);
  for(const d of el.children??[]){const id=get(d,'id','');if(!/^[\w-]+$/.test(id)||defs.has(id)||defs.size>=64)throw Error('Invalid SVG gradient id');defs.set(id,gradient(d));}
 }
 for(const el of root.children??[]){
  if(tag(el)==='defs')continue;
  attrs(el,['id','d','x1','y1','x2','y2','cx','cy','r','rx','ry','x','y','width','height','fill','stroke','stroke-width','stroke-dasharray','opacity','fill-opacity','stroke-opacity','fill-rule','stroke-linecap','stroke-linejoin']);
  if(el.children?.length||shapes.length>=256)throw Error('Unsupported SVG nested shape');
  const {path,bounds}=primitive(el);
  const opacity=unit(get(el,'opacity','1')),fillOpacity=unit(get(el,'fill-opacity','1')),strokeOpacity=unit(get(el,'stroke-opacity','1'));
  const fv=get(el,'fill','black'),sv=get(el,'stroke','none'),url=String(fv).match(/^url\(#([\w-]+)\)$/);
  let fill=null;
  if(url){if(!bounds||!defs.has(url[1])||fillOpacity!==1)throw Error('Unsupported SVG gradient geometry');fill={gradient:defs.get(url[1]),bounds};}
  else if(fv!=='none')fill={color:rgba(fv,fillOpacity)};
  const stroke=sv==='none'?null:rgba(sv,strokeOpacity),width=num(get(el,'stroke-width','1'));
  const dashRaw=get(el,'stroke-dasharray','none'),dash=dashRaw==='none'?[]:dashRaw.trim().split(/[\s,]+/).map(num);
  const rule=get(el,'fill-rule','nonzero'),cap=get(el,'stroke-linecap','butt'),join=get(el,'stroke-linejoin','miter');
  if(width<0||dash.length>64||dash.some(v=>v<0)||!['evenodd','nonzero'].includes(rule)||!['butt','round','square'].includes(cap)||!['miter','round','bevel'].includes(join))throw Error('Invalid SVG stroke or fill');
  // A line has no fill area. Nontrivial fill+stroke opacity needs isolation.
  if(tag(el)==='line')fill=null;
  if(opacity<1&&fill&&stroke&&width>0)throw Error('Unsupported SVG shape group opacity');
  shapes.push({path,fill,stroke,width,dash:dash.every(v=>v===0)?[]:dash,rule,cap,join,opacity});
 }
 return {op:'svg',rect:{...rect},matrix:[sx,0,0,sy,x-vx*sx,y-vy*sy],shapes};
}
export function replaySvgPaint(ctx,c){
 if(c?.op!=='svg'||!c.rect||!['x','y','width','height'].every(k=>finite(c.rect[k]))||c.rect.width<=0||c.rect.height<=0||!Array.isArray(c.matrix)||c.matrix.length!==6||!c.matrix.every(finite)||!Array.isArray(c.shapes)||c.shapes.length>256)throw Error('Invalid SVG display list');
 ctx.save();
 try{
  ctx.beginPath();ctx.rect(c.rect.x,c.rect.y,c.rect.width,c.rect.height);ctx.clip();ctx.transform(...c.matrix);
  for(const s of c.shapes){
   if(!Array.isArray(s.path)||s.path.length>4096||!finite(s.width)||s.width<0||!Array.isArray(s.dash)||s.dash.length>64||s.dash.some(v=>!finite(v)||v<0)||!['evenodd','nonzero'].includes(s.rule)||!['butt','round','square'].includes(s.cap)||!['miter','round','bevel'].includes(s.join))throw Error('Invalid SVG shape command');
   ctx.save();
   try{
    ctx.globalAlpha*=unit(s.opacity);ctx.beginPath();
    for(const [op,...a] of s.path){
     const arity={M:2,L:2,Q:4,E:8,R:4,Z:0}[op];
     if(arity===undefined||a.length!==arity||!a.every(finite))throw Error('Invalid SVG path instruction');
     if(op==='M')ctx.moveTo(...a);else if(op==='L')ctx.lineTo(...a);else if(op==='Q')ctx.quadraticCurveTo(...a);else if(op==='E'){if(a[2]<=0||a[3]<=0||![0,1].includes(a[7]))throw Error('Invalid SVG arc instruction');ctx.ellipse(...a.slice(0,7),!!a[7]);}else if(op==='R')ctx.rect(...a);else ctx.closePath();
    }
    if(s.fill){
     if(s.fill.gradient){
      const g=s.fill.gradient,b=s.fill.bounds;
      if(!b||!['x','y','width','height'].every(k=>finite(b[k]))||b.width<=0||b.height<=0||!Array.isArray(g.stops)||g.stops.length<2||g.stops.length>64||!finite(g.r)||g.r<=0)throw Error('Invalid SVG gradient command');
      ctx.save();try{
       ctx.translate(b.x,b.y);ctx.scale(b.width,b.height);
       const brush=ctx.createRadialGradient(unit(g.cx),unit(g.cy),0,unit(g.cx),unit(g.cy),g.r);
       for(const t of g.stops)brush.addColorStop(unit(t.offset),rgba(t.color));
       ctx.fillStyle=brush;ctx.fill(s.rule);
      }finally{ctx.restore();}
     }else{ctx.fillStyle=rgba(s.fill.color);ctx.fill(s.rule);}
    }
    if(s.stroke&&s.width>0){
     ctx.strokeStyle=rgba(s.stroke);ctx.lineWidth=s.width;ctx.lineCap=s.cap;ctx.lineJoin=s.join;ctx.miterLimit=4;
     if(typeof ctx.setLineDash==='function')ctx.setLineDash(s.dash);
     else if(s.dash.length)throw Error('Unsupported SVG dash API');
     ctx.stroke();
    }
   }finally{ctx.restore();}
  }
 }finally{ctx.restore();}
}

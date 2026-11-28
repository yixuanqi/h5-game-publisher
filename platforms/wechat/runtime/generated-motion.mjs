import {resolvePlanStyle} from './css-plan-runtime.mjs';
import {mediaMatches} from '../layout/cascade.mjs';
// Explicit opt-in. Pseudo nodes are descriptions, never injected into game DOM.
export function resolveGeneratedContent(plan,host,env,hostStyle,pseudo='before'){
 if(!plan?.effects||!['before','after'].includes(pseudo))throw Error('Generated content requires effects plan');
 const rules=plan.generatedRules.filter(r=>r.pseudo===pseudo);
 const proxy={matches:s=>host.matches(s),getAttribute:()=>null};
 const r=resolvePlanStyle({schema:1,paint:true,rules,maxOrder:plan.maxOrder},proxy,env,hostStyle);
 if(r.unsupportedSelectors.length)throw Error('Unsupported generated selector');
 const style=r.values,raw=style.content;
 if(raw===undefined||['none','normal'].includes(raw)||style.display==='none')return null;
 const m=raw.match(/^(['"])([^'"\\]*)\1$/);
 if(!m)throw Error('Unsupported generated content '+raw);
 return {pseudo,text:m[2],style};
}
const num=v=>{const n=Number(v);if(!Number.isFinite(n))throw Error('Invalid motion number');return n;};
const clamp=v=>Math.max(0,Math.min(1,v));
function split(s,delimiter=','){
 const a=[];let depth=0,start=0;
 for(let i=0;i<s.length;i++){if(s[i]==='(')depth++;if(s[i]===')')depth--;if(depth<0)throw Error('Invalid motion syntax');if(!depth&&(delimiter===','?s[i]===',':/\s/.test(s[i]))){const t=s.slice(start,i).trim();if(t)a.push(t);start=i+1;}}
 if(depth)throw Error('Invalid motion syntax');const tail=s.slice(start).trim();if(tail)a.push(tail);return a;
}
const time=v=>{const m=String(v).match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(ms|s)$/);if(!m)throw Error('Unsupported motion time '+v);const n=num(m[1])*(m[2]==='s'?1000:1);if(Math.abs(n)>3600000)throw Error('Motion time limit');return n;};
export function easing(value,p){
 p=clamp(p);if(p===0||p===1||value==='linear')return p;
 const presets={ease:[.25,.1,.25,1],'ease-in':[.42,0,1,1],'ease-out':[0,0,.58,1],'ease-in-out':[.42,0,.58,1]};
 let v=presets[value];if(!v){const m=value.match(/^cubic-bezier\(([^()]*)\)$/);if(!m)throw Error('Unsupported motion easing '+value);v=m[1].split(',').map(num);}
 if(v.length!==4||v[0]<0||v[0]>1||v[2]<0||v[2]>1)throw Error('Invalid motion easing');
 const bez=(t,a,b)=>3*(1-t)**2*t*a+3*(1-t)*t*t*b+t**3;
 let lo=0,hi=1;for(let i=0;i<40;i++){const mid=(lo+hi)/2,x=bez(mid,v[0],v[2]);if(Math.abs(x-p)<1e-14)return bez(mid,v[1],v[3]);if(x<p)lo=mid;else hi=mid;}
 return bez((lo+hi)/2,v[1],v[3]);
}
function timing(parts){
 const times=parts.filter(p=>/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:ms|s)$/.test(p));
 const ease=parts.filter(p=>/^(?:linear|ease(?:-in|-out|-in-out)?|cubic-bezier\()/.test(p));
 if(times.length>2||ease.length>1)throw Error('Unsupported motion timing');
 const duration=times.length?time(times[0]):0,delay=times.length>1?time(times[1]):0;
 if(duration<0)throw Error('Negative motion duration');
 const curve=ease[0]??'ease';easing(curve,.5);
 return {duration,delay,curve,rest:parts.filter(p=>!times.includes(p)&&!ease.includes(p))};
}
function functions(value){
 if(value==='none')return [];
 const out=[];let rest=value.trim();
 while(rest){
  const m=rest.match(/^(translate[XY]|scale)\(([^()]*)\)/);
  if(!m||out.length>=16)throw Error('Unsupported motion transform '+value);
  const args=m[2].split(',').map(s=>s.trim());
  const a=args.map(v=>{
   if(m[1]==='scale'){if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(v))throw Error('Invalid scale');return num(v);}
   if(v==='0')return 0;if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)px$/.test(v))throw Error('Unsupported motion translation');return num(v.slice(0,-2));
  });
  if(a.length!==1&&!(m[1]==='scale'&&a.length===2))throw Error('Invalid motion transform arity');
  if(m[1]==='scale'&&a.length===1)a.push(a[0]);
  out.push({name:m[1],a});rest=rest.slice(m[0].length).trim();
 }
 return out;
}
export function interpolateMotion(prop,from,to,p){
 if(prop==='opacity')return String(clamp(num(from)+(num(to)-num(from))*p));
 if(prop!=='transform')throw Error('Unsupported motion property '+prop);
 let a=functions(from),b=functions(to);
 const neutral=x=>({name:x.name,a:x.a.map(()=>x.name==='scale'?1:0)});
 if(!a.length)a=b.map(neutral);if(!b.length)b=a.map(neutral);
 if(a.length!==b.length||a.some((x,i)=>x.name!==b[i].name||x.a.length!==b[i].a.length))throw Error('Unsupported transform interpolation');
 return a.map((x,i)=>x.name+'('+x.a.map((v,j)=>(v+(b[i].a[j]-v)*p)+(x.name==='scale'?'':'px')).join(', ')+')').join(' ')||'none';
}
// Pure clock sampling; start and target cascade snapshots must be supplied
// by the caller. Unsupported changed transition properties fail closed.
export function sampleTransitions(before,after,elapsed){
 if(!Number.isFinite(elapsed)||elapsed<0)throw Error('Invalid motion clock');
 const result={...after},raw=after.transition??'none';
 if(raw==='none')return result;
 for(const item of split(raw)){
  const t=timing(split(item,' '));
  if(t.rest.length!==1)throw Error('Unsupported transition shorthand');
  const prop=t.rest[0],a=before[prop]??(prop==='opacity'?'1':prop==='transform'?'none':undefined),b=after[prop]??(prop==='opacity'?'1':prop==='transform'?'none':undefined);
  if(a===b)continue;
  if(!['opacity','transform'].includes(prop))throw Error('Unsupported changed transition '+prop);
  const p=t.duration===0?(elapsed>=t.delay?1:0):clamp((elapsed-t.delay)/t.duration);
  result[prop]=interpolateMotion(prop,a,b,easing(t.curve,p));
 }
 return result;
}
// Bounded authored infinite, normal-direction, single animation with complete
// endpoints. Each keyframe segment gets the CSS timing function.
export function sampleKeyframeAnimation(plan,style,env,elapsed){
 if(!plan?.effects||!Number.isFinite(elapsed)||elapsed<0)throw Error('Invalid animation clock');
 const raw=style.animation??'none';if(raw==='none')return {...style};
 const t=timing(split(raw,' '));
 if(t.duration<=0||t.rest.length!==2||!t.rest.includes('infinite'))throw Error('Unsupported animation shorthand');
 const name=t.rest.find(x=>x!=='infinite');
 const rule=plan.keyframes.filter(k=>k.name===name&&!k.media.some(q=>!mediaMatches(q,env))).at(-1);
 if(!rule)throw Error('Missing authored keyframes '+name);
 const frames=new Map();
 for(const f of rule.frames){
  const vals={};
  for(const d of f.declarations){if(d.important||!['opacity','transform'].includes(d.prop))throw Error('Unsupported keyframe declaration');vals[d.prop]=d.value;}
  for(const s of f.selectors){const offset=s==='from'?0:s==='to'?1:/^\d+(?:\.\d+)?%$/.test(s)?num(s.slice(0,-1))/100:NaN;if(!Number.isFinite(offset)||offset<0||offset>1)throw Error('Invalid keyframe offset');frames.set(offset,{...frames.get(offset),...vals});}
 }
 const keys=[...frames.keys()].sort((a,b)=>a-b);
 if(keys.length<2||keys[0]!==0||keys.at(-1)!==1)throw Error('Incomplete keyframe endpoints');
 const props=Object.keys(frames.get(0));
 if(!props.length||keys.some(k=>Object.keys(frames.get(k)).length!==props.length||props.some(p=>frames.get(k)[p]===undefined)))throw Error('Incomplete keyframe property');
 if(elapsed<t.delay)return {...style};
 const p=((elapsed-t.delay)%t.duration)/t.duration;
 const j=keys.findIndex(k=>k>p),lo=keys[j-1],hi=keys[j],v=easing(t.curve,(p-lo)/(hi-lo)),out={...style};
 for(const prop of props)out[prop]=interpolateMotion(prop,frames.get(lo)[prop],frames.get(hi)[prop],v);
 return out;
}

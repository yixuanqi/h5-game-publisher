// Lossless packing for the two authored CSS plans. Share strings across
// profiles, strip repeated JSON object keys, keep every declaration/order.
// Only the compiler's JSON domain is accepted: finite nonnegative integers,
// strings, booleans, null, arrays, plain objects. No runtime compression API.
export function packCssPlans(layout,paint){
 const strings=[],ids=new Map();
 const intern=s=>{if(!ids.has(s)){ids.set(s,strings.length);strings.push(s);}return ids.get(s);};
 function encode(v,depth=0){
  if(depth>128)throw Error('CSS plan nesting limit');
  if(v===null||typeof v==='boolean')return v;
  if(typeof v==='string')return -1-intern(v);
  if(typeof v==='number'){if(!Number.isSafeInteger(v)||v<0)throw Error('Invalid CSS plan number');return v;}
  if(Array.isArray(v))return [0,...v.map(x=>encode(x,depth+1))];
  if(v&&Object.getPrototypeOf(v)===Object.prototype){
   const out=[1];for(const [k,x] of Object.entries(v))out.push(intern(k),encode(x,depth+1));return out;
  }
  throw Error('Invalid CSS plan value');
 }
 const trees=[encode(layout),encode(paint)];
 return [1,strings,trees];
}
// Self-contained: emitted directly into the packaged CommonJS module.
export function decodeCssPlans(packed){
 if(!Array.isArray(packed)||packed.length!==3||packed[0]!==1||!Array.isArray(packed[1])||!Array.isArray(packed[2])||packed[2].length!==2)throw Error('Invalid compact CSS plan');
 const [,strings,trees]=packed;
 const str=i=>{if(!Number.isSafeInteger(i)||i<0||i>=strings.length||typeof strings[i]!=='string')throw Error('Invalid CSS plan string reference');return strings[i];};
 function decode(v,depth=0){
  if(depth>128)throw Error('CSS plan nesting limit');
  if(v===null||typeof v==='boolean')return v;
  if(typeof v==='number'&&Number.isSafeInteger(v))return v<0?str(-1-v):v;
  if(!Array.isArray(v))throw Error('Invalid compact CSS plan value');
  if(v[0]===0)return v.slice(1).map(x=>decode(x,depth+1));
  if(v[0]===1&&v.length%2===1){
   const out={};
   for(let i=1;i<v.length;i+=2){
    const key=str(v[i]);if(Object.prototype.hasOwnProperty.call(out,key))throw Error('Duplicate CSS plan key');
    Object.defineProperty(out,key,{value:decode(v[i+1],depth+1),writable:true,enumerable:true,configurable:true});
   }
   return out;
  }
  throw Error('Invalid compact CSS plan node');
 }
 const [layout,paint]=trees.map(x=>decode(x));
 return {layout,paint};
}
export function compactCssPlanSource(layout,paint){
 const packed=packCssPlans(layout,paint),roundtrip=decodeCssPlans(packed);
 if(JSON.stringify(roundtrip.layout)!==JSON.stringify(layout)||JSON.stringify(roundtrip.paint)!==JSON.stringify(paint))throw Error('CSS plan roundtrip mismatch');
 const literal=JSON.stringify(packed).replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
 return "'use strict';\nmodule.exports=("+decodeCssPlans.toString()+")("+literal+");\n";
}

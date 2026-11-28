import {transformMatrix} from './box-paint.mjs';
// Bounded absolute single-line decoration (e.g. menu diamond). The caller
// supplies independent typography metrics and the host padding-box geometry.
export function generatedTextCommand(item,inner,metrics){
 if(!item)return null;
 const s=item.style;
 if(s.position!=='absolute'||!['visible',undefined].includes(s.visibility)||s.right!==undefined||s.bottom!==undefined||s.width!==undefined||s.height!==undefined||s['text-shadow']&&s['text-shadow']!=='none')throw Error('Unsupported generated text layout');
 const edge=(v,base)=>{const m=String(v??'').match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(px|%)$/);if(v==='0')return 0;if(!m)throw Error('Unsupported generated inset');return Number(m[1])*(m[2]==='%'?base/100:1);};
 const {width,height,baseline,font,lang,letterSpacing,text}=metrics??{};
 if(![width,height,baseline,letterSpacing].every(Number.isFinite)||width<0||height<=0||text!==item.text||typeof font!=='string'||typeof lang!=='string')throw Error('Invalid generated font metrics');
 const rect={x:inner.x+edge(s.left,inner.width),y:inner.y+edge(s.top,inner.height),width,height};
 const opacity=Number(s.opacity??1);if(!Number.isFinite(opacity)||opacity<0||opacity>1)throw Error('Invalid generated opacity');
 return {op:'group',opacity,matrix:transformMatrix(s.transform??'none',rect,s['transform-origin']),commands:[{op:'text',text,font,lang,letterSpacing,x:rect.x,y:rect.y+baseline,color:s.color??'#000',...(metrics.kerning?{kerning:metrics.kerning}:{})}]};
}

import postcss from 'postcss';
import {calculate} from 'specificity';
import {expandRuntimeDeclaration} from '../runtime/css-declarations.mjs';
import {classifyPseudoElement} from './pseudo-element-policy.mjs';

const allowedAtRules=new Set(['keyframes','-webkit-keyframes','font-face','charset']);

export function compileRuntimeCssPlan(css,{paint=false,effects=false}={}){
  const root=postcss.parse(String(css)),rules=[],skippedPseudoElements=[],deferredPseudoRules=[],generatedRules=[],keyframes=[];let order=0;
  function visit(nodes,media=[]){
    for(const node of nodes){
      if(node.type==='rule'){
        for(const selector of node.selectors){
          const pseudo=classifyPseudoElement(selector);
          if(pseudo){
            skippedPseudoElements.push(selector);
            // Preserve authored declaration text and media for later paint work.
            deferredPseudoRules.push({selector,pseudo,media:[...media],declarations:(node.nodes||[]).filter(d=>d.type==='decl').map(d=>({prop:d.prop,value:d.value,important:!!d.important}))});
            if(effects&&['before','after'].includes(pseudo)){
              const host=selector.replace(/::?(before|after)$/i,'').trim();
              if(!host||host===selector)throw Error('Unsupported generated selector '+selector);
              const {A,B,C}=calculate(selector);
              const declarations=[];
              for(const d of node.nodes||[])if(d.type==='decl'){
                const expanded=expandRuntimeDeclaration(d.prop,d.value,{paint:true,effects:true});
                for(const [prop,value] of expanded)declarations.push({prop,value,important:!!d.important,order:++order});
              }
              generatedRules.push({selector:host,pseudo,media:[...media],specificity:[A,B,C],declarations});
            }
            continue;
          }
          const declarations=[];
          for(const decl of node.nodes||[]){
            if(decl.type!=='decl')continue;
            const expanded=expandRuntimeDeclaration(decl.prop,decl.value,{paint,effects});
            for(const [prop,value] of expanded)declarations.push({prop,value,important:!!decl.important,order:++order});
          }
          if(!declarations.length)continue;
          const {A,B,C}=calculate(selector);
          rules.push({selector,media:[...media],specificity:[A,B,C],declarations});
        }
      }else if(node.type==='atrule'&&node.name==='media'){
        visit(node.nodes||[],[...media,node.params]);
      }else if(effects&&node.type==='atrule'&&node.name==='keyframes'){
        keyframes.push({name:node.params,media:[...media],frames:(node.nodes||[]).filter(n=>n.type==='rule').map(n=>({selectors:n.selectors,declarations:(n.nodes||[]).filter(d=>d.type==='decl').map(d=>({prop:d.prop,value:d.value,important:!!d.important}))}))});
      }else if(node.type==='atrule'&&!allowedAtRules.has(node.name)){
        throw Error('Unsupported runtime CSS at-rule: '+node.name);
      }
    }
  }
  visit(root.nodes);
  return {
    schema:1,
    ...(paint?{paint:true}:{}),
    ...(effects?{effects:true,generatedRules,keyframes}:{}),
    rules,
    maxOrder:order,
    deferredPseudoRules,
    skippedPseudoElements:[...new Set(skippedPseudoElements)].sort()
  };
}

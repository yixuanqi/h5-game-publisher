const labels={
  'fan-attack':'ATK','fan-jump':'JUMP','fan-parry':'PARRY','fan-dash':'DASH',
  'fan-spell':'SPELL','fan-heal':'HEAL','fan-grapple':'HOOK','fan-swap':'SWAP','fan-seal':'SEAL'
};
const order=['fan-spell','fan-grapple','fan-seal','fan-dash','fan-parry','fan-swap','fan-heal','fan-attack','fan-jump'];

export function controlRects(width,height,visibleIds=[]){
  if(!(width>=320&&height>=180))throw Error('Diagnostic controls require landscape viewport');
  const size=Math.min(48,Math.floor(height*.14),Math.floor(width*.075));
  const gap=Math.max(5,Math.round(size*.12)),pad=12;
  const box=(id,label,x,y,w,h=w)=>({id,label,x,y,w,h});
  const joySize=Math.min(180,Math.floor(height*.44),Math.floor(width*.3));
  const visible=new Set(visibleIds);
  const selected=order.filter(id=>visible.has(id));
  const columns=3,rows=Math.ceil(selected.length/columns);
  const gridW=selected.length?columns*size+(columns-1)*gap:0;
  const gridX=width-pad-gridW;
  const gridY=height-pad-rows*size-Math.max(0,rows-1)*gap;
  const result=[box('joystick-zone','DRAG',pad,height-pad-joySize,joySize)];
  selected.forEach((id,index)=>{
    const row=Math.floor(index/columns),col=index%columns;
    result.push(box(id,labels[id],gridX+col*(size+gap),gridY+row*(size+gap),size));
  });
  if(visible.has('mobile-interact-btn')){
    const x=selected.length?gridX-size-gap:width-pad-size;
    result.push(box('mobile-interact-btn','USE',x,height-pad-size,size));
  }
  return result;
}

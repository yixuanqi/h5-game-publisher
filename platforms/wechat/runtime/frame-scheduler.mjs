// Native Mini Game frame scheduler with browser callback-time semantics.
// Keep this outside the shared bootstrap primitives until it is used by production hosts.
export function createFrameScheduler(canvas, performance, host=globalThis) {
  if(!performance||typeof performance.now!=='function')throw Error('Performance clock unavailable');
  const request=typeof canvas?.requestAnimationFrame==='function'
    ? canvas.requestAnimationFrame.bind(canvas)
    : (typeof host?.requestAnimationFrame==='function'?host.requestAnimationFrame.bind(host):null);
  const cancel=typeof canvas?.cancelAnimationFrame==='function'
    ? canvas.cancelAnimationFrame.bind(canvas)
    : (typeof host?.cancelAnimationFrame==='function'?host.cancelAnimationFrame.bind(host):null);
  if(!request||!cancel)throw Error('Native frame scheduler unavailable');
  let disposed=false;
  const pending=new Map();
  return Object.freeze({
    requestAnimationFrame(cb){
      if(typeof cb!=='function')throw TypeError('Frame callback required');
      if(disposed)return null;
      let id;
      id=request(()=>{
        pending.delete(id);
        if(!disposed)cb(performance.now());
      });
      pending.set(id,true);
      return id;
    },
    cancelAnimationFrame(id){
      pending.delete(id);
      return cancel(id);
    },
    dispose(){
      if(disposed)return;
      disposed=true;
      for(const id of pending.keys())cancel(id);
      pending.clear();
    }
  });
}

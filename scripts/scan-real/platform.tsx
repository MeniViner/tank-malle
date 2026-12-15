// Isolated, synthetic camera in Vite e2e mode. No auth or backend.
import {createRoot} from 'react-dom/client';
import {PhotoReader} from '../../src/components/scan/PhotoReader';
import {demoPhoto} from '../../src/lib/scan/fixtures';

if(import.meta.env.MODE!=='e2e')throw Error('e2e only');
const root=createRoot(document.getElementById('root')!);
const native=window.Worker;
const rows:Record<string,number>[]=[];
let row:Record<string,number>,start=0,workers=0,streams=0,kind:'pump'|'odometer'='pump';
const now=()=>performance.now()-start;
const caps={callback:!!HTMLVideoElement.prototype.requestVideoFrameCallback,
  quality:!!HTMLVideoElement.prototype.getVideoPlaybackQuality,canvas:!!HTMLCanvasElement.prototype.captureStream};
function report(status:string){
  const summary={status,caps,workers,streams,rows};
  Object.assign(window,{summary});
  console.log('CycleProbe '+JSON.stringify(summary));
}
window.Worker=class extends native{
  constructor(url:string|URL,options?:WorkerOptions){
    super(url,options);
    workers++;
    this.addEventListener('message',event=>{
      if(event.data.status==='read')row.candidate??=now();
      row.worker=now()-row.sent;
      row.firstWorker??=row.worker;
    });
  }
  postMessage(data:unknown,transfer:Transferable[]){
    row.usable??=now();
    row.sent=now();
    const before=performance.now();
    super.postMessage(data,transfer);
    row.transfer=performance.now()-before;
  }
  terminate(){workers--;super.terminate();}
} as typeof Worker;
const play=HTMLVideoElement.prototype.play;
HTMLVideoElement.prototype.play=function(){
  const current=row;
  this.requestVideoFrameCallback?.(()=>{current.presented=now();});
  return play.call(this);
};
Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>{
  const image=demoPhoto(kind);
  const canvas=document.createElement('canvas');
  canvas.width=image.width;canvas.height=image.height;
  const ctx=canvas.getContext('2d')!,pixels=ctx.createImageData(image.width,image.height);
  pixels.data.set(image.data);
  const stream=canvas.captureStream(20);
  streams++;
  const timer=setInterval(()=>{
    if(!stream.active){streams--;clearInterval(timer);return;}
    ctx.putImageData(pixels,0,0);
  },50);
  return stream;
}}});
const limit=2*Math.max(1,Math.min(22,Number(location.search.slice(1))||1));
function next(){
  kind=rows.length%2?'odometer':'pump';
  row={};
  start=performance.now();
  const deadline=setTimeout(()=>{root.unmount();setTimeout(()=>report('timeout'),150);},15000);
  root.render(<PhotoReader key={rows.length} cloudEnabled={false} kind={kind} autoOpen onAttempt={()=>{}}
    onRead={value=>{
      clearTimeout(deadline);
      row.delivery=now();
      if('odometer' in value?value.odometer!=='128450':value.total!=='287.60'||value.liters!=='40.000'){
        root.unmount();report('wrong');return;
      }
      rows.push(row);
      if(rows.length<limit)next();
      else{root.render(null);setTimeout(()=>report('ok'),200);}
    }}/>);
}
if(caps.canvas)next();else report('unsupported');

import {recognizeDisplay, type DisplayKind, type DisplayOptions, type DisplayResult, type FoundRegion, type ScanContext} from './engine';
import {luma} from './engine/image';

export type ScanFrame = {
  width:number; height:number; data:Uint8ClampedArray;
  kind:DisplayKind; context?:ScanContext; options?:DisplayOptions;
  live?:boolean; heldOdometer?:string;
};

type Anchor = {region:FoundRegion; signature:string; last:number; aspect:number; started:number};

// Use normalized geometry so the two live resolutions share one coordinate
// system. A cropped edge can hide a leading digit or a decimal. Skip it.
function currentWindow(frame:ScanFrame,r:FoundRegion) {
  const w=Math.ceil(r.width*frame.width*1.7), h=Math.ceil(r.height*frame.height*2.5);
  const x=Math.round(r.cx*frame.width-w/2), y=Math.round(r.cy*frame.height-h/2);
  if(x<0 || y<0 || x+w>frame.width || y+h>frame.height || w<48 || h<32 || w*h>100_000)return;
  const data=new Uint8ClampedArray(w*h*4);
  for(let j=0;j<h;j++){
    const offset=((y+j)*frame.width+x)*4;
    data.set(frame.data.subarray(offset,offset+w*4),j*w*4);
  }
  const image={width:w,height:h,data};
  // Normalize only a dim local window. Bound gain so that tiny noise is
  // not stretched into full-strength strokes. Do not change the source.
  const gray=luma(image);
  let min=255,max=0;
  for(const v of gray.data){min=Math.min(min,v);max=Math.max(max,v);}
  if(max-min<6)return;
  if(max-min<80){
    const gain=Math.min(8,180/(max-min));
    for(let i=0;i<gray.data.length;i++)data[i*4]=data[i*4+1]=data[i*4+2]=32+(gray.data[i]-min)*gain;
  }
  return image;
}

// One tracker per worker. The UI owns frame identity, freshness, expiry,
// offer and reset. No pixel buffers survive the call, even on a miss.
export function createFrameReader(){
  let anchor:Anchor|undefined;
  return (frame:ScanFrame):DisplayResult=>{
    const previous=anchor;
    anchor=undefined;
    const started=performance.now();
    const {kind,context,options,width,height}=frame;
    const full=recognizeDisplay(frame,kind,context,options);
    const last=context?.lastOdometer??0;
    if(!frame.live || kind!=='odometer' || !(last>0))return full;
    if(full.status==='read'){
      const region=full.regions?.[0];
      if(!full.review && region && Math.abs(region.angle)<10 && 'odometer' in full.values){
        const value=+full.values.odometer;
        if(value>=last && value<=last+5000)
          anchor={region,signature:'odo:'+full.values.odometer,last,aspect:width/height,started};
      }
      return full;
    }
    // Never hide a competing (even weak) result or override a failure.
    // Retry once on the next genuine empty frame, reserving timeout margin.
    if(full.pumpDetected || full.failure || full.candidates!==0 || !previous || frame.heldOdometer!==previous.signature ||
      last!==previous.last || Math.abs(previous.aspect-width/height)>.01 ||
      performance.now()-previous.started>6000)return full;
    try{
      const image=currentWindow(frame,previous.region);
      if(!image)return full;
      const retry=recognizeDisplay(image,kind,context,{accept:options?.accept});
      if(performance.now()-previous.started>7000)return full;
      // A competing interpretation must break A, gap, A continuity.
      // Do not turn this local veto into a new provider opportunity.
      if(retry.status!=='read')return retry.candidates?{status:'unreadable',candidates:retry.candidates}:full;
      if(retry.review || !('odometer' in retry.values) ||
        'odo:'+retry.values.odometer!==previous.signature)return {status:'unreadable',candidates:1};
      const row=retry.regions?.[0];
      if(!row || Math.abs(row.cx-.5)+row.width/2>.48 || Math.abs(row.cy-.5)+row.height/2>.48)return full;
      // Full-frame coordinates and timing only. No exportable ROI, no
      // independent automatic result and no anchor from the local retry.
      const {values,confidence}=retry;
      return {status:'read',values,confidence,review:'uncertain',
        ...(options?.sample?{sample:{guess:values,confidence,width,height,ms:Math.round(performance.now()-started),strips:[],thumb:null}}:{})};
    }catch{return full;}
  };
}

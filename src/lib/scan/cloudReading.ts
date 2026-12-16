import type { DisplayKind, DisplayReading, ScanContext } from './engine';
import { PRICE_MAX, PRICE_MIN } from './engine/read';
import { needsReview } from './confirmation';
import prompt from './cloudPrompt.json';
export const SCAN_MODEL = prompt.model;

export type Review = 'history'|'first'|'arithmetic'|'disagreement'|'precision';
export type Rejection = 'emptyResponse'|'json'|'schema'|'numeric'|'physical';
export type Transcript = {values:DisplayReading;price?:string|null;review?:Review};
export type VisualResult = {status:'candidate';candidate:Transcript}|{status:Rejection};

function decimal(value:unknown,whole:number,places:number){
  if(typeof value!=='string')return;
  const text=value.trim();
  if(!new RegExp('^[0-9]{1,'+whole+'}[.,][0-9]{1,'+places+'}$').test(text))return;
  // A comma with three trailing digits might instead group thousands.
  if(/,\d{3}$/.test(text))return;
  return text.replace(',','.');
}

export function decode(kind:DisplayKind,text:string):VisualResult {
  if(!text.trim())return {status:'emptyResponse'};
  let d:Record<string,unknown>;
  try{d=JSON.parse(text);}catch{return {status:'json'};}
  const keys=kind==='pump'?['total','liters','price']:['odometer'];
  if(!d||typeof d!=='object'||Array.isArray(d)||Object.keys(d).some(k=>!keys.includes(k))||
    keys.some(k=>k!=='price'&&typeof d[k]!=='string')||(d.price!=null&&typeof d.price!=='string')||
    /\\u/.test(text)||text.split(':').length-1!==Object.keys(d).length)return {status:'schema'};
  if(kind==='odometer'){
    const odometer=String(d.odometer).trim();
    return /^\d{1,7}$/.test(odometer)?{status:'candidate',candidate:{values:{odometer}}}:{status:'numeric'};
  }
  const total=decimal(d.total,5,2),liters=decimal(d.liters,3,3),price=d.price==null?null:decimal(d.price,2,2);
  if(!total||!liters||price===undefined)return {status:'numeric'};
  return {status:'candidate',candidate:{values:{total,liters},price}};
}

export function validate(candidate:Transcript,context:ScanContext):VisualResult {
  const {values:v,price}=candidate;
  let review:Review|undefined;
  if('odometer' in v){
    if(+v.odometer<=0||+v.odometer>=3000000)return {status:'physical'};
    const last=context.lastOdometer??0;
    if(needsReview({odometer:String(+v.odometer)},last))review=last>0?'history':'first';
  }else{
    const amount=+v.total,volume=+v.liters,implied=amount/volume;
    if(!(volume>0&&volume<=500&&amount>0)|| (context.tankCapacity&&volume>context.tankCapacity*1.05)||
      implied<PRICE_MIN||implied>PRICE_MAX)return {status:'physical'};
    const unit=price?+price:Math.round(implied*100)/100;
    if(unit<PRICE_MIN||unit>PRICE_MAX)return {status:'physical'};
    const places=v.liters.split('.')[1].length;
    if(Math.abs(amount-volume*unit)>.005+unit*.5*10**-places+1e-8)review='arithmetic';
    else if(places<2||v.total.split('.')[1].length!==2||price?.split('.')[1].length===1)review='precision';
  }
  return {status:'candidate',candidate:{...candidate,review}};
}

export function transcribe(kind:DisplayKind,text:string,context:ScanContext):VisualResult{
  const result=decode(kind,text);
  return result.status==='candidate'?validate(result.candidate,context):result;
}

// Compatibility view for callers that can only consume an automatic result.
export function parseCloudReading(kind: DisplayKind,text:string,context:ScanContext): DisplayReading|null {
  const result=transcribe(kind,text,context);
  if(result.status!=='candidate'||result.candidate.review)return null;
  const v=result.candidate.values;
  return 'odometer' in v?{odometer:String(+v.odometer)}:v;
}

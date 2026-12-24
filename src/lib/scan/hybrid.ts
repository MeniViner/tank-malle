import type { DisplayReading } from './engine';
import type { Gray } from './engine/image';
import type { Review, Rejection, Transcript } from './cloudReading';
import {shekel} from '../format';
import {needsReview} from './confirmation';

export type CloudFailure=Rejection|'disabled'|'account'|'policy'|'consent'|'offline'|'noRegion'|'lowInformation'|
  'auth'|'appCheck'|'owner'|'preparation'|'provider'|'rate'|'quota'|'timeout'|'abort'|'network';
export type CloudEvent=CloudFailure|'requested'|'response'|'candidate'|Review|'delivered'|'confirmed';
export type Outcome={status:'candidate';candidate:Transcript}|{status:CloudFailure};
export function gate(g:{enabled:boolean;account:boolean;policy?:boolean;consent?:boolean;online:boolean;crop?:Gray}):CloudFailure|undefined{
  if(!g.enabled)return 'disabled';
  if(!g.account)return 'account';
  if(g.policy===false)return 'policy';
  if(g.consent===false)return 'consent';
  if(!g.online)return 'offline';
  if(!g.crop)return 'noRegion';
  const {width,height,data}=g.crop;
  if(width<32||height<12||width>960||height>300||data.length!==width*height)return 'lowInformation';
  let edges=0;
  for(let i=1;i<data.length;i++)if(i%width&&Math.abs(data[i]-data[i-1])>=12)edges++;
  if(edges<height*1.5||edges>data.length*.55)return 'lowInformation';
}
export function classify(error:unknown):CloudFailure{
  const e=error as {name?:string;code?:string;customErrorData?:{status?:number};status?:number};
  const status=e?.customErrorData?.status??e?.status;
  if(e?.name==='AbortError')return 'abort';
  if(e?.name==='TimeoutError'||status===408||e?.code==='AI/timeout')return 'timeout';
  if(e?.code==='quota-exceeded'||e?.code==='RESOURCE_EXHAUSTED')return 'quota';
  if(status===429)return 'rate';
  if(status===403)return 'policy';
  if(status===401)return 'auth';
  if(error instanceof TypeError&&!status)return 'network';
  return 'provider';
}
export function hybrid(candidate:Transcript,last:number,local?:DisplayReading|null):Review|undefined{
  const v=candidate.values;
  if(local){
    const same='odometer' in v?'odometer' in local&&+local.odometer===+v.odometer:
      'total' in local&&+v.total===+local.total&&+v.liters===+local.liters;
    if(!same)return 'disagreement';
  }
  return candidate.review??(needsReview(v,last)?last>0?'history':'first':undefined);
}
// A rounded display amount cannot identify the exact reading the driver rejected.
export const reviewKey=(v:DisplayReading)=>'odometer' in v?'odo:'+v.odometer:'pump:'+v.total+'|'+v.liters;
export const display=(v:DisplayReading)=>'odometer' in v?v.odometer+' ק״מ':shekel(Number(v.total))+' · '+v.liters+' ליטר';

// Only a generation consumes the budget. A preflight miss gets a cooldown.
// Preserve an intermittent local observation long enough for temporal recovery.
export function recoveryPolicy(input:{enabled:boolean;online:boolean;usable:boolean;spent:boolean;
  pendingLocal:boolean;read:boolean;cooldown:boolean}){
  if(input.read)return 'local';
  if(input.spent)return 'spent';
  if(input.pendingLocal)return 'waitLocal';
  if(!input.enabled)return 'disabled';
  if(!input.online)return 'offline';
  if(!input.usable)return 'noRegion';
  return input.cooldown?'cooldown':'request';
}

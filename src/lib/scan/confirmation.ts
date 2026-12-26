import type { DisplayReading, DisplayResult } from './engine';

export type Diagnostic = 'automatic'|'confirmed'|'cloud'|'manual'|'invalid'|'empty'|'weak'|
  'conflict'|'timeout'|'expired'|'cancelled'|'unsupported'|'worker'|'duplicate'|'hold'|'gap'|'suggest';
export type Evidence = {
  id:number; start:number; done:number; signature:string; gap:boolean;
  continuous:boolean; review:boolean;
};
type Decision = {
  action:'hold'|'gap'|'deliver'|'suggest'|'expired'|'duplicate'|'conflict'|'reset';
  next?: Evidence;
};

export function needsReview(v:DisplayReading,last:number) {
  if(!('odometer' in v))return false;
  const value=Number(v.odometer);
  // Journal dates can be historical and instruments can be replaced. Ask, never clamp.
  return last>0 ? value<last || value>last+5000 : v.odometer.length<=4;
}

// Only explicitly measured, back-to-back worker time can qualify for slow
// recovery. No extension of automatic acceptance, cloud waits or pump pairs.
export function decide(previous:Evidence|undefined, result:DisplayResult, id:number,
  captured:number, now:number, last:number, dispatched?:number,
  live?:{frames:number;elapsedMs:number}):Decision {
  if(![captured,now,id].every(Number.isFinite) || now-captured>=8000 || now<captured ||
    (dispatched!==undefined && (dispatched<captured || dispatched-captured>750)))
    return {action:'expired'};
  if(previous && id<=previous.id)return {action:'duplicate',next:previous};
  const continuous=dispatched!==undefined && (!previous ||
    (previous.continuous && captured>=previous.done && dispatched-previous.done<=750));
  const age=previous?now-previous.start:0;
  const slow=age>=8000;
  const expired=previous && (captured<previous.done || (slow &&
    (!continuous || age>=20000 || !previous.signature.startsWith('odo:') || !(last>0))));
  const prior=expired?undefined:previous;
  if(result.status==='unreadable'){
    if(prior && !prior.gap && prior.signature.startsWith('odo:') && last>0 && result.candidates===0 && !result.failure)
      return {action:'gap',next:{...prior,id,gap:true,done:now,continuous}};
    return {action:result.candidates?'conflict':'reset'};
  }
  const v=result.values;
  if('total' in v && !(Number(v.total)>0 && Number(v.liters)>0))return {action:'reset'};
  if('odometer' in v && !/^\d{4,7}$/.test(v.odometer))return {action:'reset'};
  const signature='odometer' in v?'odo:'+v.odometer:JSON.stringify([v.total,v.liters]);
  const review=reviewReason(v,last,result.review)!=='none';
  const next={id,start:captured,done:now,signature,gap:false,continuous,review};
  // A changed observation breaks the streak. Do not silently deliver
  // the next matching pair immediately after a competing reading.
  if(prior&&prior.signature!==signature)next.review=true;
  // A slow live pump session may finish without a second matching frame.
  // Offer only the current, fresh, unchallenged read for explicit review.
  // Never recover an old best sample or promote a single frame to delivery.
  if(!previous && 'total' in v && !review && live && live.frames>=4 && live.elapsedMs>=5000)
    return {action:'suggest'};
  if(!prior || prior.signature!==signature)
    return {action:expired?'expired':prior?'conflict':'hold',next};
  // A gap requires a fresh pair, but it cannot clear a challenge in this streak.
  if(prior.gap && (review || prior.review))return {action:'hold',next:{...next,review:true}};
  return {action:prior.gap || slow || review || prior.review?'suggest':'deliver'};
}

export function diagnostic(result:DisplayResult, action:Decision['action'],hadEvidence=false):Diagnostic {
  if(result.status==='unreadable'){
    if(result.failure)return result.failure;
    if(result.candidates)return hadEvidence?'conflict':'weak';
    return result.candidates===0?'empty':'invalid';
  }
  return action==='deliver'?'automatic':action==='reset'?'invalid':action;
}

export function reviewReason(value:DisplayReading,last:number,review?:'rival'|'uncertain'|'arithmetic'){
  return review ?? (needsReview(value,last)?last>0?'history':'first':'none');
}

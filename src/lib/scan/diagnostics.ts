// Explicit local opt-in. Never accept arbitrary labels or scan values.
import type { Diagnostic } from './confirmation';
import type { CloudEvent } from './hybrid';
type Metric=CloudEvent|Diagnostic|'acquired'|'firstFrame'|'callback'|'playback'|'black'|'workerMs'|'candidate'|
  'offer'|'confirmMs'|'applied'|'eligible'|'preflight'|'generated'|'answer'|'miss'|'rejected';
const events:[number,Metric,number][]=[];
export function measure(key:Metric,n=1){
  try {
    if(import.meta.env.MODE!=='e2e'||localStorage.getItem('tm.scan.debug')!=='1')return;
    events.push([Math.round(performance.now()),key,Math.max(0,Math.min(600000,Math.round(n)))]);
    if(events.length>400)events.shift();
    Object.assign(window,{scanDiagnostics:()=>JSON.stringify(events)});
  }catch{ /* private browsing */ }
}

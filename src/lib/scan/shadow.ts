// Offline evaluation only. No imports from production providers or the UI.
// A session owns its budget. A reply can never authorize delivery.
import {gate,hybrid} from './hybrid';
import {transcribe} from './cloudReading';
import type {DisplayResult,DisplayKind,ScanContext} from './engine';
import type {Gray} from './engine/image';
import {displayCloudCrop} from './engine/cloudCrop';
import {scanPhoto} from './engine/read';
import type {RGBA} from './engine/image';

type Adapter=(kind:DisplayKind,pixels:Gray,signal:AbortSignal)=>Promise<string>;
export function shadowSession(adapter?:Adapter,timeout=1500){
  let spent=false;
  return async function verify(image:RGBA,kind:DisplayKind,context:ScanContext,local:DisplayResult,signal:AbortSignal){
    if(!adapter)return 'disabled';
    if(signal.aborted)return 'abort';
    if(local.status!=='read'||!local.review)return 'local';
    if(spent)return 'spent';
    const crop=displayCloudCrop(image,scanPhoto(image,kind,context));
    if(!crop||gate({enabled:true,account:true,online:true,crop}))return 'noRegion';
    spent=true;
    const controller=new AbortController();
    const cancel=()=>controller.abort();
    signal.addEventListener('abort',cancel,{once:true});
    const timer=setTimeout(cancel,timeout);
    try{
      const stop=new Promise<null>(resolve=>controller.signal.addEventListener('abort',()=>resolve(null),{once:true}));
      const raw=await Promise.race([stop,adapter(kind,crop,controller.signal)]);
      if(signal.aborted)return 'abort';
      if(raw===null||controller.signal.aborted)return 'timeout';
      const result=transcribe(kind,raw,context);
      if(result.status!=='candidate')return result.status;
      return hybrid(result.candidate,context.lastOdometer??0,local.values)==='disagreement'?'disagreement':'agreementReview';
    }catch{return signal.aborted?'abort':controller.signal.aborted?'timeout':'failed';}
    finally{clearTimeout(timer);signal.removeEventListener('abort',cancel);}
  };
}

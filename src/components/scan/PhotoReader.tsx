import { display, hybrid, recoveryPolicy, reviewKey } from '../../lib/scan/hybrid';
import type { Review } from '../../lib/scan/cloudReading';
import { cloudPilot, ownerCloudBuild } from '../../lib/scan/cloudPilot';
import { measure } from '../../lib/scan/diagnostics';
import { tunedAccept } from '../../lib/scan/engine/accept';
import type { ResponseCode, Trace } from '../../lib/scan/sampleStats';
import { decide, diagnostic, reviewReason, type Diagnostic, type Evidence } from '../../lib/scan/confirmation';
import { recordScanTiming } from '../../lib/scan/scanTiming';
import { LiveCamera } from './LiveCamera';
import { useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties, type Ref } from 'react';
import { Button } from '../Button';
import { CameraIcon, PhotoIcon } from '../icons';
import { MAX_PIXELS, type FoundRegion, type Accept, type DisplayKind, type DisplayReading, type DisplayResult, type ScanContext } from '../../lib/scan/engine';
import type { ScanAttempt } from '../../lib/scan/samples';
import { nativeBuild } from '../../lib/native/platform';
import { readPhotoMetadata, type PhotoMetadata } from '../../lib/scan/photoMetadata';

/**
 * The photo itself is read in a worker and dropped. With `onAttempt`, each attempt (a camera
 * session, a chosen file) is reported with the rows the engine cut out, for `lib/scan/samples`.
 * `context` (last odometer, tank size) helps the reader choose between rows; it is optional.
 */
export type PhotoReaderControls = { closeCamera: () => boolean; manual:()=>void };

const pumpInOdometer = "זוהתה משאבה. לצילום קילומטראז׳ כוונו למד המרחק ברכב";

export function PhotoReader({ onDiagnostic,cloudEnabled,kind,autoOpen=false,onRead,onPhotoMetadata,context,onAttempt,accept,controlsRef }: { onDiagnostic?:(event:Diagnostic)=>void;cloudEnabled:boolean;kind:DisplayKind;autoOpen?:boolean;onRead:(values:DisplayReading,live:boolean)=>void;
  /** Where and when a chosen photo was taken (EXIF), read on the device; not called for camera frames. */
  onPhotoMetadata?:(metadata:PhotoMetadata,kind:DisplayKind,live?:boolean)=>void;context?:ScanContext;onAttempt?:(attempt:ScanAttempt)=>void;accept?:Partial<Accept>|null;controlsRef?:Ref<PhotoReaderControls> }) {
  const [cameraOpen,setCameraOpen]=useState(autoOpen),[busy,setBusy]=useState(false),[preview,setPreview]=useState<string|null>(null),[aspect,setAspect]=useState<number|null>(null),[found,setFound]=useState<FoundRegion[]|null>(null),[message,setMessage]=useState('');
  const generation=useRef(0),worker=useRef<Worker|null>(null),pending=useRef<((result:DisplayResult)=>void)|null>(null);
  const [hint,setHint]=useState('');
  const evidence=useRef<Evidence|undefined>(undefined);
  const [offer,setOffer]=useState<{value:string;alternative?:string;choices?:string[];reject:()=>void;confirm:(value?:string)=>void}|null>(null);
  useLayoutEffect(()=>{if(offer)trace.current.presented=true;},[offer]);
  const offerTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const journal=(context?.lastOdometer??0)>0,report=useRef(onAttempt),finish=useRef(()=>{});
  const cloudRequest = useRef<AbortController | null>(null);
  const [readingCloud, setReadingCloud] = useState(false);
  const [cloudMiss, setCloudMiss] = useState(false);
  const threshold=tunedAccept(accept)[kind==='pump'?'pump':journal?'odometer':'odometerFirst'];
  const trace=useRef<Trace>({threshold});
  const still=useRef<((response:ResponseCode)=>void)|null>(null);
  const blocked=useRef({value:'',until:0});
  // Vehicle/account changes remount the form. Journal hydration (or a photo
  // timestamp moving the date) must not cancel a pump worker or its live pair.
  const scope=JSON.stringify([kind,cloudEnabled,kind==='odometer'?context?.lastOdometer:null,context?.tankCapacity]);
  const hints=JSON.stringify([context?.pricePerLiter,threshold]);
  const previousScope=useRef(scope),previousHints=useRef(hints);
  const sharingRevision = useRef(0);
  function resetSource(){
    invalidateFrames();setBusy(false);setPreview(null);setFound(null);
  }
  useLayoutEffect(() => {
    if (Boolean(report.current) !== Boolean(onAttempt)) sharingRevision.current++;
    // A selected photo already owns a snapshot of the recognition hints.
    // Loading a price or tuning threshold in the background must not discard
    // its in-flight result or an explicit review. Live evidence still resets
    // when hints change; hard context/permission changes always cancel.
    if(previousScope.current!==scope || (previousHints.current!==hints && !still.current)){
      resetSource();
    }
    previousScope.current=scope;
    previousHints.current=hints;
    report.current = onAttempt;
    finish.current = () => {generation.current++;endCamera();cancel();};
  });
  // Each camera attempt ends on a read, an explicit retry, or close. Keep its best sample.
  const camera=useRef<{start:number;frames:number;best:DisplayResult|null;retryCloudAfter:number;cloudReading?:DisplayReading|null;sharingRevision:number}|null>(null);
  function endCamera(read:DisplayResult|null=null,confirmed=false,response:ResponseCode=read?(confirmed?'confirmed':'auto'):'abandoned'){
    const session=camera.current;camera.current=null;
    if(!session||session.sharingRevision!==sharingRevision.current)return;
    if(!session.frames&&!pending.current&&!read)return;
    const result:DisplayResult|null=read??session.best;
    recordScanTiming(session.start, 'camera', kind, response==='auto', session.cloudReading !== undefined);
    try { report.current?.({kind,source:'camera',result,trace:{...trace.current,response,presented:trace.current.presented||response==='auto'},...(confirmed?{confirmed:true}:{}),cloudReading:session.cloudReading,frames:session.frames,seconds:(Date.now()-session.start)/1000,journal}); } catch { /* Optional diagnostics cannot veto a read. */ }
  }
  function cancel(failure:'timeout'|'worker'|'cancelled'='cancelled'){
    if(failure==='cancelled'&&cloudRequest.current)measure('abort');
    if(failure==='cancelled' && (pending.current||offerTimer.current||cloudRequest.current))onDiagnostic?.(failure);
    if(failure==='cancelled'){still.current?.("cancelled");still.current=null;}
    clearTimeout(offerTimer.current);
    offerTimer.current=undefined;
    evidence.current=undefined;
    cloudRequest.current?.abort();worker.current?.terminate();worker.current=null;pending.current?.({status:'unreadable',failure});pending.current=null;}
  function closeCamera() {
    if (!cameraOpen) return false;
    generation.current++;
    endCamera(null,false,'cancelled');
    cancel();
    setCameraOpen(false);
    setCloudMiss(false);
    setHint('');
    setOffer(null);
    setMessage('');
    return true;
  }
  // Changing the crop must not grant another cloud generation.
  function invalidateFrames(){
    generation.current++;
    cancel();
    setHint('');
    setOffer(null);
    if(camera.current){
      trace.current.presented=false;
      camera.current.best=null;
      if(camera.current.cloudReading)camera.current.cloudReading=null;
    }
    if(camera.current?.cloudReading===null)setCloudMiss(true);
  }
  function requestReview(reading:DisplayReading,deliver:(selected:DisplayReading)=>void,alternative?:DisplayReading,choices?:readonly string[]){
    const start=performance.now(),token=generation.current;
    const key=reviewKey(reading);
    const value='odometer' in reading?reading.odometer:display(reading);
    if(blocked.current.value===key && start<blocked.current.until)return;
    measure('offer');
    const timer=setTimeout(()=>dismiss('expired'),10000);
    const current=()=>token===generation.current && offerTimer.current===timer;
    function dismiss(response:'expired'|'rejected'){
      if(!current())return;
      blocked.current={value:key,until:performance.now()+15000};
      measure(response);
      if(response==='expired')onDiagnostic?.('expired');
      still.current?.(response);
      // Preserve the one-generation budget for this stream.
      const session=camera.current;
      endCamera(null,false,response);
      if(session)camera.current={...session,frames:0,best:null,start:Date.now(),cloudReading:session.cloudReading===undefined?undefined:null};
      invalidateFrames();
      setMessage('אפשר לבחור תמונה אחרת או להקליד ידנית');
    }
    offerTimer.current=timer;
    const options='odometer' in reading && choices?.length ? [...new Set([value,...choices])].slice(0,3) : undefined;
    setOffer({value,choices:options,alternative:alternative?display(alternative):undefined,reject:()=>dismiss('rejected'),confirm:(selected)=>{
      if(!current()||document.hidden)return;
      if(performance.now()-start>=10000){dismiss('expired');return;}
      measure('confirmMs',performance.now()-start);
      clearTimeout(timer);offerTimer.current=undefined;setOffer(null);deliver(selected && options?.includes(selected) ? {odometer:selected} : reading);
    }});
  }
  useLayoutEffect(()=>{
    const interrupt=()=>{
      if(!still.current && offerTimer.current===undefined)return;
      resetSource();
    };
    const hidden=()=>{if(document.hidden)interrupt();};
    window.addEventListener('pagehide',interrupt);
    document.addEventListener('visibilitychange',hidden);
    return ()=>{window.removeEventListener('pagehide',interrupt);document.removeEventListener('visibilitychange',hidden);};
  });
  function captureFailure(code:'invalid'|'timeout'){
    measure(code);
    if(!camera.current?.frames){
      trace.current={threshold,capture:'live',stage:cloudEnabled?'eligible':'off'};
      camera.current={start:Date.now(),frames:0,best:null,retryCloudAfter:0,sharingRevision:sharingRevision.current};
    }
    endCamera({status:'unreadable',failure:code},false,'failed');
  }
  function retryCamera() {
    // Keep the zoom and stream. Finish the measured attempt and discard any
    // pending local frame before the next attempt can use a fresh crop.
    generation.current++;
    cancel();
    endCamera();
    setHint('');
    setOffer(null);
    setCloudMiss(false);
  }
  useImperativeHandle(controlsRef, () => ({ closeCamera,manual:()=>{measure('manual');still.current?.('manual');endCamera(null,false,'manual');generation.current++;cancel();onDiagnostic?.('manual');} }));
  useLayoutEffect(()=>()=>finish.current(),[]);
  function scan(image:ImageData,sample:boolean,live:boolean):Promise<DisplayResult> {
    return new Promise(resolve=>{
      if(!worker.current)worker.current=new Worker(new URL('../../lib/scan/display.worker.ts',import.meta.url),{type:'module'});
      const owner=worker.current,started=performance.now();
      measure('eligible',Number(cloudEnabled));
      const timeout=setTimeout(()=>cancel('timeout'),live?8000:45000);
      pending.current=result=>{clearTimeout(timeout);measure('workerMs',performance.now()-started);
        measure('candidate',result.status==='read'?1:result.candidates??0);resolve(result);};
      worker.current.onmessage=(event:MessageEvent<DisplayResult>)=>{if(worker.current!==owner)return;pending.current?.(event.data);pending.current=null;};
      worker.current.onerror=()=>{if(worker.current===owner)cancel('worker');};
      const prior=evidence.current;
      const heldOdometer=live && kind==='odometer' && trace.current.decision==='hold' &&
        prior && !prior.review && !prior.gap ? prior.signature : undefined;
      try { owner.postMessage({width:image.width,height:image.height,data:image.data,kind,context,live,heldOdometer,options:{sample,accept,cloudCrop:cloudEnabled}},[image.data.buffer]); } catch { cancel('worker'); }
    });
  }
  async function fallback(result: DisplayResult, active: () => boolean, onGenerate: () => void) {
    const crop = result.cloudCrop;
    if (!active())return;
    if (!cloudEnabled){measure(cloudPilot||ownerCloudBuild?'account':'disabled');return;}
    if (!navigator.onLine){measure('offline');return;}
    if (!crop){measure('noRegion');return;}
    let review:Review|undefined;
    let generated=false;
    trace.current.stage='preflight';measure('preflight');
    const controller = new AbortController();
    cloudRequest.current = controller;
    setReadingCloud(true);
    const abort = () => controller.abort();
    const visibility = () => { if (document.hidden) abort(); };
    window.addEventListener('pagehide', abort);
    document.addEventListener('visibilitychange', visibility);
    const timeout = setTimeout(()=>{measure('timeout');abort();}, 15000);
    const aborted = new Promise<undefined>(resolve => controller.signal.addEventListener('abort', () => resolve(undefined), { once: true }));
    try {
      const request = async () => {
        const { cloudScan } = await import('../../lib/scan/cloudScan');
        if (!active() || controller.signal.aborted) return undefined;
        return cloudScan(kind, crop, context ?? {}, controller.signal, ()=>{if(active() && !controller.signal.aborted){
          generated=true;
          measure("generated");
          trace.current.stage="generated";
          onGenerate();
        }},event=>{
          if(!active()||controller.signal.aborted)return;
          measure(event);
          if(event==='history'||event==='first'||event==='arithmetic'||event==='precision')review=event;
        });
      };
      const answer=await Promise.race([request(), aborted]);
      if(active()){
        measure(answer?'answer':'miss');
        if(answer){
          trace.current.stage='answer';
          trace.current.reason=hybrid({values:answer,review},context?.lastOdometer??0,result.sample?.guess??result.localCandidate)??'none';
        }
        else if(generated)trace.current.stage='miss';
      }
      return answer;
    } catch {
      if(active())measure('preparation');
      return undefined;
    } finally {
      clearTimeout(timeout);
      window.removeEventListener('pagehide', abort);
      document.removeEventListener('visibilitychange', visibility);
      if (cloudRequest.current === controller) {
        cloudRequest.current = null;
        setReadingCloud(false);
      }
    }
  }
  async function frame(image:ImageData,isActive:()=>boolean,id:number,captured:number) {
    if(offerTimer.current!==undefined || !isActive())return false;
    if(!camera.current || !camera.current.frames)trace.current={threshold,stage:cloudEnabled?'eligible':'off',capture:'live'};
    camera.current??={start:Date.now(),frames:0,best:null,retryCloudAfter:0,sharingRevision:sharingRevision.current};
    const sample = Boolean(report.current) && camera.current.sharingRevision === sharingRevision.current;
    const dispatched=performance.now();
    const token=generation.current,result=await scan(image,sample,true);
    if(token!==generation.current||!isActive())return false;
    const session=camera.current;
    if(session){session.frames++;if(!session.best||result.status==="read"||result.sample&&(result.sample.confidence??-1)>=(session.best?.sample?.confidence??-1))session.best=result;}
    const hadEvidence=!!evidence.current;
    const decision=decide(evidence.current,result,id,captured,performance.now(),context?.lastOdometer??0,dispatched);
    evidence.current=decision.next;
    trace.current.decision=decision.action;
    if(decision.action!=='deliver')measure(decision.action==='reset'?'invalid':decision.action);
    if(result.status==='read'){
      const why=reviewReason(result.values,context?.lastOdometer??0,result.review);
      trace.current.reason=decision.action==='suggest'&&why==='none'?'temporal':why;
      if(blocked.current.value===reviewKey(result.values) && performance.now()<blocked.current.until){
        evidence.current=undefined;return false;
      }
    }
    const event=diagnostic(result,decision.action,hadEvidence);
    if(event!=='automatic')onDiagnostic?.(event);
    if(result.status==='unreadable' && result.pumpDetected){
      evidence.current=undefined;
      setHint(pumpInOdometer);
      return false;
    }
    if(hint===pumpInOdometer)setHint('');
    if(event==='conflict'||event==='weak')setHint('מחפשים קריאה ברורה · מרכזו צג אחד');
    if(event==='timeout')setHint('נסו תמונה מהגלריה');

    // A selected history-ranked alternative is a human-entered reading, not
    // a verified raw engine match; keep the original optical evidence intact.
    const deliverReviewedChoice=(selected:DisplayReading)=>{
      if(token!==generation.current||!isActive())return;
      generation.current++;
      measure('manual');onDiagnostic?.('manual');
      endCamera(result,false,'manual');
      onPhotoMetadata?.({takenAt:null,position:null},kind,true);
      onRead(selected,true);
    };
    if(result.status==='read'){
      const deliver=(explicit=false)=>{
        if(token!==generation.current||!isActive())return;
        generation.current++;
        clearTimeout(offerTimer.current);
        offerTimer.current=undefined;
        measure(explicit?'confirmed':'automatic');
        onDiagnostic?.(explicit?'confirmed':'automatic');
        endCamera(result,explicit);
        onPhotoMetadata?.({takenAt:null,position:null},kind,true);
        onRead(result.values,true);
      };
      if(decision.action==='deliver'){deliver();return true;}
      if(decision.action==='suggest'){
        requestReview(result.values,selected=>{
          if(reviewKey(selected)===reviewKey(result.values)){deliver(true);return;}
          deliverReviewedChoice(selected);
        },undefined,result.odometerChoices);
      }
    }
    if(decision.action==='expired'||decision.action==='duplicate')return false;
    const recovery=recoveryPolicy({enabled:cloudEnabled,online:navigator.onLine,usable:!!result.cloudCrop,
      spent:session?.cloudReading!==undefined,pendingLocal:decision.action==='gap',read:result.status==='read',
      cooldown:Date.now()<(session?.retryCloudAfter??0)});
    if(recovery==='disabled')measure(cloudPilot||ownerCloudBuild?'account':'disabled');
    if(recovery==='offline'||recovery==='noRegion')measure(recovery);
    if(session&&recovery==='request'){
      const active = () => token === generation.current && isActive();
      const reading = await fallback(result, active, () => {
        if(active()){session.cloudReading = null;evidence.current=undefined;}
      });
      if (token !== generation.current) return false;
      if (!active()) {
        if (session.cloudReading === null) setCloudMiss(true);
        return false;
      }
      if (session.cloudReading === undefined) {
        // App Check, auth, or connectivity may be temporarily unavailable.
        // Only an actual generation uses this session's cloud attempt.
        session.retryCloudAfter = Date.now() + 15_000;
      }
      if (reading) {
        if(blocked.current.value===reviewKey(reading) && performance.now()<blocked.current.until){
          setCloudMiss(true);return false;
        }
        session.cloudReading=reading;

        const deliverCloud=(confirmed=false)=>{
          if(!active())return;
          generation.current++;
          clearTimeout(offerTimer.current);
          offerTimer.current=undefined;
          measure(confirmed?'confirmed':'cloud');
          onDiagnostic?.(confirmed?'confirmed':'cloud');
          session.cloudReading = reading;
          endCamera(result,confirmed);
          onPhotoMetadata?.({takenAt:null,position:null},kind,true);
          measure('delivered');onRead(reading,true);
        };
        if(trace.current.reason!=='none'){
          requestReview(reading,selected=>{
            if(reviewKey(selected)===reviewKey(reading))deliverCloud(true);else deliverReviewedChoice(selected);
          },trace.current.reason==='disagreement'?result.sample?.guess??result.localCandidate:undefined,result.odometerChoices);
          return false;
        }
        deliverCloud();
        return true;
      }
      if (session.cloudReading === null) setCloudMiss(true);
    }
    if(kind==='odometer' && result.status==='unreadable' && result.odometerChoices?.length &&
      session && session.frames>=2 && Date.now()-session.start>=5000 &&
      decision.action!=='gap' && token===generation.current && isActive()){
      trace.current.reason='uncertain';trace.current.decision='suggest';
      requestReview({odometer:result.odometerChoices[0]},deliverReviewedChoice,undefined,result.odometerChoices);
    }
    return false;
  }
  async function load(file?:File,native=false) {
    if(!file)return;
    setCloudMiss(false);
    const fileStarted = Date.now();
    const sharingAtStart = sharingRevision.current;
    const token=++generation.current;cancel();endCamera();setCameraOpen(false);setBusy(false);setPreview(null);setMessage('');setFound(null);setAspect(null);setOffer(null);
    trace.current={threshold,capture:native?'native':'gallery',decision:'single',stage:cloudEnabled?'eligible':'off'};
    let result:DisplayResult={status:'unreadable',failure:'invalid'},cloudReading:DisplayReading|null|undefined;
    const complete=(response:ResponseCode)=>{
      if(still.current!==complete)return;
      still.current=null;
      recordScanTiming(fileStarted,'file',kind,response==='auto',cloudReading!==undefined);
      if(sharingAtStart===sharingRevision.current){
        try{report.current?.({kind,source:'file',result,cloudReading,frames:1,seconds:(Date.now()-fileStarted)/1000,journal,
          trace:{...trace.current,response,presented:trace.current.presented||response==='auto'},confirmed:response==='confirmed'});}catch{ /* optional */ }
      }
    };
    still.current=complete;
    if(file.size>20_000_000 || !(/^image\/(jpeg|png|webp|heic|heif|avif)$/.test(file.type)||(!file.type&&/\.(jpe?g|png|webp|heic|heif|avif)$/i.test(file.name)))){complete('failed');setMessage('בחרו תמונה בגודל עד 20 MB.');return;}
    if(onPhotoMetadata)void readPhotoMetadata(file).then(metadata=>{if(token===generation.current)onPhotoMetadata(metadata,kind);});
    setBusy(true);const url=URL.createObjectURL(file);setPreview(url);
    try {
      const image=new Image();
      // WebKit can delay decode() for detached images by about a second.
      // The load event makes dimensions available; drawImage decodes pixels.
      await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(new Error('image'));image.src=url;});
      if(token!==generation.current)return;
      if(!image.naturalWidth||image.naturalWidth*image.naturalHeight>60_000_000)throw new Error('size');
      setAspect(image.naturalWidth/image.naturalHeight);
      const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');if(!ctx)throw new Error('canvas');
      // The whole photo at full size: a display is often a small part of it,
      // and shrinking the photo first would erase its digits.
      const ratio=Math.min(1,Math.sqrt(MAX_PIXELS/(image.naturalWidth*image.naturalHeight)));
      canvas.width=Math.floor(image.naturalWidth*ratio);canvas.height=Math.floor(image.naturalHeight*ratio);
      ctx.drawImage(image,0,0,canvas.width,canvas.height);
      const sample = Boolean(report.current) && sharingAtStart === sharingRevision.current;
      const scanned=await scan(ctx.getImageData(0,0,canvas.width,canvas.height),sample,false);
      canvas.width=canvas.height=0;
      if(token!==generation.current)return;
      result=scanned;
      if(result.status==='unreadable' && result.pumpDetected){
        complete('failed');
        setMessage('זו תמונת משאבה. בחרו תמונה של מד המרחק ברכב או חזרו ללשונית משאבה.');
        return;
      }
      const active = () => token === generation.current && document.visibilityState !== 'hidden';
      let generated = false;
      const suggestion = result.status === 'unreadable' ? await fallback(result, active, () => { generated = true; }) : undefined;
      cloudReading = generated ? (suggestion ?? null) : undefined;
      if (token !== generation.current) return;

      const deliverChoice=(selected:DisplayReading)=>{
        if(!active()||still.current!==complete)return;
        measure('manual');complete('manual');onDiagnostic?.('manual');onRead(selected,false);
      };
      const values=result.status==='read'?result.values:cloudReading;
      if(values){
        if(blocked.current.value===reviewKey(values) && performance.now()<blocked.current.until){
          complete('rejected');setMessage('ההצעה נדחתה. אפשר לבחור תמונה אחרת');return;
        }
        const deliver=(confirmed=false)=>{
          if(!active()||still.current!==complete)return;
          measure(confirmed?'confirmed':cloudReading?'cloud':'automatic');
          complete(confirmed?'confirmed':'auto');
          onDiagnostic?.(confirmed?'confirmed':cloudReading?'cloud':'automatic');
          if(cloudReading)measure('delivered');
          onRead(values,false);
        };
        if(result.status==='read')trace.current.reason=reviewReason(values,context?.lastOdometer??0,result.review);
        if(trace.current.reason!=='none'){
          requestReview(values,selected=>{
            if(reviewKey(selected)===reviewKey(values))deliver(true);else deliverChoice(selected);
          },trace.current.reason==='disagreement'?result.sample?.guess??result.localCandidate:undefined,result.odometerChoices);
          if(!offerTimer.current)complete('rejected');
          return;
        }
        if(result.status==='read'&&result.regions?.length){setFound(result.regions);await new Promise(resolve=>setTimeout(resolve,window.matchMedia('(prefers-reduced-motion: reduce)').matches?0:650));}
        deliver();return;
      }
      if(kind==='odometer' && result.odometerChoices?.length){
        trace.current.reason='uncertain';trace.current.decision='suggest';
        requestReview({odometer:result.odometerChoices[0]},deliverChoice,undefined,result.odometerChoices);
        if(!offerTimer.current)complete('rejected');
        return;
      }
      complete('failed');
      setMessage('הספרות עדיין לא ברורות מספיק. נסו לצלם מקרוב.');
    }catch{complete('failed');if(token===generation.current)setMessage('התמונה לא נפתחה. נסו תמונה אחרת.');}
    finally{if(token===generation.current){setBusy(false);setPreview(null);setFound(null);}URL.revokeObjectURL(url);}
  }
  async function takeSystemPhoto() {
    const token = ++generation.current;
    cancel();
    endCamera();
    setCloudMiss(false);
    setCameraOpen(false);
    setBusy(true);
    setMessage('');
    setHint('');
    setOffer(null);
    try {
      const { captureScanPhoto } = await import('../../lib/native/camera');
      if(token!==generation.current)return;
      const photo = await captureScanPhoto();
      if (token === generation.current && photo) await load(photo,true);
    } catch {
      if (token === generation.current) setMessage('המצלמה לא זמינה.');
    } finally {
      if (token === generation.current) setBusy(false);
    }
  }
  return <div className="scan-reader">
    {busy&&preview?<div className="scan-reading" data-testid="scan-reading" data-found={found?'true':undefined} aria-hidden="true">
      <div className="scan-reading-photo" style={aspect?{'--ar':aspect} as CSSProperties:undefined}><img src={preview} alt=""/>
        {found?found.map((region,i)=><span key={i} className="scan-found-box" data-testid="scan-found-box" style={{left:`${region.cx*100}%`,top:`${region.cy*100}%`,width:`${region.width*100}%`,height:`${region.height*100}%`,transform:`translate(-50%,-50%) rotate(${region.angle}deg)`,animationDelay:`${i*.12}s`}}/>):null}
      </div>
      {found?null:<><span className="scan-reading-grid"/><span className="scan-reading-beam"/></>}<span className="scan-reading-corners"/>
      <span className="scan-reading-label">{found?<>נמצא!</>:<><span className="scan-reading-dots"><i/><i/><i/></span>{readingCloud?'בודקים זיהוי נוסף…':'קוראים את הספרות…'}</>}</span></div>:
     cameraOpen ? <LiveCamera onFailure={captureFailure} waiting={!!offer} hint={readingCloud?'בודקים זיהוי נוסף…':hint} onDiagnostic={onDiagnostic} onReset={invalidateFrames} onFrame={frame} onClose={closeCamera}/> : null}
    {offer && <div className="scan-message" role="group" aria-label={kind==='pump'?'הצעת משאבה':'הצעת קילומטראז׳'}>
      <p role="status">{kind==='pump'?'בדקו את הסכום והליטרים מול המשאבה':offer.choices?'איזו קריאה מופיעה במד המרחק?':'הצעה בלבד · בדקו מול מד המרחק'}</p>
      {offer.alternative && (offer.alternative===offer.value
        ? <p>יש הבדל באגורות בין הזיהויים. בדקו את הסכום המדויק בטופס לפני השמירה.</p>
        : <p>הזיהוי המקומי שונה · <bdi>{offer.alternative}</bdi></p>)}
      {offer.choices ? <div className="scan-odometer-choices">{offer.choices.map(value=>
        <Button key={value} variant="secondary" size="sm" onClick={()=>offer.confirm(value)}><bdi>{value}</bdi> ק״מ</Button>)}</div> :
        <Button size="sm" onClick={()=>offer.confirm()}>אישור <bdi>{offer.value}</bdi>{kind==='odometer'?' ק״מ':''}</Button>}
      <Button size="sm" variant="ghost" onClick={offer.reject}>{offer.choices?'אף אחת מהן':'דחייה'}</Button>
      <Button size="sm" variant="ghost" onClick={()=>{offer.reject();blocked.current.until=0;setMessage("");}}>סריקה מחדש</Button>
    </div>}
    <div className="scan-sources">
      {!cameraOpen && !preview && <Button disabled={busy} onClick={() => { invalidateFrames();setMessage(''); setCameraOpen(true); }}>
        <CameraIcon size={20}/>פתיחת מצלמה
      </Button>}
      <label className="scan-photo-choice"><PhotoIcon size={17}/>מהגלריה
        <input className="sr-only" type="file" accept="image/*" aria-label={kind==='pump'?'תמונת משאבה':'תמונת קילומטראז׳'} onChange={e=>{void load(e.target.files?.[0]);e.target.value='';}}/>
      </label>
      {cameraOpen && !offer && cloudEnabled && cloudMiss && <Button variant="secondary" size="sm" onClick={retryCamera}>ניסיון נוסף</Button>}
      {nativeBuild ? <Button variant="ghost" size="sm" disabled={busy} onClick={() => void takeSystemPhoto()}>מצלמת המכשיר</Button> : null}
    </div>
    {message ? <p role="status" className="scan-message">{message}</p> : null}
    {(busy || readingCloud) && <p role="status" className="sr-only">קוראים את הספרות…</p>}
  </div>;
}

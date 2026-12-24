import { measure } from '../../lib/scan/diagnostics';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { black, playbackFrame } from '../../lib/scan/capture';
import type { Diagnostic } from '../../lib/scan/confirmation';
import { CameraView, type CameraStatus } from './CameraView';
import { cameraFrameCrop, createCameraZoom, digitalCrop } from './cameraZoom';
import type { CameraZoomState } from './cameraZoom';

/** The camera samples until two consecutive frames agree. Every effect owns
 * its stream, including late permission results and late zoom/read callbacks. */
export function LiveCamera({ onFailure,onFrame,onClose,onReset,onDiagnostic,waiting,hint }: { onFailure:(code:'invalid'|'timeout')=>void; waiting:boolean; hint:string; onDiagnostic?:(event:Diagnostic)=>void; onFrame:(image:ImageData,isActive:()=>boolean,id:number,captured:number)=>Promise<boolean>;onClose:()=>void;onReset:()=>void }) {
  const video=useRef<HTMLVideoElement>(null),frame=useRef(onFrame);
  const zoomControl=useRef<ReturnType<typeof createCameraZoom>|null>(null);
  const [zoom,setZoom]=useState<CameraZoomState|null>(null),[aspect,setAspect]=useState(4/3);
  const failure=useRef(onFailure),reset=useRef(onReset),paused=useRef(waiting),trace=useRef(onDiagnostic);
  const [guidance,setGuidance]=useState('');
  const [zoomSettling,setZoomSettling]=useState(false);
  useLayoutEffect(()=>{failure.current=onFailure;frame.current=onFrame;reset.current=onReset;paused.current=waiting;trace.current=onDiagnostic;});
  const [state,setState]=useState<CameraStatus>('opening');
  useEffect(()=>{
    const opened=performance.now();let first=true;
    let cancelled=false,ownedStream:MediaStream|null=null,timer:ReturnType<typeof setTimeout>|undefined;
    let zoomGeneration=0,settleUntil=0,sampledFrames=0;
    let settleTimer:ReturnType<typeof setTimeout>|undefined;
    const input=video.current;
    if(!input)return;
    let callback:number|undefined,track:MediaStreamTrack|undefined;
    let lastId=0,lastFrame=performance.now(),lastUseful=lastFrame,start=lastFrame;
    let processing=false,ready=false,sequence=0,invalid=0;
    let playbackTime=-1;
    let fallback=typeof input.requestVideoFrameCallback!=='function';
    function stop(){
      cancelled=true;
      clearTimeout(timer);
      clearTimeout(settleTimer);
      clearInterval(watch);
      if(callback!==undefined)input?.cancelVideoFrameCallback?.(callback);
      track?.removeEventListener('ended',ended);
      zoomControl.current?.dispose();
      zoomControl.current=null;
      ownedStream?.getTracks().forEach(t=>t.stop());
      ownedStream=null;
      if(input)input.srcObject=null;
    }
    function halt(status:CameraStatus){
      if(cancelled)return;
      stop();
      reset.current();
      if(status!=='paused')failure.current(status==='invalid'||status==='error'?'invalid':'timeout');
      setState(status);
    }
    function ended(){halt('error');}
    const background=()=>{if(document.visibilityState==='hidden')halt('paused');};
    const pagehide=()=>halt('paused');
    document.addEventListener('visibilitychange',background);
    window.addEventListener('pagehide',pagehide);
    const canvas=document.createElement('canvas'),context=canvas.getContext('2d',{willReadFrequently:true});
    // A stalled presentation callback never reaches sample(). A watchdog may
    // switch evidence sources or stop, but cannot manufacture an observation.
    const watch=setInterval(()=>{
      const now=performance.now();
      if(!ready){if(now-start>=12000)halt('error');return;}
      if(paused.current){lastFrame=lastUseful=now;return;}
      if(now-start>=60000){halt('limit');return;}
      if(zoomControl.current?.getState().busy||now<settleUntil){lastFrame=lastUseful=now;return;}
      if(processing)return;
      if(now-lastFrame>=5000){trace.current?.('unsupported');halt('stalled');return;}
      if(now-lastFrame>=1600 && !fallback){
        if(callback!==undefined)input.cancelVideoFrameCallback?.(callback);
        clearTimeout(timer);
        fallback=true;
        lastId=0;
        reset.current();
        schedule();
        return;
      }
      if(invalid && now-lastUseful>=4500){halt('invalid');return;}
      if(now-lastFrame>=1800)setGuidance('ממתינים לתמונה חדשה');
      else if(invalid>=3)setGuidance('בדקו שהעדשה גלויה');
      else if(now-start>=10000)setGuidance('נסו להתקרב או לבחור תמונה');
    },400);
    function schedule(){
      if(cancelled || !input)return;
      if(!fallback){
        try{
          callback=input.requestVideoFrameCallback((_,meta)=>{
            if(!fallback)void sample(meta.presentedFrames,meta.captureTime??meta.presentationTime);
          });
          return;
        }catch{fallback=true;lastId=0;reset.current();}
      }
      let id=NaN;
      try{
        const q=input.getVideoPlaybackQuality?.();
        if(q)id=playbackFrame(q.totalVideoFrames,q.droppedVideoFrames);
      }catch{/* Unsupported. The watchdog provides a bounded exit. */}
      void sample(id,performance.now());
    }
    async function sample(id:number,captured:number){
      if(cancelled || !input || processing)return;
      const current=zoomControl.current?.getState();
      try{
        if(paused.current || current?.busy || performance.now()<settleUntil)return;
        if(!context || input.paused || input.readyState<2 || !input.videoWidth || !input.videoHeight)return;
        if(!Number.isSafeInteger(id) || id<=0 || id===lastId)return;
        if(id<lastId || (fallback && input.currentTime<playbackTime)){
          lastId=id;playbackTime=input.currentTime;reset.current();return;
        }
        if(fallback && !(input.currentTime>playbackTime))return;
        playbackTime=input.currentTime;
        lastId=id;
        lastFrame=performance.now();
        const maximum=sampledFrames%4<2?960:1920;
        const crop=cameraFrameCrop(input.videoWidth,input.videoHeight,digitalCrop(current),maximum);
        canvas.width=crop.width;canvas.height=crop.height;
        context.drawImage(input,crop.sx,crop.sy,crop.sw,crop.sh,0,0,crop.width,crop.height);
        const image=context.getImageData(0,0,canvas.width,canvas.height);
        if(black(image.data)){
          measure('black');if(!invalid++)reset.current();
          trace.current?.('invalid');
          return;
        }
        if(invalid)setGuidance('');
        invalid=0;
        if(first){measure('firstFrame',performance.now()-opened);first=false;}
        measure(fallback?'playback':'callback');sampledFrames++;
        const generation=zoomGeneration;
        const isActive=()=>!cancelled&&generation===zoomGeneration&&document.visibilityState!=='hidden';
        processing=true;
        if(await frame.current(image,isActive,++sequence,captured)&&isActive())stop();
        lastFrame=lastUseful=performance.now();
      }catch{
        trace.current?.('invalid');
        halt('invalid');
      }finally{
        processing=false;
        if(!cancelled)timer=setTimeout(schedule,fallback?180:140);
      }
    }
    void (async()=>{
      try {
        if(document.visibilityState==='hidden'){background();return;}
        if(!navigator.mediaDevices?.getUserMedia)throw new Error('unsupported');
        const next=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1440}},audio:false});
        if(cancelled){next.getTracks().forEach(track=>track.stop());return;}
        measure('acquired',performance.now()-opened);ownedStream=next;if(!video.current)throw new Error('closed');
        video.current.srcObject=next;await video.current.play();
        if(!cancelled){
          track=next.getVideoTracks()[0];if(!track || track.readyState==='ended')throw new Error('no-video');
          track.addEventListener('ended',ended);
          ready=true;start=lastFrame=lastUseful=performance.now();
          zoomControl.current=createCameraZoom(track,nextZoom=>{
            if(cancelled)return;
            reset.current();zoomGeneration++;sampledFrames=0;
            // Debounce from the last adjustment, including hardware completion.
            // No worker receives a moving/obsolete crop during stabilization.
            clearTimeout(settleTimer);
            settleUntil=performance.now()+750;
            setZoom(nextZoom);setZoomSettling(true);setGuidance('');
            if(!nextZoom.busy)settleTimer=setTimeout(()=>{if(!cancelled)setZoomSettling(false);},750);
          });
          setZoom(zoomControl.current.getState());
          if(video.current.videoWidth&&video.current.videoHeight)setAspect(video.current.videoWidth/video.current.videoHeight);
          setState('ready');schedule();
        }
      }catch{if(!cancelled)halt('error');}
    })();
    return()=>{stop();document.removeEventListener('visibilitychange',background);window.removeEventListener('pagehide',pagehide);};
  },[]);
  const orientation=useRef(0);
  return <CameraView aspect={aspect} zoom={zoom} state={state} hint={waiting?'ממתינים לאישור':zoomSettling?'מייצבים את התמונה…':guidance||hint} onClose={onClose}
    onZoom={value => zoomControl.current?.request(value)}>
    <video ref={video} playsInline muted autoPlay aria-label="תצוגת מצלמה"
      onResize={event => {
        const { videoWidth, videoHeight } = event.currentTarget;
        if(videoWidth && videoHeight){
          const ratio=videoWidth/videoHeight;
          if(orientation.current && orientation.current!==ratio)reset.current();
          orientation.current=ratio;
          setAspect(ratio);
        }
      }}/>
  </CameraView>;
}

import { useEffect, useRef, useState } from 'react';
import { CameraView, type CameraStatus } from './CameraView';
import { cameraFrameCrop, createCameraZoom } from './cameraZoom';
import type { CameraZoomState } from './cameraZoom';

/** The camera samples until two consecutive frames agree. Every effect owns
 * its stream, including late permission results and late zoom/read callbacks. */
export function LiveCamera({ onFrame,onClose }: { onFrame:(image:ImageData,isActive:()=>boolean)=>Promise<boolean>;onClose:()=>void }) {
  const video=useRef<HTMLVideoElement>(null),frame=useRef(onFrame);
  const zoomControl=useRef<ReturnType<typeof createCameraZoom>|null>(null);
  const [zoom,setZoom]=useState<CameraZoomState|null>(null),[aspect,setAspect]=useState(4/3);
  useEffect(()=>{frame.current=onFrame;},[onFrame]);
  const [state,setState]=useState<CameraStatus>('opening');
  useEffect(()=>{
    let cancelled=false,ownedStream:MediaStream|null=null,timer:ReturnType<typeof setTimeout>|undefined;
    let zoomGeneration=0,settleUntil=0,sampledFrames=0;
    const stop=()=>{cancelled=true;clearTimeout(timer);zoomControl.current?.dispose();zoomControl.current=null;ownedStream?.getTracks().forEach(track=>track.stop());ownedStream=null;};
    const background=()=>{if(document.visibilityState==='hidden'){stop();setState('paused');}};
    const pagehide=()=>stop();
    document.addEventListener('visibilitychange',background);window.addEventListener('pagehide',pagehide);
    const canvas=document.createElement('canvas'),context=canvas.getContext('2d',{willReadFrequently:true});
    async function sample() {
      const input=video.current;if(cancelled||!input||!context)return;
      const currentZoom=zoomControl.current?.getState();
      if(input.readyState>=2 && input.videoWidth && !currentZoom?.busy && performance.now()>=settleUntil) {
        // Try a quick pair first. Keep full-detail pairs for distant displays
        // and use the same resolution for both local confirmation frames.
        const maximum = sampledFrames % 4 < 2 ? 960 : 1920;
        sampledFrames++;
        const crop=cameraFrameCrop(input.videoWidth,input.videoHeight,currentZoom?.mode==='digital'?currentZoom.value:1,maximum);
        canvas.width=crop.width;canvas.height=crop.height;
        context.drawImage(input,crop.sx,crop.sy,crop.sw,crop.sh,0,0,crop.width,crop.height);
        const generation=zoomGeneration;
        const isActive=()=>!cancelled&&generation===zoomGeneration&&document.visibilityState!=='hidden';
        try {if(await frame.current(context.getImageData(0,0,canvas.width,canvas.height),isActive)&&isActive()){stop();return;}}catch{/* Retry the next local frame. */}
      }
      if(!cancelled)timer=setTimeout(()=>void sample(),180);
    }
    void (async()=>{
      try {
        if(document.visibilityState==='hidden'){background();return;}
        if(!navigator.mediaDevices?.getUserMedia)throw new Error('unsupported');
        const next=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1440}},audio:false});
        if(cancelled){next.getTracks().forEach(track=>track.stop());return;}
        ownedStream=next;if(!video.current)throw new Error('closed');
        video.current.srcObject=next;await video.current.play();
        if(!cancelled){
          const track=next.getVideoTracks()[0];if(!track)throw new Error('no-video');
          zoomControl.current=createCameraZoom(track,nextZoom=>{
            if(cancelled)return;
            zoomGeneration++;sampledFrames=0;settleUntil=performance.now()+180;setZoom(nextZoom);
          });
          setZoom(zoomControl.current.getState());
          if(video.current.videoWidth&&video.current.videoHeight)setAspect(video.current.videoWidth/video.current.videoHeight);
          setState('ready');void sample();
        }
      }catch{if(!cancelled){stop();setState('error');}}
    })();
    return()=>{stop();document.removeEventListener('visibilitychange',background);window.removeEventListener('pagehide',pagehide);};
  },[]);
  return <CameraView aspect={aspect} zoom={zoom} state={state} onClose={onClose}
    onZoom={value => zoomControl.current?.request(value)}>
    <video ref={video} playsInline muted autoPlay aria-label="תצוגת מצלמה"
      onResize={event => {
        const { videoWidth, videoHeight } = event.currentTarget;
        if (videoWidth && videoHeight) setAspect(videoWidth / videoHeight);
      }}/>
  </CameraView>;
}

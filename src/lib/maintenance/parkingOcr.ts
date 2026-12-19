import { createWorker, OEM, PSM, type Worker } from 'tesseract.js';
import workerPath from 'tesseract.js/dist/worker.min.js?url';
import corePath from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url';


/** All model/code resources are served by this app. Receipt pixels never leave the device. */
export async function extractParkingPhoto(file: File, signal: AbortSignal): Promise<string> {
  if (!/^image\/(jpeg|png|webp)$/i.test(file.type) || file.size > 12_000_000)
    throw new Error('בחרו תמונת JPEG, PNG או WebP עד 12 MB.');
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(60_000)]);
  let worker: Worker | undefined;
  let bitmap: ImageBitmap | undefined;
  let stop: (()=>void) | undefined;
  try {
    const decode = createImageBitmap(file).then(value=>{
      if(timeout.aborted){value.close();throw new Error('קריאת התמונה בוטלה');}
      bitmap=value;return value;
    });
    const image = await decode;
    timeout.throwIfAborted();
    const scale=Math.min(1,2600/Math.max(image.width,image.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));
    const ctx=canvas.getContext('2d');
    if(!ctx)throw new Error('לא ניתן להכין את התמונה');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    image.close();bitmap=undefined;
    const cancel = new Promise<never>((_,reject)=>{
      stop=()=>reject(new Error('קריאת התמונה בוטלה או ארכה מדי. אפשר להזין ידנית.'));
      timeout.addEventListener('abort',stop,{once:true});
    });
    let rejectEngine: (error: Error) => void = () => {};
    const engineError = new Promise<never>((_,reject)=>{rejectEngine=reject;});
    const result=createWorker(['heb','eng'],OEM.LSTM_ONLY,{
      workerPath,corePath,langPath:new URL('/parking-ocr/v1/',location.origin).href,workerBlobURL:false,cacheMethod:'none',errorHandler:()=>rejectEngine(new Error('לא ניתן לקרוא את התמונה.')),
    }).then(async value=>{
      if(timeout.aborted){await value.terminate();throw new Error('קריאת התמונה בוטלה');}
      worker=value;
      await value.setParameters({tessedit_pageseg_mode:PSM.SINGLE_BLOCK});
      return value.recognize(canvas);
    });
    const reading=await Promise.race([result,cancel,engineError]);
    timeout.throwIfAborted();
    if(!reading.data.text.trim())throw new Error('לא נמצא טקסט קריא. ניתן להזין ידנית.');
    return reading.data.text.slice(0,100000);
  } finally {
    if(stop)timeout.removeEventListener('abort',stop);
    bitmap?.close();
    await worker?.terminate();
  }
}

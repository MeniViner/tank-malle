import { test,expect } from '@playwright/test';
import { signedInWithData } from './helpers/app';
import { listDocuments } from './helpers/emulator';
import { demoPhoto } from '../src/lib/scan/fixtures';
import sharp from 'sharp';

// Dedicated optional benchmark. One journey per test keeps normal timeouts.
// Run with --repeat-each=22 and a single worker. Discard the first two runs.
for(const moving of [false,true])test((moving?'moving':'fixed')+' synthetic stream to unsaved form latency',async({page})=>{
  const {uid,vehicleId}=await signedInWithData(page,{fillups:[]});
  const urls=await Promise.all(['pump','odometer'].map(async kind=>{
    const raw=demoPhoto(kind);
    const png=await sharp(Buffer.from(raw.data),{raw:{width:raw.width,height:raw.height,channels:4}}).png().toBuffer();
    return 'data:image/png;base64,'+png.toString('base64');
  }));
  await page.goto('/fillup/new');
  await page.getByTestId('fillup-camera').click();
  await page.evaluate(async ({urls,moving})=>{
    const images=await Promise.all(urls.map(async url=>{
      const img=new Image();img.src=url;await img.decode();return img;
    }));
    const times={start:0,second:0,form:0};
    const tracks:MediaStreamTrack[]=[];
    const frames:{kind:string;live:boolean;held?:string;offset:number}[]=[];
    Object.assign(window,{times,tracks,frames});
    // Observe the actual worker, including transferred buffers. Move the
    // next frame once per dispatch rather than assuming a particular FPS.
    const post=Worker.prototype.postMessage;
    let offset=0;
    Worker.prototype.postMessage=function(this:Worker,message:Record<string,unknown>,transfer:Transferable[]){
      if(message.kind && message.data instanceof Uint8ClampedArray){
        frames.push({kind:String(message.kind),live:message.live===true,held:message.heldOdometer as string|undefined,offset});
        if(moving)offset=offset===0?5:-offset;
      }
      return Reflect.apply(post,this,[message,transfer]);
    } as Worker['postMessage'];
    Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{
      const pump=!!document.querySelector('input[aria-label="תמונת משאבה"]');
      if(!times.start)times.start=performance.now();
      if(!pump&&!times.second)times.second=performance.now();
      const img=images[pump?0:1];
      const canvas=document.createElement('canvas');
      canvas.width=img.width;canvas.height=img.height;
      const stream=canvas.captureStream(20);
      tracks.push(...stream.getTracks());
      const ctx=canvas.getContext('2d')!;
      const timer=setInterval(()=>{
        if(!stream.active)return clearInterval(timer);
        ctx.clearRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(img,offset,0);
      },50);
      return stream;
    }});
    function inspect(){
      const value=(name:string)=>document.querySelector<HTMLInputElement>('[data-testid=fillup-'+name+']')?.value;
      if(times.second && !document.querySelector('[role=dialog]') && value('odometer')==='128450' && value('total')==='287.60')times.form=performance.now();
      else requestAnimationFrame(inspect);
    }
    inspect();
  },{urls,moving});
  await page.getByRole('button',{name:'פתיחת מצלמה',exact:true}).click();
  await page.waitForFunction(()=>(window as any).times.form>0);
  await expect(page.getByLabel('ליטרים',{exact:true})).toHaveValue('40.000');
  const data=await page.evaluate(()=>{
    const {start,second,form}=(window as any).times;
    return {frames:(window as any).frames,pump:second-start,odo:form-second,both:form-start,live:(window as any).tracks.filter((t:MediaStreamTrack)=>t.readyState==='live').length};
  });
  expect(data.live).toBe(0);
  for(const kind of ['pump','odometer']){
    const frames=data.frames.filter((f:{kind:string})=>f.kind===kind);
    expect(frames.length).toBeGreaterThanOrEqual(2);
    expect(frames[0]).toMatchObject({live:true});
    expect(frames[0].held).toBeUndefined();
    if(moving)expect(frames[1].offset).not.toBe(frames[0].offset);
    if(kind==='odometer')expect(frames.some((f:{held?:string})=>f.held==='odo:128450')).toBe(true);
  }
  expect(await listDocuments(`users/${uid}/vehicles/${vehicleId}/fillups`)).toHaveLength(0);
  console.log('form-ms',JSON.stringify(data));
});

test('dimmed moving odometer requires confirmation through the live worker',async({page})=>{
  const {uid,vehicleId}=await signedInWithData(page,{fillups:[
    {id:'prior',date:new Date(Date.now()-86400000),odometer:174000,liters:40}
  ]});
  const {blank,drawDigits}=await import('../src/lib/scan/fixtures');
  const urls=await Promise.all([150,6].map(async (strength,i)=>{
    const image=blank(960,540,[8,15,24]);
    drawDigits(image,'174200',334+6*i,260,[8+strength,15+strength,24+strength],.4);
    drawDigits(image,'87',620,90,[40,170,255],.5);
    const png=await sharp(Buffer.from(image.data),{raw:{width:960,height:540,channels:4}}).png().toBuffer();
    return 'data:image/png;base64,'+png.toString('base64');
  }));
  await page.goto('/fillup/new');
  await page.getByTestId('fillup-camera').click();
  const dialog=page.getByRole('dialog');
  await dialog.getByRole('button',{name:'דילוג לקילומטראז׳'}).click();
  await page.evaluate(async urls=>{
    const imgs=await Promise.all(urls.map(async url=>{
      const img=new Image();img.src=url;await img.decode();return img;
    }));
    const calls:string[]=[];
    Object.assign(window,{calls});
    const post=Worker.prototype.postMessage;
    Worker.prototype.postMessage=function(this:Worker,m:{kind:string;heldOdometer?:string},transfer:Transferable[]){
      if(m.kind==='odometer')calls.push(m.heldOdometer??'initial');
      return Reflect.apply(post,this,[m,transfer]);
    } as Worker['postMessage'];
    Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{
      const canvas=document.createElement('canvas');
      canvas.width=960;canvas.height=540;
      const stream=canvas.captureStream(20),ctx=canvas.getContext('2d')!;
      const timer=setInterval(()=>{
        if(!stream.active)return clearInterval(timer);
        ctx.drawImage(imgs[calls.length?1:0],0,0);
      },50);
      return stream;
    }});
  },urls);
  await dialog.getByRole('button',{name:'פתיחת מצלמה',exact:true}).click();
  const offer=dialog.getByRole('button',{name:/אישור.*174200/});
  await expect(offer).toBeVisible({timeout:5000});
  expect(await page.evaluate(()=>(window as unknown as {calls:string[]}).calls)).toEqual(['initial','odo:174200']);
  await offer.click();
  await expect(page.getByTestId('fillup-odometer')).toHaveValue('174200');
  expect(await listDocuments(`users/${uid}/vehicles/${vehicleId}/fillups`)).toHaveLength(1);
});

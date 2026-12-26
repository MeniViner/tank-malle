import {test,expect} from '@playwright/test';
import {signedInWithData} from './helpers/app';
import {seedVehicle,setActiveVehicle,listDocuments} from './helpers/emulator';
import {readFileSync} from 'node:fs';
const pumpCloudFixtures=JSON.parse(readFileSync(new URL('../src/lib/scan/engine/__fixtures__/cloud-pump-pairs.json',import.meta.url),'utf8')) as {eligible:string;blocked:string};

for(const mode of ['latePump','worker','offer','cloud','black','warm','missing','reset','quality','terminated','jump','expire','threshold','orientation','rapid','zero','stalledCallback']){
  for(const boundary of ['worker','offer','cloud'].includes(mode)?['account','vehicle']:['local']){
    test('scan conditions '+mode+' '+boundary,async({page})=>{
      if(mode==='threshold'){
        await page.route('**/src/lib/scan/samples.ts*',async route=>{
          const response=await route.fetch();
          const code=(await response.text()).replace('function loadScanAccept()', 'function originalLoadScanAccept()');
          await route.fulfill({response,body:code+'\nexport function loadScanAccept(){return new Promise(resolve=>window.tune=()=>resolve({odometer:.7}))}'});
        });
      }
      if(mode==='cloud'){
        await page.route('**/src/lib/scan/cloudPilot.ts*',r=>r.fulfill({contentType:'application/javascript',
          body:'export const cloudPilot=true,ownerCloudBuild=false,webAttestationKey="";'}));
        await page.route('**/src/lib/scan/cloudScan.ts*',r=>r.fulfill({contentType:'application/javascript',
          body:`export async function cloudScan(k,c,x,signal,generate){
            generate(); window.pendingCloud=true;
            signal.addEventListener('abort',()=>window.aborted=true);
            return new Promise(resolve=>window.late=()=>resolve({odometer:'174200'}));
          }`}));
      }
      const {uid}=await signedInWithData(page,{fillups:[{id:'prior',date:new Date(Date.now()-86400000),odometer:174000,liters:40}]});
      if(boundary==='vehicle')await seedVehicle(uid,'other',{make:'טויוטה',model:'שני'});
      await page.goto('/fillup/new');
      await page.getByTestId('fillup-camera').click();
      const dialog=page.getByRole('dialog');
      if(mode!=='latePump')await dialog.getByRole('button',{name:'דילוג לקילומטראז׳'}).click();
      await page.evaluate(mode=>{
        const state=window as typeof window & {calls:number;pendingCloud?:boolean;late?:()=>void;streams:MediaStream[];workers:number;aborted?:boolean};
        state.calls=state.workers=0;state.streams=[];
        if(['quality','missing','reset'].includes(mode)){
          Object.defineProperty(HTMLVideoElement.prototype,'requestVideoFrameCallback',{value:undefined});
          let n=0;
          Object.defineProperty(HTMLVideoElement.prototype,'getVideoPlaybackQuality',{value:mode==='missing'?undefined:()=>{
            n++;
            return {totalVideoFrames:mode==='reset'?(n===1?10:1):n,droppedVideoFrames:0};
          }});
        }
        if(mode==='zero')Object.defineProperty(HTMLVideoElement.prototype,'videoWidth',{get:()=>0});
        if(mode==='stalledCallback')Object.defineProperty(HTMLVideoElement.prototype,'requestVideoFrameCallback',{value:()=>1});
        window.Worker=class {
          onmessage?:(e:MessageEvent)=>void;
          constructor(){state.workers++;}
          postMessage(){
            const n=++state.calls;
            const data=mode==='latePump'?(n===4?{status:'read',values:{total:'280.00',liters:'40.000'},confidence:.48}:{status:'unreadable',candidates:0}):
              mode==='cloud'?{status:'unreadable',cloudCrop:{width:10,height:10,data:new Uint8Array(100)}}:
              {status:'read',values:{odometer:['jump','offer','expire'].includes(mode)?'574000':'174200'},confidence:.64};
            const deliver=()=>this.onmessage?.(new MessageEvent('message',{data}));
            if(['worker','threshold','orientation','rapid'].includes(mode)&&n===2)state.late=deliver;
            else if(['threshold','orientation','rapid'].includes(mode)&&n>3)return;
            else setTimeout(deliver,mode==='latePump'?1350:30);
          }
          terminate(){state.workers--;}
        } as unknown as typeof Worker;
        Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{
          const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')!;
          const stream=canvas.captureStream(20);
          state.streams.push(stream);
          const start=performance.now();
          const timer=setInterval(()=>{
            if(!stream.active)return clearInterval(timer);
            ctx.fillStyle=mode==='black'||(mode==='warm'&&performance.now()-start<1100)?'black':'#185087';
            ctx.fillRect(0,0,300,150);
            if(mode==='terminated')stream.getVideoTracks()[0].dispatchEvent(new Event('ended'));
          },50);
          return stream;
        }});
      },mode);
      await dialog.getByRole('button',{name:'פתיחת מצלמה',exact:true}).click();
      if(mode==='latePump'){
        const review=dialog.getByRole('group',{name:'הצעת משאבה'});
        await expect(review).toBeVisible({timeout:15000});
        await expect(dialog.getByText('המשאבה נקראה')).toHaveCount(0);
        await review.getByRole('button',{name:/אישור/}).click();
        await expect(dialog.getByText('המשאבה נקראה')).toBeVisible();
        return;
      }
      const approve=dialog.getByRole('button',{name:/אישור.*574000/});
      if(['offer','jump','expire'].includes(mode)){
        await expect(approve).toBeVisible();
        await expect(dialog.getByRole('group',{name:'הצעת קילומטראז׳'})).toBeVisible();
        expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
      }
      if(boundary!=='local'){
        if(mode!=='offer')await page.waitForFunction(()=>!!(window as any).late);
        if(boundary==='vehicle')await setActiveVehicle(uid,'other');
        else await page.evaluate(async()=>{const path='/src/lib/firebase.ts';await (await import(path)).auth.signOut();});
        await expect(dialog).toHaveCount(0);
        await page.evaluate(()=>(window as any).late?.());
        if(mode==='cloud')expect(await page.evaluate(()=>(window as any).aborted)).toBe(true);
        if(boundary==='vehicle')await expect(page.getByTestId('fillup-odometer')).toHaveValue('');
      }else if(['threshold','orientation','rapid'].includes(mode)){
        await page.waitForFunction(()=>!!(window as any).late);
        if(mode==='threshold')await page.evaluate(()=>(window as any).tune());
        if(mode==='orientation')await page.evaluate(()=>{
          const video=document.querySelector('video')!;
          Object.defineProperty(video,'videoWidth',{get:()=>110});
          video.dispatchEvent(new Event('resize'));
        });
        if(mode==='rapid'){
          await dialog.getByRole('button',{name:'סגירת מצלמה'}).click();
          await dialog.getByRole('button',{name:'פתיחת מצלמה',exact:true}).click();
        }
        await expect.poll(()=>page.evaluate(()=>(window as any).calls)).toBeGreaterThanOrEqual(3);
        await page.evaluate(()=>(window as any).late());
        await page.waitForTimeout(500);
        await expect(dialog).toBeVisible();
        await dialog.getByRole('button',{name:'מילוי ידני'}).click();
        // Manual fallback may prefill the known prefix, never the discarded scan.
        await expect(page.getByTestId('fillup-odometer')).toHaveValue('174');
      }else if(mode==='jump'){
        await approve.click();
        await expect(page.getByTestId('fillup-odometer')).toHaveValue('574000');
        await expect.poll(async()=> (await listDocuments('scanSamples')).filter(r=>r.data.uid===uid).map(r=>r.data.outcome)).toEqual(['unreadable']);
      }else if(mode==='warm'||mode==='quality'||mode==='stalledCallback'){
        await expect(page.getByTestId('fillup-odometer')).toHaveValue('174200');
        expect(await page.evaluate(()=>(window as any).calls)).toBe(2);
      }else{
        if(mode==='expire')await expect.poll(async()=>page.evaluate(()=>(window as any).calls)).toBeGreaterThan(2);
        else await expect(dialog.locator('.scan-camera')).toHaveAttribute('data-state',/invalid|error|stalled/);
        if(['missing','black'].includes(mode))expect(await page.evaluate(()=>(window as any).calls)).toBe(0);
        await dialog.getByRole('button',{name:'מילוי ידני'}).click();
        // Manual fallback may prefill the known prefix, never the discarded scan.
        await expect(page.getByTestId('fillup-odometer')).toHaveValue('174');
      }
      await expect.poll(()=>page.evaluate(()=>[(window as any).workers,(window as any).streams.filter((s:MediaStream)=>s.active).length])).toEqual([0,0]);
    });
  }
}

for(const source of ['gallery','native','cloud']){
  test('scan conditions still review '+source,async({page})=>{
    if(source==='native'){
      // Stub only this reader's native capability. Authentication remains web-based.
      await page.route('**/src/components/scan/PhotoReader.tsx*',async route=>{
        const response=await route.fetch();
        const body=(await response.text()).replace(/import \{ nativeBuild \} from [^;]+;/,'const nativeBuild=true;');
        await route.fulfill({response,body});
      });
      await page.route('**/src/lib/native/camera.ts*',r=>r.fulfill({contentType:'application/javascript',
        body:"export async function captureScanPhoto(){return new File([await (await fetch(window.png)).blob()],'x.png',{type:'image/png'})}"}));
    }
    if(source==='cloud'){
      await page.route('**/src/lib/scan/cloudPilot.ts*',r=>r.fulfill({contentType:'application/javascript',body:'export const cloudPilot=true,ownerCloudBuild=false,webAttestationKey="";'}));
      await page.route('**/src/lib/scan/cloudScan.ts*',r=>r.fulfill({contentType:'application/javascript',body:"export async function cloudScan(k,c,x,s,g){g();return {odometer:'574000'}}"}));
    }
    const {uid}=await signedInWithData(page,{fillups:[{id:'prior',date:new Date(Date.now()-86400000),odometer:174000,liters:40}]});
    await page.goto('/fillup/new');
    await page.getByTestId('fillup-camera').click();
    const dialog=page.getByRole('dialog');
    await dialog.getByRole('button',{name:'דילוג לקילומטראז׳'}).click();
    const png=await page.evaluate(source=>{
      const state=window as any;
      localStorage.setItem('tm.scan.debug','1');
      state.png=document.createElement('canvas').toDataURL();
      state.Worker=class {
        onmessage?: (e:unknown)=>void;
        postMessage(){this.onmessage?.({data:source==='cloud'?{status:'unreadable',cloudCrop:{width:10,height:10,data:new Uint8Array(100)}}:{status:'read',values:{odometer:'574000'},confidence:.91}});}
        terminate(){}
      };
      return state.png as string;
    },source);
    const upload=()=>dialog.locator('input[type=file]').setInputFiles({name:'x.png',mimeType:'image/png',buffer:Buffer.from(png.split(',')[1],'base64')});
    if(source==='native')await dialog.getByRole('button',{name:'מצלמת המכשיר'}).click();else await upload();
    const approve=dialog.getByRole('button',{name:/אישור.*574000/});
    await expect(approve).toBeVisible();
    if(source==='gallery'){
      await dialog.getByRole('button',{name:'דחייה'}).click();
      await upload();
      await expect.poll(async()=> (await listDocuments('scanSamples')).filter(r=>r.data.uid===uid).length).toBe(2);
      await expect(approve).toHaveCount(0);
      await dialog.getByRole('button',{name:'מילוי ידני'}).click();
      await expect(page.getByTestId('fillup-odometer')).toHaveValue('');
      return;
    }
    await approve.click();
    await expect(page.getByTestId('fillup-odometer')).toHaveValue('574000');
    await expect.poll(async()=> (await listDocuments('scanSamples')).find(r=>r.data.uid===uid)?.data).toMatchObject({
      outcome:'unreadable',evidence:{response:'confirmed',capture:source==='native'?'native':'gallery',delivery:source==='cloud'?'cloud':'local'}});
    expect(await page.evaluate(()=>(window as any).scanDiagnostics())).not.toContain('574000');
  });
}

test('scan conditions interrupted still drops late worker and dismissed offer',async({page})=>{
  const {uid}=await signedInWithData(page,{fillups:[]});
  await page.goto('/fillup/new');
  await page.getByTestId('fillup-camera').click();
  const dialog=page.getByRole('dialog');
  await dialog.getByRole('button',{name:'דילוג לקילומטראז׳'}).click();
  const png=await page.evaluate(()=>{
    const w=window as any;
    let n=0;
    w.Worker=class {
      onmessage?: (e:unknown)=>void;
      postMessage(){
        const read=(odometer:string,review?:string)=>this.onmessage?.({data:{status:'read',values:{odometer},review,confidence:.95}});
        if(++n===1)w.delayed=()=>read('174200');
        else read('174211',n===2?'rival':'uncertain');
      }
      terminate(){}
    };
    return document.createElement('canvas').toDataURL();
  });
  const upload=()=>dialog.locator('input[type=file]').setInputFiles({name:'x.png',mimeType:'image/png',buffer:Buffer.from(png.split(',')[1],'base64')});
  await upload();
  await page.waitForFunction(()=>!!(window as any).delayed);
  await upload();
  const confirm=dialog.getByRole('button',{name:/אישור.*174211/});
  await expect(confirm).toBeVisible();
  await page.evaluate(()=>{(window as any).delayed();window.dispatchEvent(new Event('pagehide'));});
  await expect(confirm).toHaveCount(0);
  await upload();
  await expect(confirm).toBeVisible();
  await confirm.click();
  await expect(page.getByTestId('fillup-odometer')).toHaveValue('174211');
  await expect.poll(async()=> (await listDocuments('scanSamples')).filter(r=>r.data.uid===uid)
    .map(r=>(r.data.evidence as {response:string}).response).sort()).toEqual(['cancelled','cancelled','confirmed']);
});

test('scan conditions actual worker and pilot adapter preserve the disputed visual pair for explicit review',async({page})=>{
  const {uid}=await signedInWithData(page,{fillups:[]});
  const external:string[]=[];
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(['http:','https:'].includes(url.protocol)&&!['127.0.0.1','localhost'].includes(url.hostname)){
      external.push(url.hostname);return route.abort();
    }
    return route.continue();
  });
  await page.route('**/src/lib/scan/cloudPilot.ts*',r=>r.fulfill({contentType:'application/javascript',
    body:'export const cloudPilot=true,ownerCloudBuild=false,webAttestationKey="test";'}));
  // Replace SDK boundaries only. Real wizard, pixels, cropper, adapter and parser.
  await page.route('**/src/lib/scan/cloudScan.ts*',async route=>{
    const response=await route.fetch();
    const body=(await response.text())
      .replace(/import [^;\n]*from "[^"]*firebase_ai[^"]*";/,`
        const getAI=()=>({}),GoogleAIBackend=class {},Schema={string:()=>({}),object:()=>({})},ThinkingLevel={MINIMAL:0};
        const getGenerativeModel=()=>({generateContent:async parts=>{
          const image=new Image();image.src='data:image/jpeg;base64,'+parts[1].inlineData.data;await image.decode();
          window.requests=(window.requests||0)+1;
          window.shape=[image.width,image.height];
          return {response:{text:()=>'{"total":"150.00","liters":"19.765","price":null}'}};
        }});`)
      .replace(/import [^;\n]*from "[^"]*firebase_app-check[^"]*";/,`
        const initializeAppCheck=()=>({}),getToken=async()=>({token:'test'}),ReCaptchaEnterpriseProvider=class {};`);
    await route.fulfill({response,body});
  });
  await page.goto('/fillup/new');
  await page.getByTestId('fillup-camera').click();
  // Frozen image with both printed values visible in an eligible bounded crop.
  // Runtime font rendering and the cloud gate must not be conflated.
  await page.getByLabel('תמונת משאבה').setInputFiles({name:'pump-eligible.png',mimeType:'image/png',buffer:Buffer.from(pumpCloudFixtures.eligible,'base64')});
  await expect.poll(() => page.evaluate(()=>Number((window as any).requests ?? 0)),
    {message:'Real worker and cloud adapter must reach the generation boundary'}).toBe(1);
  const confirm=page.getByRole('button',{name:/אישור.*19.765/});
  await expect(confirm).toBeVisible();
  await confirm.click();
  await page.getByRole('button',{name:'מילוי ידני'}).click();
  await expect(page.getByTestId('fillup-total')).toHaveValue('150.00');
  await expect(page.getByLabel('ליטרים',{exact:true})).toHaveValue('19.765');
  const [requests,[width,height]]=await page.evaluate(()=>[(window as any).requests,(window as any).shape]);
  expect(requests).toBe(1);expect(width*height).toBeLessThan(640*400*.4);
  await expect.poll(async()=> (await listDocuments('scanSamples')).find(r=>r.data.uid===uid)?.data.evidence)
    .toMatchObject({response:'confirmed',reason:'disagreement',delivery:'cloud',offered:'150.00|19.765'});
  expect(external).toEqual([]);
});

test('scan conditions real worker rejects a disputed prior peak without sending an image to the cloud',async({page})=>{
  const {uid,vehicleId}=await signedInWithData(page,{fillups:[]});
  await page.route('**/src/lib/scan/cloudPilot.ts*',r=>r.fulfill({contentType:'application/javascript',
    body:'export const cloudPilot=true,ownerCloudBuild=false,webAttestationKey="test";'}));
  await page.route('**/src/lib/scan/cloudScan.ts*',r=>r.fulfill({contentType:'application/javascript',
    body:'export async function cloudScan(k,c,x,s,g){window.blockedCloudCalls=(window.blockedCloudCalls||0)+1;g();return {total:"150.00",liters:"19.765"};}'}));
  await page.goto('/fillup/new');
  await page.getByTestId('fillup-camera').click();
  await page.getByLabel('תמונת משאבה').setInputFiles({name:'pump-blocked.png',mimeType:'image/png',buffer:Buffer.from(pumpCloudFixtures.blocked,'base64')});
  await expect(page.getByText('הספרות עדיין לא ברורות מספיק. נסו לצלם מקרוב.')).toBeVisible();
  expect(await page.evaluate(()=>Number((window as any).blockedCloudCalls??0))).toBe(0);
  await expect(page.getByRole('button',{name:/אישור.*19.765/})).toHaveCount(0);
  expect(await listDocuments(`users/${uid}/vehicles/${vehicleId}/fillups`)).toHaveLength(0);
});

test('scan conditions original printed pump requires local confirmation before applying exact liters',async({page})=>{
  await signedInWithData(page,{fillups:[]});
  await page.goto('/fillup/new');
  await page.getByTestId('fillup-camera').click();
  await page.getByLabel('תמונת משאבה').setInputFiles('scripts/scan-real/case4/pump.png');
  await page.getByRole('button',{name:/אישור.*19.765/}).click();
  await page.getByRole('button',{name:'מילוי ידני'}).click();
  await expect(page.getByTestId('fillup-total')).toHaveValue('150.00');
  await expect(page.getByLabel('ליטרים',{exact:true})).toHaveValue('19.765');
});

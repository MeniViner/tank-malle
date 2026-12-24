import { expect, test } from '@playwright/test';
import { signedInWithData } from './helpers/app';
import { listDocuments } from './helpers/emulator';

for (const scenario of ['adjacent','gap','frozen','conflict','retry','timeout','file','zoom','mode']) test('live recovery '+scenario, async ({page})=>{
  const scope=await signedInWithData(page,{fillups:[{id:'prior',date:new Date(Date.now()-86400000),odometer:128100,liters:40}]});
  await page.goto('/fillup/new');
  await page.getByTestId('fillup-camera').click();
  await page.evaluate(mode=>{
    const times:number[]=[];
    Object.assign(window,{times});
    let count=0;
    window.Worker=class {
      onmessage?: (event:MessageEvent)=>void;
      postMessage({kind}:{kind:string}){
        const n=kind==='pump'?0:++count;
        const values=n===0?{total:'287.60',liters:'40.000'}:{odometer:n===2&&mode==='conflict'?'128460':'128450'};
        if(n)times.push(performance.now());
        const empty=n===2&&(mode==='gap'||mode==='retry');
        const data=empty||(n>3&&mode!=='retry')?{status:'unreadable',candidates:empty?0:1}:{status:'read',values,confidence:.9};
        console.log('replay',kind,n,performance.now());
        setTimeout(()=>this.onmessage?.(new MessageEvent('message',{data})),n===2&&mode==='timeout'?8300:n===2&&['file','zoom','mode'].includes(mode)?1200:30);
      }
      terminate(){}
    } as unknown as typeof Worker;

    Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{
      const canvas=document.createElement('canvas');
      const ctx=canvas.getContext('2d')!;
      const stream=canvas.captureStream(20);
      ctx.fillRect(0,0,300,150);
      // Strict Mode may acquire extra streams. Freeze only after one real odometer observation.
      let i=0;
      const timer=setInterval(()=>{
        if(!stream.active||(mode==='frozen'&&count>0))return clearInterval(timer);
        ctx.fillStyle='rgb('+(++i%255)+',70,100)';
        ctx.fillRect(0,0,300,150);
        },50);
      return stream;
    }});
  },scenario);
  page.on('console',m=>{if(m.text().startsWith('replay'))console.log(m.text())});
  const dialog=page.getByRole('dialog');
  await dialog.getByRole('button',{name:'פתיחת מצלמה',exact:true}).click();
  const times=()=>page.evaluate(()=>(window as unknown as {times:number[]}).times);
  if(scenario!=='adjacent')await expect(dialog.locator('[aria-current=step]')).toHaveAccessibleName('קילומטראז׳');
  if(['file','zoom','mode','timeout'].includes(scenario)){
    await expect.poll(async()=>(await times()).length).toBeGreaterThanOrEqual(2);
    if(scenario==='file'){
      await dialog.locator('input[type=file]').setInputFiles({name:'bad.txt',mimeType:'text/plain',buffer:Buffer.from('invalid')});
      await expect(dialog.getByText(/20 MB/)).toBeVisible();
    }
    if(scenario==='mode')await dialog.getByRole('button',{name:'חזרה למשאבה'}).click();
    if(scenario==='zoom')await dialog.getByRole('button',{name:'הגדלה פי 2'}).click();
    if(scenario==='timeout')await expect.poll(async()=>(await times()).length,{timeout:11000}).toBeGreaterThan(3);
    else await page.waitForTimeout(1500);
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button',{name:/אישור.*128450/})).toHaveCount(0);
    return;
  }
  if(scenario==='gap'||scenario==='retry'){
    const confirm=dialog.getByRole('button',{name:/אישור.*128450/});
    await expect(confirm).toBeVisible({timeout:3500});
    expect(await dialog.evaluate(el=>getComputedStyle(el).direction)).toBe('rtl');
    expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
    if(scenario==='retry')await dialog.getByRole('button',{name:'סריקה מחדש'}).click();
    else await confirm.click();
  }
  if(scenario==='frozen'||scenario==='conflict'){
    await expect.poll(async()=>(await times()).length).toBeGreaterThan(0);
    await page.waitForTimeout(1400);
    if(scenario==='frozen')expect(await times()).toHaveLength(1);
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button',{name:/אישור.*128450/})).toHaveCount(0);
    return;
  }
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId('fillup-total')).toHaveValue('287.60');
  await expect(page.getByLabel('ליטרים',{exact:true})).toHaveValue('40.000');
  await expect(page.getByTestId('fillup-odometer')).toHaveValue('128450');
  const starts=await times();
  console.log('delivery observed ms',await page.evaluate(()=>performance.now())-starts[0]);
  expect(starts.length).toBe(scenario==='adjacent'?2:scenario==='retry'?5:3);
  await page.getByTestId('fillup-odometer').fill('128451');
  await expect(page.getByTestId('fillup-odometer')).toHaveValue('128451');
  expect(await listDocuments(`users/${scope.uid}/vehicles/${scope.vehicleId}/fillups`)).toHaveLength(1);
});

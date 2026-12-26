import { expect, test } from '@playwright/test';
import { seedFillups } from './helpers/emulator';
import { fillupFixture, newServerFillup } from './helpers/design-v2-fillup';
import { setFillupEndState } from './helpers/fillup';
import { signedInWithData } from './helpers/app';

test('camera zoom crops the scanned pixels with the preview and closes its stream', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Canvas captureStream fixture; physical Android/iPhone cameras are not tested here.');
  await page.setViewportSize({ width: 320, height: 568 });
  await signedInWithData(page, { fillups: [] });
  await page.goto('/fillup/new');
  await page.getByTestId('fillup-camera').click();
  await page.evaluate(() => {
    const fixture = window as typeof window & {
      __zoomPixels?: number[][];
      __zoomStream?: MediaStream;
    };
    fixture.__zoomPixels = [];
    // Keep recognition pending/unreadable so a detected value cannot close the UI.
    window.Worker = class {
      onmessage: ((event: MessageEvent) => void) | null = null;
      onerror = null;
      postMessage(message: { data: Uint8ClampedArray }) {
        fixture.__zoomPixels!.push(Array.from(message.data.slice(0, 3)));
        setTimeout(() => this.onmessage?.({ data: { status: 'unreadable' } } as MessageEvent), 0);
      }
      terminate() { this.onmessage = null; }
    } as unknown as typeof Worker;
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { configurable: true, value: async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1024; canvas.height = 768;
      const context = canvas.getContext('2d')!;
      const draw = () => {
        context.fillStyle = '#ff0000'; context.fillRect(0, 0, 1024, 768);
        context.fillStyle = '#0000ff'; context.fillRect(256, 192, 512, 384);
      };
      draw();
      const stream = canvas.captureStream(10);
      fixture.__zoomStream = stream;
      const timer = setInterval(() => { if (stream.active) draw(); else clearInterval(timer); }, 80);
      return stream;
    } });
  });
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'פתיחת מצלמה', exact: true }).click();
  const slider = dialog.getByRole('slider', { name: 'זום דיגיטלי', exact: true });
  await expect(slider).toBeVisible();
  await expect(slider).toHaveAttribute('min', '1');
  await expect(slider).toHaveAttribute('max', '12');
  expect((await slider.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await expect.poll(() => page.evaluate(() => (window as any).__zoomPixels.some((rgb: number[]) => rgb[0] > 240 && rgb[2] < 15))).toBe(true);
  expect(await dialog.locator('.tm-sheet-body').evaluate(el => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth)).toBe(true);
  await dialog.getByRole('button', { name: 'הגדלה פי 2' }).click();
  await expect(slider).toHaveValue('2');
  await expect(dialog.getByRole('button', { name: 'הגדלה פי 2' })).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByRole('button', { name: 'הגדלה פי 1', exact: true }).click();
  await expect(slider).toHaveValue('1');
  await dialog.getByRole('button', { name: 'הגדלה פי 10' }).click();
  await expect(slider).toHaveValue('10');
  await expect(dialog.getByText('מייצבים את התמונה…')).toBeVisible();
  const count=()=>page.evaluate(()=> (window as any).__zoomPixels.length as number);
  const before=await count();
  await page.waitForTimeout(350);
  await dialog.getByRole('button',{name:'הגדלה פי 2',exact:true}).click();
  const after=await count();
  expect(after).toBe(before);
  await page.waitForTimeout(400);
  expect(await count()).toBe(after);
  await expect.poll(count).toBeGreaterThan(after);
  await dialog.getByRole('button',{name:'הגדלה פי 10',exact:true}).click();
  await expect(dialog.locator('.scan-camera-frame')).toHaveCSS('transform', 'matrix(10, 0, 0, 10, 0, 0)');
  await slider.focus();
  await page.keyboard.press('Home');
  for (let step = 0; step < 10; step++) await page.keyboard.press('ArrowRight');
  await expect(slider).toHaveValue('2');
  await expect(dialog.locator('.scan-camera-frame')).toHaveCSS('transform', 'matrix(2, 0, 0, 2, 0, 0)');
  await expect.poll(() => page.evaluate(() => (window as any).__zoomPixels.some((rgb: number[]) => rgb[0] < 15 && rgb[2] > 240))).toBe(true);
  await slider.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(slider).toHaveValue('1.9');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.setViewportSize({ width: 568, height: 320 });
  expect(await dialog.locator('.tm-sheet-body').evaluate(el => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth)).toBe(true);
  await dialog.getByRole('button', { name: 'סגירת מצלמה', exact: true }).click();
  await expect(slider).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => (window as any).__zoomStream.getTracks().every((track: MediaStreamTrack) => track.readyState === 'ended'))).toBe(true);
});

test('manual entry opens the field for each scan step on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await signedInWithData(page, { fillups: [] });
  await page.goto('/fillup/new');
  const dialog = page.getByRole('dialog', { name: 'תדלוק בשני צילומים' });
  for (const field of ['fillup-total', 'fillup-odometer']) {
    await page.getByTestId('fillup-camera').click();
    if (field === 'fillup-odometer') await dialog.getByRole('button', { name: 'דילוג לקילומטראז׳' }).click();
    expect(await dialog.locator('.tm-sheet-body').evaluate(el => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth)).toBe(true);
    await dialog.getByRole('button', { name: 'מילוי ידני' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId(field)).toBeFocused();
  }
});

test('manual odometer saves exactly the full reading after just three keystrokes', async ({page}) => {
  const scope = await fillupFixture(page, {history:'baseline'});
  await page.goto('/fillup/new');
  await page.getByTestId('fillup-liters').fill('25');
  await page.getByTestId('fillup-price').fill('7');
  await setFillupEndState(page, 'full');
  const field = page.getByTestId('fillup-odometer');
  await field.click();
  await expect(field).toHaveValue('100');
  await page.keyboard.type('450');
  await expect(field).toHaveValue('100450');
  await page.getByTestId('fillup-save').click();
  await expect(page.getByTestId('fillup-saved')).toBeVisible();
  expect((await newServerFillup(scope, 100450)).data).toMatchObject({odometer:100450, liters:25});
});

test('manual odometer starts with a safe prefix without recording it or overriding a complete value', async ({ page }) => {
  await signedInWithData(page, { fillups: [{ id:'prior',date:new Date(Date.now()-86400000),odometer:128100,liters:40 }] });
  await page.goto('/fillup/new');
  const field=page.getByTestId('fillup-odometer');
  await expect(field).toHaveValue('');
  await field.click();
  await expect(field).toHaveValue('128');
  expect(await field.evaluate(input => (input as HTMLInputElement).selectionStart)).toBe(3);
  await page.getByTestId('fillup-total').click();
  await expect(field).toHaveValue('');
  await field.click();
  await expect(field).toHaveValue('128');
  await page.keyboard.type('450');
  await expect(field).toHaveValue('128450');
  await page.getByTestId('fillup-total').click();
  await expect(field).toHaveValue('128450');
});

test('manual odometer accepts a complete reading from typing or replacement with a suggested prefix', async ({ page }) => {
  await signedInWithData(page, { fillups: [{ id:'prior',date:new Date(Date.now()-86400000),odometer:128100,liters:40 }] });
  await page.goto('/fillup/new');
  const field=page.getByTestId('fillup-odometer');
  await field.click();
  await page.keyboard.type('129020');
  await expect(field).toHaveValue('129020');
  await page.getByTestId('fillup-total').click();
  await expect(field).toHaveValue('129020');
  await field.fill('');
  await page.getByTestId('fillup-total').click();
  await field.click();
  await field.fill('129050');
  await page.getByTestId('fillup-total').click();
  await expect(field).toHaveValue('129050');
});

test('manual odometer leaves the whole input editable near a thousand boundary', async ({ page }) => {
  await signedInWithData(page, { fillups: [{ id:'prior',date:new Date(Date.now()-86400000),odometer:128980,liters:40 }] });
  await page.goto('/fillup/new');
  const field=page.getByTestId('fillup-odometer');
  await field.click();
  await expect(field).toHaveValue('128');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('9020');
  await expect(field).toHaveValue('129020');
});

for (const typed of [false, true]) test('manual odometer with delayed history, manual entry already started: '+typed, async ({page}) => {
  const scope = await signedInWithData(page, {fillups: []});
  await page.goto('/fillup/new');
  const field = page.getByTestId('fillup-odometer');
  await field.focus();
  await expect(field).toHaveValue('');
  if (typed) await page.keyboard.type('19');
  await seedFillups(scope.uid, scope.vehicleId, [{id:'prior', date:new Date(Date.now()-86400000), odometer:173420, liters:40}]);
  await expect(field).toHaveAttribute('placeholder','173420');
  await expect(field).toHaveValue(typed ? '19' : '173');
  await page.keyboard.type(typed ? '0050' : '695');
  await expect(field).toHaveValue(typed ? '190050' : '173695');
});

test('manual odometer accepts grouped full paste and explicit clearing of prefilled digits', async ({page}) => {
  await signedInWithData(page, {fillups: [{id:'prior', date:new Date(Date.now()-86400000), odometer:173420, liters:40}]});
  await page.goto('/fillup/new');
  const field = page.getByTestId('fillup-odometer');
  await field.focus();
  await expect(field).toHaveValue('173');
  await page.keyboard.insertText('174,009');
  await expect(field).toHaveValue('174,009');
  await field.fill('');
  await field.blur();
  await field.focus();
  await expect(field).toHaveValue('173');
  await field.fill('');
  await expect(field).toHaveValue('');
  await page.keyboard.type('174120');
  await expect(field).toHaveValue('174120');
});

for (const choose of [true,false]) test('weak odometer alternatives require a deliberate '+(choose?'choice':'rejection'), async ({ page }) => {
  await signedInWithData(page, { fillups: [{ id:'prior',date:new Date(Date.now()-86400000),odometer:128100,liters:40 }] });
  await page.goto('/fillup/new');
  await page.getByTestId('fillup-camera').click();
  await page.evaluate(()=>{
    window.Worker=class {
      onmessage?: (event:MessageEvent)=>void;
      postMessage(){
        setTimeout(()=>this.onmessage?.(new MessageEvent('message',{data:{status:'unreadable',candidates:2,odometerChoices:['128450','128460','128480']}})),100);
      }
      terminate(){}
    } as unknown as typeof Worker;
    Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async()=>{
      const canvas=document.createElement('canvas');canvas.width=480;canvas.height=320;
      const ctx=canvas.getContext('2d')!,stream=canvas.captureStream(20);
      let i=0;
      const timer=setInterval(()=>{if(!stream.active)return clearInterval(timer);ctx.fillStyle='rgb('+(50+(++i%100))+',70,100)';ctx.fillRect(0,0,480,320);},50);
      return stream;
    }});
  });
  const dialog=page.getByRole('dialog');
  await dialog.getByRole('button',{name:'דילוג לקילומטראז׳'}).click();
  await dialog.getByRole('button',{name:'פתיחת מצלמה',exact:true}).click();
  const offer=dialog.getByRole('group',{name:'הצעת קילומטראז׳'});
  await expect(offer).toBeVisible({timeout:12000});
  await expect(offer.getByRole('button',{name:/1284[568]0/})).toHaveCount(3);
  await expect(page.getByTestId('fillup-odometer')).toHaveValue('');
  if(choose){
    await offer.getByRole('button',{name:/128460/}).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId('fillup-odometer')).toHaveValue('128460');
  } else {
    await offer.getByRole('button',{name:'אף אחת מהן'}).click();
    await expect(offer).toHaveCount(0);
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId('fillup-odometer')).toHaveValue('');
  }
});

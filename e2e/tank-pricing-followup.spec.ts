import { test, expect } from '@playwright/test';
import { signedInWithData } from './helpers/app';
import { getDocument, seedRegulatedPrice, setDocument } from './helpers/emulator';
import { holdFirestoreDisk, releaseFirestoreDisk, waitForDiskAttempt } from './helpers/disk';
import { outboxCount } from './helpers/pwa';
test.use({serviceWorkers:'block'});

const car={make:'מבחן',model:'מיכל',tankLiters:50,tankLitersSource:'user' as const,declaredKmPerLiter:15,manualPricePerLiter:8.1};
const DAY=86400000;

test('a discount waits for the SDK disk before closing and survives immediate reload without server acknowledgement', async ({ page, context }) => {
 const { uid, vehicleId } = await signedInWithData(page, { vehicle: car, regulatedPrice: 8 });
 const path = `users/${uid}/vehicles/${vehicleId}`;
 await page.goto('/fillup/new');
 await expect(page.getByTestId('fillup-price')).toHaveValue('8');
 await page.goto('/settings');
 await page.getByTestId('account-discount').click();
 const dialog = page.getByRole('dialog', { name: 'הנחה בתדלוק', exact: true });
 await dialog.getByRole('radio', { name: 'אחוזים', exact: true }).click();
 await dialog.getByLabel('שיעור ההנחה', { exact: true }).fill('5');
 const firestore = new RegExp(`127\\.0\\.0\\.1:${process.env.CARE_FIRESTORE_PORT ?? '8080'}/`);
 await context.route(firestore, route => route.abort('connectionfailed'));
 try {
  await holdFirestoreDisk(page);
  try {
   await dialog.getByRole('button', { name: 'שמירה', exact: true }).click();
   await expect.poll(() => outboxCount(page, uid)).toBe(1);
   await waitForDiskAttempt(page);
   // The independent outbox can commit before Firestore has persisted the actual mutation.
   await expect(dialog).toBeVisible();
   await expect(dialog.getByRole('button', { name: 'שמירה', exact: true })).toBeDisabled();
  } finally {
   await releaseFirestoreDisk(page);
  }
  await expect(dialog).toHaveCount(0);
  expect((await getDocument(path))?.priceDiscount).toBeUndefined();
  await page.goto('/fillup/new');
  await expect(page.getByTestId('fillup-price')).toHaveValue('7.6');
  await page.reload();
  await expect(page.getByTestId('fillup-price')).toHaveValue('7.6');
  await expect.poll(() => outboxCount(page, uid)).toBe(1);
  expect((await getDocument(path))?.priceDiscount).toBeUndefined();
 } finally {
  await context.unroute(firestore);
 }
 await page.reload();
 await expect.poll(async () => (await getDocument(path))?.priceDiscount).toEqual({ kind: 'percent', value: 5 });
 expect((await getDocument(path))?.manualPricePerLiter).toBeNull();
 await expect.poll(() => outboxCount(page, uid)).toBe(0);
});

test('official price stays live; amount and percent discounts persist without a fixed override',async({page})=>{
 const {uid,vehicleId}=await signedInWithData(page,{vehicle:car,regulatedPrice:7.77});
 await page.goto('/fillup/new');
 await expect(page.getByLabel('מחיר לליטר',{exact:true})).toHaveValue('7.77');
 await seedRegulatedPrice(8);
 await expect(page.getByLabel('מחיר לליטר',{exact:true})).toHaveValue('8');
 await page.goto('/settings');
 await page.getByTestId('account-discount').click();
 await page.getByRole('radio',{name:'אחוזים',exact:true}).click();
 await page.getByLabel('שיעור ההנחה',{exact:true}).fill('5');
 await page.getByRole('dialog').getByRole('button',{name:'שמירה',exact:true}).click();
 await expect(page.getByRole('dialog')).toHaveCount(0);
 const path=`users/${uid}/vehicles/${vehicleId}`;
 await page.goto('/fillup/new');
 await expect(page.getByLabel('מחיר לליטר',{exact:true})).toHaveValue('7.6');
 // Closing the editor follows durable local acceptance; server ACK is a
 // separate assertion and must not depend on a synchronous REST read race.
 await expect.poll(async()=>(await getDocument(path))?.priceDiscount,{timeout:20000}).toEqual({kind:'percent',value:5});
 await expect.poll(async()=>(await getDocument(path))?.manualPricePerLiter,{timeout:20000}).toBeNull();
 await seedRegulatedPrice(7.77);
 await expect(page.getByLabel('מחיר לליטר',{exact:true})).toHaveValue('7.382');
 await page.goto('/settings');
 await page.getByTestId('account-discount').click();
 await page.getByRole('radio',{name:'₪ לליטר',exact:true}).click();
 await page.getByLabel('הנחה לליטר',{exact:true}).fill('0.2');
 await page.getByRole('dialog').getByRole('button',{name:'שמירה',exact:true}).click();
 await expect(page.getByRole('dialog')).toHaveCount(0);
 await page.goto('/fillup/new');
 await expect(page.getByLabel('מחיר לליטר',{exact:true})).toHaveValue('7.57');
 await page.reload();
 await expect(page.getByLabel('מחיר לליטר',{exact:true})).toHaveValue('7.57');
 // An actual receipt edit is scoped to that receipt and must survive a refresh.
 await page.getByLabel('מחיר לליטר',{exact:true}).fill('7.4');
 await seedRegulatedPrice(8);
 await expect(page.getByLabel('מחיר לליטר',{exact:true})).toHaveValue('7.4');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('learned fuel falls with time, twenty gauge ticks track the chosen level, and correction clears the warning',async({page},testInfo)=>{
 await page.emulateMedia({reducedMotion:'reduce'});
 const now=Date.now();
 const {uid,vehicleId}=await signedInWithData(page,{vehicle:car,regulatedPrice:7.77,fillups:[0,1,2,3].map(i=>({id:`h${i}`,date:new Date(now-(3-i)*7*DAY),odometer:10000+i*450,liters:30}))});
 const base=`users/${uid}/vehicles/${vehicleId}`;
 await setDocument(base+'/fillups/h3',{...(await getDocument(base+'/fillups/h3')),tankSchemaVersion:2,fillEndState:'partial',fillEndStateSource:'user-confirmed',isFullTank:false,preFillLevel:.9,preFillLevelSource:'direct-gauge'});
 await page.getByTestId("tank-hero").click();
 await expect(page.getByTestId("tank-sheet").locator(".tm-tank-warning")).toBeVisible();
 await page.keyboard.press("Escape");
 await expect(page.getByTestId('current-tank-level')).toHaveText('כ־100%');
 await page.clock.install({time:new Date(now)});
 await page.clock.setSystemTime(new Date(now+DAY));
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect.poll(async()=>Number((await page.getByTestId('current-tank-level').innerText()).replace(/[^0-9]/g,''))).toBeLessThan(100);
 await page.clock.setSystemTime(new Date(now));
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await page.getByTestId("tank-hero").click();
 const slider=page.getByRole('slider');
 await slider.press('Home');
 for(let i=0;i<8;i++)await slider.press('ArrowUp');
 await expect(slider).toHaveValue('0.4');
 await expect(slider).toHaveAttribute('aria-valuetext','40%');
 await expect(page.getByTestId("tank-gauge").locator(".tm-gauge-tick")).toHaveCount(20);
 await expect(page.getByTestId("tank-gauge").locator(".tm-gauge-tick-filled")).toHaveCount(8);
 await page.screenshot({path:testInfo.outputPath('gauge-aligned.png')});
 await page.getByTestId('tank-save-gauge').click();
 await expect(page.getByRole('dialog')).toHaveCount(0);
 await page.getByTestId('tank-hero').click();
 await expect(page.getByTestId('tank-sheet').locator('.tm-tank-warning')).toHaveCount(0);
 await page.keyboard.press('Escape');
 await expect(page.getByTestId('current-tank-level')).toHaveText('כ־40%');
 await page.clock.setSystemTime(new Date(now+DAY));
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect.poll(async()=>Number((await page.getByTestId('current-tank-level').innerText()).replace(/[^0-9]/g,''))).toBeLessThan(40);
 await page.clock.setSystemTime(new Date(now+30*DAY));
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await expect(page.getByTestId('current-tank-level')).toHaveText('כמות הדלק לא ידועה');
});

test('RTL price comparison and money cards align their figures to the right',async({page},testInfo)=>{
 const now=Date.now();
 await signedInWithData(page,{vehicle:car,regulatedPrice:7.77,fillups:[0,1,2].map(i=>({id:`s${i}`,date:new Date(now-(2-i)*3*DAY),odometer:10000+i*450,liters:30,pricePerLiter:7.5,stationName:`תחנת בדיקה ${i}`}))});
 await page.goto('/stats');
 await page.getByRole('button',{name:'מחירים',exact:true}).click();
 await page.getByText('עוד על המחירים',{exact:true}).click();
 for(const label of ['מול המחיר להשוואה בתאריכי התדלוקים','התדלוק היקר ביותר בתקופה']){
  const card=page.getByText(label,{exact:true}).locator('..');
  const number=card.locator('[dir="ltr"]').first();
  const n=await number.boundingBox(), c=await card.boundingBox();
  expect(c!.x+c!.width-n!.x-n!.width).toBeLessThan(22);
 }
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:testInfo.outputPath('prices-rtl.png'),fullPage:true});
});

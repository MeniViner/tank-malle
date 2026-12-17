import { test, expect } from '@playwright/test';
import { AUTH_HOST, getDocument, listDocuments, resetEmulators, seedVehicle, setActiveVehicle, setDocument } from './helpers/emulator';
test.use({viewport:{width:390,height:844}});
test('parking opens above the unchanged refuel button, saves in the ledger and suggests previous places', async({page},testInfo)=>{
  test.setTimeout(120000);
  // The feature is independent of the Google popup; exercise the supported
  // real password flow with a fake account in the local emulator.
  await resetEmulators();
  const email='parking@example.test',password='Parking-test-local-123!';
  const account=await fetch(`${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=local-test`,{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password,returnSecureToken:true}),
  });
  expect(account.ok).toBe(true);
  const {localId:uid}=await account.json() as {localId:string};
  await page.goto('/');
  const skip=page.getByRole('button',{name:'דלג',exact:true});
  await expect(async()=>expect((await skip.count())+(await page.getByTestId('signin').count())).toBeGreaterThan(0)).toPass();
  if(await skip.count())await skip.click();
  await page.getByTestId('signin-email-toggle').click();
  await page.getByTestId('signin-consent').check();
  await page.getByLabel('אימייל',{exact:true}).fill(email);
  await page.getByLabel('סיסמה',{exact:true}).fill(password);
  await page.getByTestId('signin-email-submit').click();
  await expect(page.getByTestId('signin')).toHaveCount(0);
  await expect.poll(async()=> (await getDocument(`users/${uid}`))?.settings).toBeTruthy();
  await seedVehicle(uid,'v1',{make:'יונדאי',model:'i20',year:2012,tankLiters:45,tankLitersSource:'user'});
  await setActiveVehicle(uid,'v1');
  const path=`users/${uid}/vehicles/v1/vehicleExpenses`;
  await setDocument(path+'/known',{schemaVersion:1,version:1,title:'חניה',category:'parking',day:'2026-12-01',costAgorot:1200,notes:'',parkingCity:'אשקלון',parkingPlace:'מרכז'});
  await page.goto('/');
  const parking=page.getByTestId('parking-fab'),refuel=page.getByTestId('refuel-fab');
  await expect(parking).toBeVisible();
  const p=(await parking.boundingBox())!,f=(await refuel.boundingBox())!;
  expect(p.y+p.height).toBeLessThan(f.y);expect(p.height).toBeGreaterThanOrEqual(44);
  expect(f.width).toBe(72);expect(f.height).toBe(72);
  await page.screenshot({path:testInfo.outputPath('parking-home.png'),animations:'disabled'});
  await parking.click();
  await expect(page.getByTestId('care-entry')).toHaveAttribute('data-collection','vehicleExpenses');
  await expect(page.getByTestId('care-cost')).toBeVisible();
  await page.screenshot({path:testInfo.outputPath('parking-form.png'),animations:'disabled'});
  await page.getByTestId('parking-suggestions').getByRole('button',{name:/מרכז/}).click();
  await expect(page.getByTestId('parking-city')).toHaveValue('אשקלון');
  await expect(page.getByTestId('parking-place')).toHaveValue('מרכז');
  await page.getByTestId('parking-receipt-open').click();
  const image=await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=1100;c.height=380;
    const ctx=c.getContext('2d')!;ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);
    ctx.fillStyle='#000';ctx.font='44px sans-serif';
    ['Parking receipt','Total paid: 24.50','City: Jerusalem','Parking lot: Central'].forEach((line,index)=>ctx.fillText(line,25,65+index*70));
    return c.toDataURL('image/png').split(',')[1];
  });
  await page.getByLabel('בחירת תמונה',{exact:true}).setInputFiles({name:'receipt.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')});
  await expect(page.getByTestId('parking-receipt-apply')).toBeVisible({timeout:65000});
  await expect(page.getByLabel('סכום ששולם',{exact:true})).toHaveValue('24.5');
  await page.getByTestId('parking-receipt-apply').click();
  await expect(page.getByTestId('care-cost')).toHaveValue('24.5');
  await expect(page.getByTestId('parking-city')).toHaveValue('Jerusalem');
  await page.getByTestId('care-save').click();
  await expect(page.getByTestId('care-entry')).toHaveCount(0);
  await expect.poll(async()=>JSON.stringify(await listDocuments(path))).toContain('2450');
  await page.goto('/stats?tab=spend&period=all');
  await expect(page.getByTestId('parking-by-city')).toContainText('Jerusalem');
  await expect(page.getByTestId('parking-by-place')).toContainText('Central');
  await expect(page.getByTestId('parking-by-month')).toBeVisible();
  await page.goto('/');
  await refuel.click();
  await expect(page).toHaveURL(/\/fillup\/new/);
});

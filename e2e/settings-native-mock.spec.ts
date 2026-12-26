import { expect, test } from '@playwright/test';
import { signedInWithData } from './helpers/app';
import { getDocument } from './helpers/emulator';

// Real React settings and real JS bridge adapters. Only the Android transport
// and availability marker are mocked. No native package is built or installed.
test('Android Auto settings use the selected vehicle and honor both permission and reminder dependencies', async ({page}) => {
  const evidence = process.env.SETTINGS_EVIDENCE_DIR;
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.addInitScript(() => {
    const headers = (name:string, methods:string[]) => ({name,methods:methods.map(name=>({name,rtype:'promise'}))});
    const native = {scope:'',status:'off',trips:[{start:Date.now()-3600000,end:Date.now()-1800000,km:14}], entry:false,location:'denied',notifications:'denied',calls:[] as Array<{plugin:string,method:string,scope?:string}>};
    Object.assign(window,{androidBridge:{},testAuto:native,Capacitor:{
      PluginHeaders:[headers('TankTrips',['bind','read','start','stop','clear']),headers('CarDashboard',['entryReminder']),headers('Geolocation',['requestPermissions']),headers('LocalNotifications',['requestPermissions'])],
      nativePromise:async(plugin:string,method:string,opts:Record<string,string|boolean> = {})=> {
        native.calls.push({plugin,method,scope:opts.scope as string});
        if(plugin==='Geolocation') return {location:native.location};
        if(plugin==='LocalNotifications') return {display:native.notifications};
        if(method==='bind') {native.scope=`${opts.owner}/${opts.vehicle}`;return;}
        if(opts.scope!==native.scope) throw Error('scope mismatch');
        if(method==='start') native.status='waiting';
        if(method==='stop') native.status='off';
        if(method==='clear') native.trips=[];
        if(method==='read') return {status:native.status,trips:native.trips};
        if(method==='entryReminder') {if(typeof opts.enabled==='boolean')native.entry=opts.enabled;return {enabled:native.entry};}
      },
    }});
  });
  await page.route(url=>url.pathname==='/src/lib/native/trips.ts',async route=>{
    const response=await route.fetch();
    const source=(await response.text()).replace(/import\s*\{\s*nativeBuild\s*\}\s*from\s*["'][^"']+["'];?/, 'const nativeBuild = true;');
    await route.fulfill({response,body:source});
  });
  const {uid,vehicleId}=await signedInWithData(page);
  await page.getByTestId('open-account').click();
  await expect(page.getByTestId('settings-hub').getByRole('link')).toHaveCount(8);
  if(evidence) await page.screenshot({path:`${evidence}/tank-settings-390-android-hub-mock.png`,fullPage:true});
  await page.getByTestId('settings-category-android-auto').click();
  const path='/src/lib/native/trips.ts';
  await page.evaluate(async({path,uid,vehicleId})=>{const {bindTrips}=await import(path);await bindTrips(uid,vehicleId);},{path,uid,vehicleId});
  const trip=page.getByRole('switch',{name:'מדידת מרחק לרכב הזה'});
  const entry=page.getByRole('switch',{name:'תזכורת בטלפון בכניסה לרכב'});
  await expect(trip).toBeEnabled();await expect(entry).toBeEnabled();
  if(evidence)await page.screenshot({path:`${evidence}/tank-settings-390-auto-mock.png`,fullPage:true});
  const info=page.getByRole('button',{name:'איך פועלת מדידת נסיעות'});
  await info.click();await expect(info).toHaveAttribute('aria-expanded','true');
  const sheet=page.getByRole('dialog').filter({hasText:'איך זה עוזר?'});
  await expect(sheet).toContainText('המסלול לא נשמר');
  if(evidence)await page.screenshot({path:`${evidence}/tank-settings-390-auto-info-mock.png`,fullPage:true});
  await sheet.getByRole('button',{name:'הבנתי'}).click();
  await expect(info).toBeFocused();
  await expect(trip).not.toBeChecked();
  await trip.click();await expect(page.getByRole('alert')).toContainText('מיקום מדויק');await expect(trip).not.toBeChecked();
  await entry.click();await expect(page.getByRole('alert').filter({hasText:'לאפשר התראות לטנק מלא'})).toBeVisible();await expect(entry).not.toBeChecked();
  await page.evaluate(()=>{Object.assign(Reflect.get(window,'testAuto'),{location:'granted',notifications:'granted'});});
  await trip.click();await expect(trip).toBeChecked();await expect(page.getByRole('status')).toContainText('ממתין לחיבור Android Auto');
  await entry.click();await expect(entry).toBeChecked();
  await page.getByRole('button',{name:/מדידות והשוואה/}).click();
  await page.getByRole('button',{name:'השוואה מול תדלוקים מלאים'}).click();
  await expect(page.getByText('עדיין אין תדלוק מלא מתאים אחרי נסיעה שנמדדה.')).toBeVisible();
  await page.getByRole('button',{name:'מחיקת מדידות',exact:true}).click();
  const confirmation=page.getByRole('alertdialog',{name:'למחוק את מדידות הנסיעה?'});
  await confirmation.getByRole('button',{name:'ביטול'}).click();
  await expect(confirmation).toHaveCount(0);
  await page.getByRole('button',{name:'מחיקת מדידות',exact:true}).click();
  await confirmation.getByRole('button',{name:'מחיקת מדידות',exact:true}).click();
  await expect(page.getByRole('button',{name:/מדידות והשוואה/})).toBeDisabled();
  await trip.click();await expect(trip).not.toBeChecked();
  await page.getByRole('button',{name:'חזרה להגדרות'}).click();
  await page.getByTestId('settings-category-notifications').click();
  await page.getByRole('switch',{name:'טסט, ביטוח וטיפולים'}).click();
  await expect.poll(async()=>(await getDocument(`users/${uid}`))?.settings).toMatchObject({reminderNotifications:false});
  await page.getByRole('button',{name:'חזרה להגדרות'}).click();await page.getByTestId('settings-category-android-auto').click();
  await expect(entry).toBeDisabled();await expect(entry).not.toBeChecked();
  await page.getByRole("button",{name:"חזרה להגדרות"}).click();
  await page.getByTestId("settings-category-notifications").click();
  await page.getByTestId("account-all-notifications").click();
  await page.getByRole("button",{name:"הגדרת תזכורת בכניסה לרכב",exact:true}).click();
  await expect(page).toHaveURL(/\/account\/android-auto$/);
  const calls=await page.evaluate(()=>Reflect.get(window,'testAuto').calls);
  for (const method of ['start','stop','clear','entryReminder']) expect(calls).toContainEqual(expect.objectContaining({method,scope:`${uid}/${vehicleId}`}));
});

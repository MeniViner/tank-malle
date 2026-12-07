import { expect, test, type Locator } from '@playwright/test';
import { resolve } from 'node:path';
import { writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { galleryAccount, type Theme } from './helpers/design-v3-gallery';
import { listDocuments, setActiveVehicle, setDocument } from './helpers/emulator';
import { setCareTitle } from './helpers/care';

const output = process.env.PHONE_REVIEW_OUT;
test.skip(!output, 'Opt-in capture of the phone review from the isolated Firebase emulators.');
test.use({ viewport: { width: 390, height: 844 }, locale: 'he-IL', timezoneId: 'Asia/Jerusalem', reducedMotion: 'reduce' });
const themes = (process.env.PHONE_THEME ? [process.env.PHONE_THEME] : ['light','dark']) as Theme[];
const groups = (process.env.PHONE_GROUP ?? 'consent,service,fuel,expense,issue,tire,ev').split(',');
for (const theme of themes) for (const group of groups) test('phone notes ' + theme + ' ' + group, async ({page}) => {
  const enabled = (name: string) => name === group;
  test.setTimeout(240000);
  await page.emulateMedia({ colorScheme: theme });
  page.setDefaultTimeout(9000);
  async function capture(id: string, ready: Locator, crop?: Locator, targets?: Record<string, Locator>) {
    await expect(ready.first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(160);
    const buffer = crop ? await crop.screenshot({animations:'disabled'}) : await page.screenshot({animations:'disabled'});
    await sharp(buffer).webp({quality:78}).toFile(resolve(output!,id+'-390-'+theme+'.webp'));
    if (theme === 'light' && targets && process.env.PHONE_TARGETS_OUT) {
      const boxes: Record<string, number[]> = {};
      for (const [target, control] of Object.entries(targets)) {
        const box = await control.boundingBox();
        if (box && box.y >= 0 && box.y + box.height <= 845) {
          boxes[target] = [box.x/390,box.y/844,box.width/390,box.height/844].map(fraction => Math.round(fraction * 10000)/100);
        }
      }
      await writeFile(resolve(process.env.PHONE_TARGETS_OUT,id+'.json'),JSON.stringify(boxes));
    }
  }
  if (enabled('consent')) {
    // The disclosure is deliberately absent in emulator builds with measurement disabled.
    await page.goto('https://tank-malle.web.app/');
    await page.getByRole('button',{name:'דלג'}).click();
    const without = page.getByRole('button',{name:'אישור ללא מדידה'});
    await expect(without).toBeVisible();
    await expect(page.getByTestId('signin-consent')).not.toBeChecked();
    await capture('signin', without);
    await capture('signin-consent', without, page.locator('.entry-signin-form'));
    return;
  }
  const scope = await galleryAccount(page,theme);
  const stop = async () => { await page.goto('/drive-stop'); await expect(page.getByRole('button',{name:'רישום תקלה',exact:true})).toBeVisible(); };
  async function docId(collection: string, predicate: (d: Record<string,unknown>)=>boolean) {
    const id = async () => (await listDocuments(scope.base+'/'+collection)).find(row=>predicate(row.data))?.id;
    await expect.poll(id).toBeTruthy();
    return (await id())!;
  }
  if (enabled('service')) {
    await page.goto('/vehicle');
    await page.getByRole('button',{name:'הוספת טיפול',exact:true}).click();
    for(const width of [320,360,390]) {
      await page.setViewportSize({width,height:844});
      await page.evaluate(()=>document.fonts.ready);
      const bad=await page.locator('.care-choice-multi > span:nth-child(2)').evaluateAll(items=>items.filter(el=>{
        const r=document.createRange();r.selectNodeContents(el);
        return r.getClientRects().length!==1 || el.scrollWidth > el.clientWidth+1;
      }).map(el=>el.textContent));
      expect(bad,'choice should fit at '+width+'px').toEqual([]);
    }
    await capture('sheet-service',page.getByTestId('care-entry'));
    await page.getByTestId('care-job-periodic').click();
    await page.getByTestId('care-job-oil').click();
    await page.getByTestId('care-next').click();
    await capture('service-details', page.getByTestId('care-save'));
  }
  if (enabled('fuel')) {
    await stop();
    await capture('drive-stop',page.getByRole('button',{name:'תזכורת חודשית ללחץ אוויר'}),undefined,{
      'parked-fill':page.getByRole('button',{name:'תדלוק חדש',exact:true}), 'sheet-expense':page.getByRole('button',{name:'רישום הוצאה',exact:true}),
      'sheet-issue-new':page.getByRole('button',{name:'רישום תקלה',exact:true}), 'tire-plan':page.getByRole('button',{name:'תזכורת חודשית ללחץ אוויר',exact:true}),
    });
    // Supply only projected stop data at the native bridge boundary. The app renders its real list and handoff.
    await page.addInitScript(() => {
      // Capacitor captures the headers when a plugin is registered.
      const cap = (window as any).Capacitor ??= {};
      cap.PluginHeaders = [{name:'CarDashboard', methods:['stops','finishStop','publish','entryReminder'].map(name=>({name,rtype:'promise'}))}];
      cap.nativePromise = async (_:string,method:string) => method === 'stops' ? {items:[
        {id:'33643858-2511-4a16-b0d3-294ca44fe973',at:Date.now()-900000,kind:'fillup',station:{name:'תחנת השדרה'}},
        {id:'33643858-2511-4a16-b0d3-294ca44fe974',at:Date.now()-3600000,kind:'issue'}]} : {};
    });
    await page.reload();
    await expect(page.getByRole('button',{name:'תדלוק חדש',exact:true})).toBeVisible();
    await page.evaluate(() => {
      (window as any).Capacitor.getPlatform = () => 'android';
      window.dispatchEvent(new Event('parked-stops-changed'));
    });
    const complete=page.getByRole('button',{name:'השלמת תדלוק',exact:true});
    await capture('parked-marks',complete,undefined,{'parked-fill':complete,'sheet-issue-new':page.getByRole('button',{name:'השלמת תקלה'})});
    await complete.click();
    const suffix=page.getByLabel('שלוש ספרות אחרונות במד המרחק');
    await capture('parked-fill',suffix,undefined,{'parked-confirm':suffix});
    await suffix.fill('240');
    const confirm=page.getByRole('button',{name:/אישור 172,?240 ק״מ/});
    await capture('parked-confirm',confirm,undefined,{'parked-filled':confirm});
    await confirm.click();
    await page.getByTestId('fillup-liters').fill('20');
    await page.getByTestId('fillup-price').fill('7.35');
    await page.getByRole('radio',{name:'מילאתי עד הסוף'}).click();
    await capture('parked-filled',page.getByTestId('fillup-save'),undefined,{'parked-saved':page.getByTestId('fillup-save')});
    await page.getByTestId('fillup-save').click();
    await expect(page.getByTestId('fillup-saved')).toHaveAttribute('data-write-state','accepted');
    await capture('parked-saved',page.getByTestId('fillup-saved'));
  }
  if (enabled('expense')) {
    await stop();
    await page.getByRole('button',{name:'רישום הוצאה',exact:true}).click();
    await capture('sheet-expense',page.getByTestId('care-category-parking'));
    await page.getByTestId('care-category-parking').click();
    await page.getByTestId('care-cost').fill('24');
    await capture('sheet-expense-details',page.getByTestId('care-save'));
    await setCareTitle(page,'חניה ליד המרפאה');
    await page.getByTestId('care-save').click();
    const id=await docId('vehicleExpenses',d=>d.title==='חניה ליד המרפאה');
    await page.goto('/history');
    await page.getByTestId('journal-entry-vehicleExpenses/'+id).click();
    await capture('parked-expense-saved',page.getByTestId('journal-entry-sheet'));
  }
  if (enabled('issue')) {
    await stop();
    await page.getByRole('button',{name:'רישום תקלה',exact:true}).click();
    await page.getByLabel('שם התקלה').fill('רעד קל בעצירה');
    await page.getByLabel('מה שמתם לב?').fill('הורגש כשהרכב עמד ברמזור');
    await capture('sheet-issue-new',page.getByRole('dialog'));
    await page.getByRole('button',{name:'שמירת תקלה',exact:true}).click();
    const id=await docId('vehicleIssues',d=>d.title==='רעד קל בעצירה');
    await page.goto('/vehicle/issues/'+id);
    await capture('parked-issue-saved',page.getByRole('heading',{name:'רעד קל בעצירה'}));
  }
  if (enabled('tire')) {
    await stop();
    await page.getByRole('button',{name:'תזכורת חודשית ללחץ אוויר'}).click();
    await capture('tire-plan',page.getByTestId('care-save'));
    await page.getByTestId('care-save').click();
    await page.getByRole('button',{name:'תזכורת לחץ האוויר שלי'}).click();
    await capture('parked-tire-saved',page.getByRole('heading',{name:'בדיקת לחץ אוויר'}));
  }
  if (enabled('ev')) {
    const id='review-electric', base='users/'+scope.uid+'/vehicles/'+id;
    await setDocument(base,{make:'BYD',model:'Atto 3',year:2024,fuelType:'other',powertrain:'ev',archived:false,createdAt:new Date()});
    await setActiveVehicle(scope.uid,id);
    await page.goto('/stats');
    await capture('ev-no-measurement',page.getByText('אין מדידה מלאה בתקופה הזו'));
    const day=86400000;
    const rows = [[22,42000,32,20,true],[17,42080,12,0,false],[13,42200,22,22,true],[8,42440,39,52,true],[3,42640,33,23,true]];
    for(const [i,r] of rows.entries()){
      const [ago,odo,q,total,full]=r;
      const date=new Date(Date.now()-Number(ago)*day);
      await setDocument(base+'/fillups/c'+i,{date,createdAt:date,odometer:odo,liters:q,energyUnit:'kWh',pricePerLiter:Number(total)/Number(q),totalCost:total,
        isFullTank:full,fillEndState:full?'full':'partial',fillEndStateSource:'user-confirmed',station:{name:i%2?'חניון העירייה':'העמדה בבית'}});
    }
    await capture('ev-insights',page.getByTestId('insights-consumption-average'));
    await page.goto('/stats?tab=price');
    await capture('ev-price',page.getByTestId('insights-paid-average'));
    await page.goto('/');
    await capture('ev-home',page.getByTestId('consumption-summary'));
    await page.goto('/history'); await capture('ev-journal',page.getByTestId('journal-page'));
    await page.goto('/vehicle'); await capture('ev-vehicle',page.getByRole('region',{name:'הרכב שלי',exact:true}));
    await page.goto('/fillup/new');
    await page.getByTestId('fillup-liters').fill('28');
    await page.getByTestId('fillup-total').fill('21');
    await page.getByTestId('fillup-odometer').fill('42820');
    await page.getByRole('switch',{name:'הסוללה הגיעה למאה אחוז'}).click();
    await capture('ev-charge',page.getByTestId('fillup-save'),undefined,{'ev-charge-saved':page.getByTestId('fillup-save')});
    await page.getByTestId('fillup-save').click();
    await expect(page.getByTestId('fillup-saved')).toHaveAttribute('data-write-state','accepted');
    await capture('ev-charge-saved',page.getByTestId('fillup-saved'));
    const saved = (await listDocuments(base+'/fillups')).find(r=>r.data.odometer===42820)!;
    expect(saved.data).toMatchObject({energyUnit:'kWh',liters:28,totalCost:21,isFullTank:true});
    await page.goto('/fillup/'+saved.id);
    await expect(page.getByRole('switch',{name:'הסוללה הגיעה למאה אחוז'})).toHaveAttribute('aria-checked','true');
    await page.getByTestId('fillup-total').fill('0');
    await page.getByTestId('fillup-save').click();
    await expect.poll(async ()=>(await listDocuments(base+'/fillups')).find(row=>row.id===saved.id)?.data)
      .toMatchObject({energyUnit:'kWh',liters:28,totalCost:0,pricePerLiter:0,isFullTank:true});
  }
});

import { expect, test } from '@playwright/test';
import { signedInWithData } from './helpers/app';
import { getDocument, seedVehicle, setDocument } from './helpers/emulator';
import { localDay } from '../src/lib/maintenance/model';

const activity = '/account/profile?sheet=activity';
const backName = 'חזרה לפעילות שלי';

test('activity reports partial mileage, links each fact to the right view, and returns one history entry', async ({page}) => {
  await page.setViewportSize({width:320,height:844});
  await page.emulateMedia({reducedMotion:'reduce'});
  const {uid,vehicleId} = await signedInWithData(page,{fillups:[
    {id:'first',date:new Date(Date.now()-10*86400000),odometer:100_000,liters:20,stationName:'תחנה לתדלוק ראשון'},
    {id:'last',date:new Date(Date.now()-2*86400000),odometer:105_555,liters:31,stationName:'תחנה לתדלוק אחרון'},
  ]});
  const account=`users/${uid}`, base=`${account}/vehicles/${vehicleId}`;
  await seedVehicle(uid,'empty',{make:'רכב',model:'נוסף'});
  await seedVehicle(uid,'old',{make:'רכב',model:'ארכיוני'});
  await setDocument(`${account}/vehicles/old`,{...await getDocument(`${account}/vehicles/old`),archived:true});
  await setDocument(`${base}/vehicleExpenses/excluded`,{schemaVersion:1,version:1,day:localDay(),category:'parking',title:'חניה מחוץ לסיכום',costAgorot:9900,notes:'',excluded:true});
  await setDocument(`${base}/vehicleExpenses/included`,{schemaVersion:1,version:1,day:localDay(),category:'wash',title:'הוצאה רגילה לבדיקה',costAgorot:5000,notes:''});
  await page.goto('/account/profile');
  await expect(page.getByText('שיטת התחברות',{exact:true})).toHaveCount(0);
  await page.getByTestId('account-identity').click();
  await expect(page.getByRole('dialog')).not.toContainText('חשבון Google');
  await page.keyboard.press('Escape');
  await page.getByTestId('account-activity').click();
  await expect(page).toHaveURL(activity);
  const dialog=page.getByRole('dialog',{name:'הפעילות שלי',exact:true});
  await expect(dialog.getByTestId('activity-mileage-value')).toContainText('5,555');
  await expect(dialog.getByTestId('activity-mileage-link')).toContainText(/1\s+מתוך\s+3/);
  await expect(dialog.getByRole('link')).toHaveCount(5);
  for(const link of await dialog.getByRole('link').all()) {
    const bounds=await link.boundingBox();expect(bounds!.height).toBeGreaterThanOrEqual(44);
    expect(bounds!.width).toBeGreaterThanOrEqual(200);
  }
  const evidence=process.env.SETTINGS_EVIDENCE_DIR;
  if(evidence) {
    await page.screenshot({path:`${evidence}/tank-activity-links-light-320.png`,animations:'disabled'});
    const profile=await getDocument(account);
    await setDocument(account,{...profile,settings:{...profile?.settings as object,theme:'dark'}});
    await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
    await page.setViewportSize({width:390,height:844});
    await page.screenshot({path:`${evidence}/tank-activity-links-dark-390.png`,animations:'disabled'});
  }
  await dialog.getByTestId('activity-vehicles-link').focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/settings/vehicles');
  await expect(page.getByRole('heading',{name:'בארכיון',exact:true})).toBeVisible();
  await page.getByRole('button',{name:backName,exact:true}).click();
  await expect(dialog).toBeVisible();
  await dialog.getByTestId('activity-fuel-link').click();
  await expect(page).toHaveURL('/history?kind=fuel');
  await expect(page.getByTestId('journal-filter-fuel')).toHaveAttribute('aria-pressed','true');
  await expect(page.getByText('תחנה לתדלוק אחרון')).toBeVisible();
  await expect(page.getByText('הוצאה רגילה לבדיקה')).toHaveCount(0);
  await expect(page.getByTestId('tab-bar')).toHaveCount(0);
  // Changing the pushed view's filters doesn't add a Back detour.
  await page.getByTestId('journal-filter-all').click();
  await expect(page).toHaveURL('/history');
  await page.goBack();
  await expect(page).toHaveURL(activity);
  await expect(dialog).toBeVisible();
  await dialog.getByTestId('activity-expenses-link').click();
  await expect(page).toHaveURL('/vehicle?tab=costs');
  await expect(page.getByRole('heading',{name:'עלויות הרכב',exact:true})).toBeVisible();
  await page.getByRole('button',{name:backName,exact:true}).click();
  await dialog.getByTestId('account-excluded').click();
  await expect(page).toHaveURL('/history?kind=expense&excluded=1');
  await expect(page.getByText('חניה מחוץ לסיכום',{exact:true})).toBeVisible();
  await expect(page.getByText('הוצאה רגילה לבדיקה',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:backName,exact:true}).click();
  await dialog.getByTestId('activity-mileage-link').click();
  await expect(page).toHaveURL('/history?kind=mileage');
  await expect(page.getByText('רשומות עם קריאת ק״מ',{exact:true})).toBeVisible();
  await expect(page.getByText('תחנה לתדלוק אחרון')).toBeVisible();
  await expect(page.getByText('הוצאה רגילה לבדיקה',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:backName,exact:true}).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button',{name:'סגירה',exact:true}).click();
  await expect(page).toHaveURL('/account/profile');
  await expect(dialog).toHaveCount(0);
});

test('an activity deep link with no mileage evidence stays unknown, never zero', async ({page}) => {
  await signedInWithData(page);
  await page.goto(activity);
  const row=page.getByTestId('activity-mileage-link');
  await expect(row).toContainText('אין מרחק שניתן לחשב מקריאות הק״מ');
  await expect(row.getByTestId('activity-mileage-value')).toHaveText('—');
  await page.getByRole('dialog').getByRole('button',{name:'סגירה',exact:true}).click();
  await expect(page).toHaveURL('/account/profile');
});

test('standalone tank settings fit with padding at 320 and 390 px in dark mode', async ({page}) => {
  await page.emulateMedia({reducedMotion:'reduce'});
  const { homeFixture, homeAppearance } = await import('./helpers/design-v2-home');
  const scope=await homeFixture(page);
  await seedVehicle(scope.uid,'second',{make:'רכב',model:'נוסף'});
  await homeAppearance(page,scope.uid,'dark','plate');
  const output=process.env.SETTINGS_EVIDENCE_DIR;
  for(const width of [320,390]) {
    await page.setViewportSize({width,height:844});
    await page.goto('/account/vehicle');
    await page.getByTestId('settings-tank-preferences').click();
    await expect(page).toHaveURL('/vehicle?tab=prefs');
    await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
    await expect(page.getByTestId('tab-bar')).toHaveCount(0);
    await expect(page.getByRole('link',{name:'העדפות האפליקציה',exact:true})).toHaveCount(0);
    await expect(page.getByRole('heading',{name:'מיכל והרגלי תדלוק',exact:true})).toBeVisible();
    await expect(page.getByRole('link',{name:/רכבים וארכיון|ניהול רכבים|הוספת רכב/})).toHaveCount(0);
    await expect(page.getByRole('button',{name:/בחירה|רכב נוסף/})).toHaveCount(0);
    const block=page.getByTestId('vehicle-tank-preferences');
    await expect(block.getByTestId('tank-open-habit')).toBeVisible();
    const insets=await block.locator(':scope > .tm-group-row, :scope > fieldset').evaluateAll(rows=>rows.map(row=>({
      padding:parseFloat(getComputedStyle(row).paddingInlineStart),
      height:row.getBoundingClientRect().height,
      fits:row.scrollWidth<=row.clientWidth,
    })));
    expect(insets).toHaveLength(4);
    for(const item of insets) {expect(item.padding).toBeGreaterThanOrEqual(12);expect(item.height).toBeGreaterThanOrEqual(64);expect(item.fits).toBe(true);}
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
    const reset=block.getByTestId('tank-open-habit-reset');
    const subordinate=reset.locator('.tm-group-row-subtitle');
    await expect(subordinate).toHaveText('רשומות התדלוק נשמרות');
    expect(await subordinate.evaluate(node=>node.clientHeight / parseFloat(getComputedStyle(node).lineHeight))).toBeLessThan(1.5);
    if(output) await page.screenshot({path:`${output}/tank-vehicle-preferences-dark-${width}.png`,animations:'disabled'});
    await reset.click();
    const dialog=page.getByRole('alertdialog',{name:'לאפס את פרופיל ההרגלים?'});
    await expect(dialog).toContainText('התדלוקים, ההוצאות והצריכה נשארים כפי שהם');
    await dialog.getByRole('button',{name:'ביטול',exact:true}).click();
    await expect(reset).toBeFocused();
  }
  await page.goBack();
  await page.getByTestId("settings-vehicles").click();
  await expect(page).toHaveURL("/settings/vehicles");
  await expect(page.getByRole("link",{name:"הוספת רכב",exact:true})).toBeVisible();
  await expect(page.getByRole("button",{name:"בחירה ברכב רכב נוסף",exact:true})).toBeVisible();
});

import { expect, test, type Page } from '@playwright/test';
import { signedInWithData } from './helpers/app';
import { getDocument, seedVehicle, setDocument } from './helpers/emulator';

async function solid(page:Page, width:number) {
  const root=page.locator('.app-shell');
  const atmosphere=page.getByTestId('app-atmosphere');
  await expect(atmosphere).toHaveAttribute('data-variant','none');
  await expect(atmosphere).toBeHidden();
  await expect(root).toHaveAttribute('data-solid-settings','true');
  expect(await root.evaluate(e=>getComputedStyle(e).backgroundColor)).toMatch(/^rgb\(/);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
}

test('vehicles list gets opaque cards while nearby settings screens stay flat in both themes', async ({page}) => {
  test.setTimeout(80_000);
  await page.setViewportSize({width:320,height:844});
  await page.emulateMedia({reducedMotion:'reduce'});
  const {uid,vehicleId}=await signedInWithData(page,{vehicle:{make:'מאזדה',model:'3',tankLiters:50,tankLitersSource:'user'}});
  const account=`users/${uid}`;
  await seedVehicle(uid,'second',{make:'רכב בדיקה',model:'שני'});
  await seedVehicle(uid,'old',{make:'סקודה',model:'OCTAVIA AMBITION 2023'});
  await setDocument(`${account}/vehicles/old`,{...await getDocument(`${account}/vehicles/old`),archived:true});
  for(const [theme,width] of [['light',320],['dark',390]] as const) {
    const profile=await getDocument(account);
    await setDocument(account,{...profile,settings:{...profile?.settings as object,theme}});
    await page.setViewportSize({width,height:844});
    await page.goto('/account/vehicle');
    await page.getByTestId('settings-vehicles').click();
    await expect(page.getByRole('heading',{name:'הרכבים שלי',exact:true})).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
    await solid(page,width);
    const cards=page.locator('[data-managed-vehicle]');
    await expect(cards).toHaveCount(3);
    const groups=await cards.evaluateAll(rows=>rows.map(e=>({
      card:getComputedStyle(e).backgroundColor,
      group:getComputedStyle(e.parentElement!).backgroundColor,
      fits:e.scrollWidth<=e.clientWidth,
    })));
    for(const group of groups) { expect(group.card).toMatch(/^rgb\(/);expect(group.group).toBe(group.card);expect(group.fits).toBe(true); }
    await expect(page.getByRole('button',{name:/החזרת .* מהארכיון/})).toBeVisible();
    if(process.env.SETTINGS_EVIDENCE_DIR) await page.screenshot({path:`${process.env.SETTINGS_EVIDENCE_DIR}/tank-vehicle-manager-${theme}-${width}.png`,animations:'disabled'});
    await page.getByRole('link',{name:'הוספת רכב',exact:true}).click();
    await expect(page.getByTestId('vehicle-wizard')).toBeVisible();
    await solid(page,width);
    await page.goBack();
    await solid(page,width);
    await page.locator(`[data-managed-vehicle="${vehicleId}"]`).getByRole('link').click();
    await expect(page).toHaveURL(`/vehicle/edit/${vehicleId}`);
    await solid(page,width);
    for(const route of ['/account','/vehicle?tab=prefs','/settings/import','/settings/unsynced','/feedback','/legal/terms','/legal/privacy']){
      await page.goto(route);
      await expect(page.getByRole('heading',{level:1})).toBeVisible();
      await solid(page,width);
    }
    await page.goto('/account/notifications');
    await page.getByTestId('account-all-notifications').click();
    await expect(page).toHaveURL('/notifications');
    await solid(page,width);
    await page.goto('/');
    await expect(page.getByTestId('app-atmosphere')).toHaveAttribute('data-variant','home');
    await expect(page.locator('.app-shell')).not.toHaveAttribute('data-solid-settings','true');
    await page.goto('/vehicle');
    await expect(page.getByTestId('app-atmosphere')).toHaveAttribute('data-variant','vehicle');
  }
});

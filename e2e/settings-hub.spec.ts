import { expect, test } from '@playwright/test';
import { ALICE, signIn, signedInWithData } from './helpers/app';
import { getDocument, setDocument, installRules, restoreRules } from './helpers/emulator';
import { addCivilDays } from '../src/lib/vehicle/snooze';
import { outboxCount } from './helpers/pwa';

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());
const profileSettings = async (uid: string) => (await getDocument(`users/${uid}`))?.settings;

test('settings hub routes, reverses RTL motion, restores focus, and stays within a narrow viewport', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await signedInWithData(page);
  await page.getByTestId('open-account').click();
  await expect(page).toHaveURL(/\/account$/);
  const hub = page.getByTestId('settings-hub');
  await expect(hub.locator('a')).toHaveCount(7); // Native-only menu is not a dead link on the web.
  await expect(hub.locator('a').last()).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await expect(page.getByTestId('tab-bar')).toHaveCount(0);
  await expect(page.getByTestId('settings-category-android-auto')).toHaveCount(0);
  const display = page.getByTestId('settings-category-display');
  await page.evaluate(() => {
    const events: string[] = [];
    document.addEventListener('animationstart', event => events.push(event.animationName));
    Object.defineProperty(window, '__settingsMotion', {value: events, configurable:true});
  });
  await display.click();
  await expect(page).toHaveURL(/\/account\/display$/);
  await expect(page.getByRole('heading', {name:'תצוגה',exact:true})).toBeVisible();
  await expect.poll(() => page.evaluate(() => Reflect.get(window,'__settingsMotion'))).toContain('settings-in');
  await page.getByRole('button',{name:'חזרה להגדרות'}).click();
  await expect(page).toHaveURL(/\/account$/);
  await expect.poll(() => page.evaluate(() => Reflect.get(window,'__settingsMotion'))).toContain('settings-out');
  await expect(display).toBeFocused();
  await page.emulateMedia({reducedMotion:'reduce'});
  await display.click();
  await expect(page).toHaveURL(/\/account\/display$/);
  await expect(page.locator('.settings-motion-layer')).toBeEmpty();
  await expect(page.getByTestId('settings-scene')).not.toHaveClass(/settings-entering/);
});

test('two stale browser contexts save different preference fields without overwriting either or unknown fields', async ({ page, browser }) => {
  const { uid } = await signedInWithData(page);
  const path = `users/${uid}`, initial = await getDocument(path);
  await setDocument(path, {...initial,settings:{...initial?.settings as Record<string,unknown>, preservedFutureField:{label:'retain exactly',revision:4}}});
  await page.goto('/account/display');
  await expect(page.getByRole('radio',{name:'לפי המכשיר',exact:true})).toBeChecked();
  const baseURL = new URL(page.url()).origin;
  const context = await browser.newContext({baseURL});
  try {
    const other = await context.newPage();
    await signIn(other,ALICE); await other.goto('/account/notifications');
    const price = other.getByRole('switch',{name:'שינויים במחיר הדלק',exact:true});
    await expect(price).toBeChecked();
    // Hold this tab's listener only. It writes while its view of the unrelated theme is stale.
    await other.route(url=>url.hostname==='127.0.0.1' && url.port===(process.env.CARE_FIRESTORE_PORT??'8087') && url.pathname.includes('/Listen/channel'),route=>route.abort());
    await page.getByRole('radio',{name:'כהה',exact:true}).click();
    await expect.poll(()=>profileSettings(uid)).toMatchObject({theme:'dark'});
    await price.click();
    await expect.poll(()=>profileSettings(uid)).toMatchObject({theme:'dark',priceNotifications:false,preservedFutureField:{label:'retain exactly',revision:4}});
    await other.unrouteAll();
    await expect.poll(()=>outboxCount(page,uid)).toBe(0);
    await other.reload(); await expect(price).not.toBeChecked();
    await page.reload(); await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  } finally { await context.close(); }
});

test('notification controls drive real inbox items and mileage thresholds without editing source records', async ({ page }) => {
  const { uid, vehicleId } = await signedInWithData(page,{regulatedPrice:7.55,fillups:[{id:'current',date:new Date(Date.now()-86400000),odometer:50000,liters:30}]});
  const path = `users/${uid}/vehicles/${vehicleId}`;
  const issue = { schemaVersion:1, version:1, day:today(), title:'תקלה לבדיקה', symptoms:'',serviceEventIds:[],history:[], status:'open', importance:'important', notes:'', odometer:null };
  const plan = { schemaVersion:1, version:1, title:'טיפול בעוד 700 ק״מ', job:'oil', dueDay:null, dueOdometer:50700, intervalMonths:null, intervalKm:null, basis:'manual', source:'owner', notes:'', active:true };
  await setDocument(`${path}/vehicleIssues/i`,issue);
  await setDocument(`${path}/maintenancePlans/p`,plan);
  await page.goto('/notifications');
  const heading = (s: string|RegExp) => page.getByRole('heading',{name:s,exact:typeof s==='string'});
  await expect(heading(issue.title)).toBeVisible();
  await expect(heading(plan.title)).toBeVisible();
  await expect(heading(/מחיר בנזין 95/)).toBeVisible();
  await page.getByRole('button',{name:'הגדרת התראות למכשיר'}).click();
  await expect(page).toHaveURL(/\/account\/notifications$/);
  for (const label of ['תקלות חשובות','שינויים במחיר הדלק','שינויים שלא הסתנכרנו']) {
    const toggle = page.getByRole('switch',{name:label,exact:true}); await expect(toggle).toBeChecked();await toggle.click();await expect(toggle).not.toBeChecked();
  }
  const defaultKm=page.getByRole('button',{name:'1,000 ק״מ',exact:true});
  await expect(defaultKm).toHaveAttribute('aria-disabled','true');
  await page.getByRole('button',{name:'500 ק״מ',exact:true}).click();
  await defaultKm.click();
  await expect(defaultKm).toHaveAttribute('aria-pressed','false');
  await expect.poll(()=>profileSettings(uid)).toMatchObject({issueNotifications:false,priceNotifications:false,syncNotifications:false,reminderAt500Km:true,reminderAt1000Km:false});
  await page.getByTestId('account-all-notifications').click();
  for (const title of [issue.title,plan.title,/מחיר בנזין 95/]) await expect(heading(title)).toHaveCount(0);
  await page.getByRole('button',{name:'הגדרת התראות למכשיר'}).click();
  await page.getByRole('button',{name:'2,000 ק״מ',exact:true}).click();
  await expect.poll(()=>profileSettings(uid)).toMatchObject({reminderAt2000Km:true});
  await page.getByTestId('account-all-notifications').click();
  await expect(heading(plan.title)).toBeVisible();
  expect(await getDocument(`${path}/maintenancePlans/p`)).toEqual(plan);
  expect(await getDocument(`${path}/vehicleIssues/i`)).toEqual(issue);
});

test('maintenance advance time moves the inbox and vehicle badge, but not the maintenance date', async ({ page }) => {
  const { uid, vehicleId } = await signedInWithData(page);
  const day = addCivilDays(today(),10), base=`users/${uid}/vehicles/${vehicleId}`;
  await setDocument(`${base}/maintenancePlans/p`, {schemaVersion:1,version:1,title:'טיפול בעוד עשרה ימים',job:'oil',dueDay:day,dueOdometer:null,intervalMonths:null,intervalKm:null,basis:'manual',source:'owner',notes:'',active:true});
  await page.goto('/notifications');
  await expect(page.getByRole('heading',{name:'טיפול בעוד עשרה ימים'})).toHaveCount(0);
  await page.getByRole('button',{name:'הגדרת התראות למכשיר'}).click();
  await page.getByRole('button',{name:'שבועיים',exact:true}).click();
  await expect.poll(()=>profileSettings(uid)).toMatchObject({reminderAt14Days:true});
  await page.getByTestId('account-all-notifications').click();
  await expect(page.getByRole('heading',{name:'טיפול בעוד עשרה ימים'})).toBeVisible();
  await page.goto('/'); await expect(page.getByTestId('vehicle-alert-count')).toHaveText('1');
  expect((await getDocument(`${base}/maintenancePlans/p`))?.dueDay).toBe(day);
});

test('scope and consent: EV removes fuel-only settings and privacy info never grants sharing', async ({ page }) => {
  await signedInWithData(page,{vehicle:{make:'BYD',model:'Atto 3',fuelType:'other',powertrain:'ev'}});
  await page.goto('/account/vehicle');
  await expect(page.getByTestId('settings-vehicle-details')).toBeVisible();
  for (const id of ['account-quick-scan','account-fuel-price','settings-tank-preferences']) await expect(page.getByTestId(id)).toHaveCount(0);
  await page.goto('/account/privacy');
  const cost = page.getByRole('switch',{name:'שיתוף סיכום עלות הרכב'});
  await expect(cost).not.toBeChecked();
  await cost.click();
  const consent = page.getByTestId('cost-sharing-consent');
  await expect(consent).toBeVisible();
  await consent.getByRole('button',{name:'סגירה',exact:true}).last().click();
  await expect(cost).not.toBeChecked();
  await page.getByRole('button',{name:'מדיניות פרטיות',exact:true}).click();
  await expect(page).toHaveURL(/\/legal\/privacy$/);
});

test('a rejected preference appears in the real sync inbox, can be hidden, and retry preserves a newer sibling value', async ({page}) => {
  const {uid}=await signedInWithData(page);
  const path=`users/${uid}`;
  await page.goto('/account/display');
  await expect(page.getByRole('radio',{name:'לפי המכשיר',exact:true})).toBeChecked();
  await installRules(`rules_version = '2'; service cloud.firestore { match /databases/{database}/documents {
    match /{document=**} { allow read: if true; }
    match /users/{owner} { allow update: if request.auth.uid == owner &&
      request.resource.data.settings.get('theme','system') != 'dark'; }
  } }`);
  try {
    await page.getByRole('radio',{name:'כהה',exact:true}).click();
    // A full document reload before the click's async journal write is stored can cancel the attempt.
    // Verify actual rejection is durable first; then prove the real inbox survives a reload.
    await expect.poll(() => outboxCount(page, uid, 'failed')).toBe(1);
    await page.goto('/notifications');
    const sync = page.getByRole('heading',{name:'פעולה דורשת בדיקה',exact:true});
    await expect(sync).toBeVisible();
    await page.getByRole('button',{name:'הגדרת התראות למכשיר'}).click();
    await page.getByRole('switch',{name:'שינויים שלא הסתנכרנו'}).click();
    await expect.poll(()=>profileSettings(uid)).toMatchObject({syncNotifications:false});
    await page.getByTestId('account-all-notifications').click();
    await expect(sync).toHaveCount(0);
    expect(await outboxCount(page,uid)).toBe(1);
    expect((await getDocument(path))?.settings).not.toMatchObject({theme:'dark'});
  } finally { await restoreRules(); }
  await page.goto('/account/data');
  await expect(page.getByTestId('account-unsynced-count')).toHaveText('1');
  await page.getByTestId('account-unsynced').click();
  await expect(page.locator('[data-outbox-status="failed"]')).toHaveCount(1);
  await page.getByRole('button',{name:'ניסיון חוזר',exact:true}).click();
  await expect.poll(()=>profileSettings(uid)).toMatchObject({theme:'dark',syncNotifications:false});
  await expect.poll(()=>outboxCount(page,uid)).toBe(0);
});

test('advance reminders are independently toggleable and create separate in-app occurrences', async ({page}) => {
  const {uid,vehicleId}=await signedInWithData(page,{fillups:[{id:'base',date:new Date(Date.now()-5*86400000),odometer:100000,liters:15}]});
  const root=`users/${uid}/vehicles/${vehicleId}`;
  const plan={schemaVersion:1,version:1,job:'oil',dueDay:null,dueOdometer:null,intervalMonths:null,intervalKm:null,basis:'manual',source:'owner',notes:'',active:true};
  await setDocument(`${root}/maintenancePlans/date`,{...plan,title:'בדיקה לפי תאריך',dueDay:addCivilDays(today(),7)});
  await setDocument(`${root}/maintenancePlans/km`,{...plan,title:'בדיקה לפי מרחק',dueOdometer:101600});
  await page.goto('/account/notifications');
  const days = page.getByRole('group',{name:'זמן התראה מראש',exact:true});
  const km = page.getByRole('group',{name:'מרחק התראה מראש',exact:true});
  const week = days.getByRole('button',{name:'שבוע',exact:true}), fortnight=days.getByRole('button',{name:'שבועיים',exact:true});
  const medium=km.getByRole('button',{name:'1,000 ק״מ',exact:true}), wide=km.getByRole('button',{name:'2,000 ק״מ',exact:true});
  await expect(week).toHaveAttribute('aria-pressed','true');
  await fortnight.click();
  await week.press('Space');
  await expect(week).toHaveAttribute('aria-pressed','false');
  await expect(fortnight).toHaveAttribute('aria-pressed','true');
  await week.press('Enter');
  await wide.click();
  await expect.poll(()=>profileSettings(uid)).toMatchObject({reminderAt7Days:true,reminderAt14Days:true,reminderAt2000Km:true});
  await page.reload();
  for(const item of [week,fortnight,medium,wide]) await expect(item).toHaveAttribute('aria-pressed','true');
  const proof=process.env.SETTINGS_EVIDENCE_DIR;
  if(proof){
    await page.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'});
    await page.setViewportSize({width:390,height:844});
    await page.screenshot({path:`${proof}/tank-reminder-thresholds-dark-390.png`,fullPage:true,animations:'disabled'});
  }
  await page.getByTestId('account-all-notifications').click();
  const threshold=(suffix:string)=>page.locator(`article[data-occurrence$=":${suffix}"]`);
  await expect(threshold('lead-days-7')).toContainText('שבוע מראש');
  await expect(threshold('lead-days-14')).toContainText('שבועיים מראש');
  await expect(threshold('lead-km-2000')).toBeVisible();
  await expect(threshold('lead-km-1000')).toHaveCount(0);
  await setDocument(`${root}/odometerReadings/latest`,{schemaVersion:1,version:1,day:today(),odometer:100600,notes:''});
  await expect(threshold('lead-km-1000')).toBeVisible();
  const first = threshold('lead-days-14');
  await first.getByRole('button',{name:/^העברה לארכיון/}).click();
  await expect(page.getByRole('region',{name:'בארכיון',exact:true}).locator('article[data-occurrence$=":lead-days-14"]')).toBeVisible();
  await expect(page.getByRole('region',{name:'חדש',exact:true}).locator('article[data-occurrence$=":lead-days-7"]')).toBeVisible();
  await threshold('lead-days-7').getByRole('button',{name:'רישום טיפול',exact:true}).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'הגדרת התראות למכשיר'}).click();
  await days.getByRole('button',{name:'יום',exact:true}).click();
  await week.click();await fortnight.click();
  await expect(week).toHaveAttribute('aria-pressed','false');
  await expect(fortnight).toHaveAttribute('aria-pressed','false');
  await expect.poll(()=>profileSettings(uid)).toMatchObject({reminderAt7Days:false,reminderAt14Days:false});
  await page.getByTestId('account-all-notifications').click();
  await expect(threshold('lead-days-7').or(threshold('lead-days-14'))).toHaveCount(0);
  await expect(threshold('lead-km-1000')).toBeVisible();
});

test('About shows running build once with current, newer and failed update checks', async ({page}) => {
  await signedInWithData(page);
  await page.setViewportSize({width:320,height:844});
  await page.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'});
  await page.goto('/account/about');
  const identity=await page.evaluate(async()=>{
    const path='/src/lib/version.ts';
    const {APP_VERSION,BUILD_COMMIT,BUILD_DIRTY}=await import(path);
    return {version:APP_VERSION,commit:BUILD_COMMIT,dirty:BUILD_DIRTY};
  });
  let mode:'current'|'error'|'new'='current';
  await page.route('**/build-info.json',route=> mode==='error' ? route.fulfill({status:503,body:'unavailable'})
    : route.fulfill({json:mode==='current'?identity:{...identity,commit:'f'.repeat(40)}}));
  const version=page.getByTestId('account-version');
  const check=version.getByRole('button',{name:'בדיקת עדכון',exact:true});
  await expect(version).toContainText(identity.version);
  await check.click();
  await expect(version.getByRole('status')).toHaveText('לא נמצא עדכון חדש.');
  await expect(page.getByText(/בשרת: גרסה/)).toHaveCount(0);
  expect((await version.textContent())?.split(identity.commit.slice(0,10))).toHaveLength(2);
  const proof=process.env.SETTINGS_EVIDENCE_DIR;
  if(proof) await page.screenshot({path:`${proof}/tank-update-status-dark-320.png`,animations:'disabled'});
  mode='error';await check.click();
  await expect(version.getByRole('status')).toHaveText('לא ניתן לבדוק עדכון כרגע. אפשר לנסות שוב.');
  mode='new';await check.click();
  await expect(version.getByRole('status')).toContainText('גרסה חדשה זמינה');
  await expect(page.getByRole('button',{name:'רענון',exact:true})).toBeVisible();
  await expect(version).not.toContainText('ffffffffff');
});

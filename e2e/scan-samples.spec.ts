import { expect, test, type Locator } from '@playwright/test';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { ALICE, signIn, signOut, signedInWithData } from './helpers/app';
import { PROJECT_ID, listDocuments } from './helpers/emulator';
import { ENGINE_VERSION } from '../src/lib/scan/engine/version';

/**
 * Scan attempts are recorded (scanning always shares; the explanation is behind the info icon) with the rows the engine cut out; saving attaches
 * the saved numbers; the Admin "סריקה" tab reconciles delivery and recorded form values from those records.
 */
const sharingInfo = (dialog: Locator) => dialog.getByRole('button', { name: 'על שיתוף דוגמאות לשיפור הזיהוי' });

test('scan attempts are recorded, labelled by the saved fill-up, and measured in Admin', async ({ page }) => {
  const sharp = (await import('sharp')).default, { demoPhoto } = await import('../src/lib/scan/fixtures');
  const png = async (kind: 'pump' | 'odometer') => { const raw = demoPhoto(kind); return sharp(Buffer.from(raw.data), { raw: { width: raw.width, height: raw.height, channels: 4 } }).png().toBuffer(); };
  const blank = await sharp({ create: { width: 640, height: 480, channels: 3, background: '#777' } }).png().toBuffer();
  const scope = await signedInWithData(page, { fillups: [] });
  await page.goto('/fillup/new'); await page.getByTestId('fillup-camera').click();
  const dialog = page.getByRole('dialog', { name: 'תדלוק בשני צילומים', exact: true });
  // Scanning always shares samples: the explanation is behind a small icon and there is no switch.
  await sharingInfo(dialog).click();
  await expect(dialog.getByText('נשלחים ל־Firebase של Google', { exact: false })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'לא לשתף', exact: true })).toHaveCount(0);

  // First try: nothing readable. Second try: the pump. Then the odometer.
  await dialog.locator('input[aria-label="תמונת משאבה"]').setInputFiles({ name: 'blank.png', mimeType: 'image/png', buffer: blank });
  await expect(dialog.getByText('הספרות עדיין לא ברורות מספיק', { exact: false })).toBeVisible();
  await dialog.locator('input[aria-label="תמונת משאבה"]').setInputFiles({ name: 'pump.png', mimeType: 'image/png', buffer: await png('pump') });
  await expect(dialog.getByText('המשאבה נקראה', { exact: true })).toBeVisible();
  await dialog.locator('input[aria-label="תמונת קילומטראז׳"]').setInputFiles({ name: 'odometer.png', mimeType: 'image/png', buffer: await png('odometer') });
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByTestId('fillup-total')).toHaveValue('287.60');
  await expect(page.getByTestId('fillup-odometer')).toHaveValue('128450');

  const mine = async (name: string) => (await listDocuments(name)).filter(d => d.data.uid === scope.uid);
  await expect(async () => expect(await mine('scanSamples')).toHaveLength(3)).toPass();
  let samples = (await mine('scanSamples')).map(d => d.data);
  const pick = (kind: string, attempt: number) => samples.find(s => s.kind === kind && s.attempt === attempt)!;
  expect(pick('pump', 1)).toMatchObject({ outcome: 'unreadable', source: 'file', final: null, result: null, journal: false, engine: ENGINE_VERSION });
  expect(pick('pump', 2)).toMatchObject({ outcome: 'read', guess: '287.60|40.000', final: null });
  expect(pick('odometer', 1)).toMatchObject({ outcome: 'read', guess: '128450', final: null });
  expect(new Set(samples.map(s => s.session)).size).toBe(1);
  await expect.poll(async()=> (await mine('scanImages')).length).toBe(3);
  const images = await mine('scanImages');
  // The unreadable grey picture has no rows, only a thumbnail; the read ones carry their rows and no thumbnail.
  expect(images.filter(d => (d.data.strips as unknown[]).length > 0 && d.data.thumb === null)).toHaveLength(2);
  expect(images.filter(d => (d.data.strips as unknown[]).length === 0 && d.data.thumb !== null)).toHaveLength(1);
  for (const d of images) for (const s of d.data.strips as { jpeg: string; h: number }[]) { expect(s.h).toBe(64); expect(s.jpeg.length).toBeGreaterThan(200); }

  // The person corrects the odometer by one and saves: the pump reading was right, the odometer one was corrected.
  await page.getByTestId('fillup-odometer').fill('128451');
  await page.getByRole('button', { name: /שמירת תדלוק/ }).click();
  await page.getByTestId('fillup-saved-done').click();
  await expect(async () => {
    samples = (await mine('scanSamples')).map(d => d.data);
    expect(pick('pump', 1)).toMatchObject({ final: '287.60|40.000', result: 'manual' });
    expect(pick('pump', 2)).toMatchObject({ final: '287.60|40.000', result: 'match',
      provenance:{applied:3,multiple:true,total:'local',liters:'local',price:'derived'} });
    expect(pick('pump', 1)).toMatchObject({provenance:{applied:0,multiple:true}});
    expect(pick('odometer',1)).toMatchObject({provenance:{applied:4,odometer:'manual'}});
    expect(pick('odometer', 1)).toMatchObject({ final: '128451', result: 'corrected' });
  }).toPass();

  // Admin: the same three attempts, measured.
  process.env.FIREBASE_AUTH_EMULATOR_HOST = `127.0.0.1:${process.env.CARE_AUTH_PORT ?? '9099'}`;
  const adminApp = initializeApp({ projectId: PROJECT_ID }, `scan-samples-${Date.now()}`);
  await getAuth(adminApp).setCustomUserClaims(scope.uid, { admin: true }); await deleteApp(adminApp);
  await signOut(page); await signIn(page, ALICE);
  await page.goto('/admin'); await page.getByRole('button', { name: 'סריקה', exact: true }).click();
  // The v2 report separates attempts from sessions/display tasks, without treating
  // saved form agreement as independent OCR accuracy. The retry makes the pump
  // attribution ambiguous, while the single odometer attempt can be compared.
  const summary = page.getByRole('region', { name: 'מבט על סריקות', exact: true });
  const metric = (name: string) => summary.locator('.oc-scan-metrics > div').filter({ has: page.getByText(name, { exact: true }) }).locator('bdi');
  await expect(metric('ניסיונות')).toHaveText('3');
  await expect(metric('מפגשי סריקה')).toHaveText('1');
  await expect(metric('משימות צג')).toHaveText('2');
  await expect(metric('מסירות מקומיות')).toHaveText('2');
  await expect(metric('מסירות מהענן')).toHaveText('0');
  await expect(metric('מסירה אוטומטית בניסיון 1')).toHaveText('1');
  await expect(metric('כיסוי תיעוד v2')).toHaveText('100%');
  await expect(metric('שמירה זהה למסירה שניתן לשייך')).toHaveText('0%');
  await expect(metric('ערך השתנה בשמירה')).toHaveText('1');
  await expect(metric('מסירות שלא ניתן לשייך לשמירה')).toHaveText('1');
  await expect(summary.locator('.oc-scan-count').filter({ hasText: 'מסירה אוטומטית' }).locator('bdi')).toHaveText('2');
  await expect(summary.locator('.oc-scan-count').filter({ hasText: 'ללא זיהוי' }).locator('bdi')).toHaveText('1');
  const tasks = summary.locator('.oc-scan-distribution-row').filter({ has: page.getByText('אוטומטית', { exact: true }) });
  await expect(tasks.locator('bdi')).toHaveText('2 / 2');
  const byKind = page.getByRole('region', { name: 'לפי סוג צג' });
  await expect(byKind.getByRole('row', { name: /^משאבה/ }).locator('td')).toHaveText(['2','1','0','1','0']);
  await expect(byKind.getByRole('row', { name: /^קילומטראז׳/ }).locator('td')).toHaveText(['1','1','0','0','0']);
  const byAttempt = page.getByRole('region', { name: 'לפי מספר הניסיון' });
  await expect(byAttempt.getByRole('row', { name: /^ניסיון 1\b/ }).locator('td')).toHaveText(['2','1','0','1','0']);
  await expect(byAttempt.getByRole('row', { name: /^ניסיון 2\b/ }).locator('td')).toHaveText(['1','1','0','0','0']);
  // Inspect each exception in the same filtered details view, still reading image
  // evidence only when the admin explicitly requests it.
  await summary.getByRole('link', {name:/^ללא זיהוי:/}).click();
  await expect(page.getByLabel('סוג סיום ניסיון', { exact:true })).toHaveValue('failed');
  await expect(page.getByText('ניסיון אחד', { exact:true })).toBeVisible();
  await page.getByRole('button', {name:'פרטים',exact:true}).click();
  await expect(page.getByRole('heading', {name:'פרטי ניסיון · ללא מסירה'})).toBeVisible();
  const unreadable = page.locator('.admin-scan-problem');
  await expect(unreadable).toContainText('287.60|40.000');
  await expect(unreadable.locator('img')).toHaveCount(0);
  await page.getByRole('button', {name:'איפוס מסננים'}).click();
  await expect(page.getByLabel('סוג סיום ניסיון', { exact:true })).toHaveValue('');
  await page.getByLabel('תוצאת הסריקה').selectOption('corrected');
  await expect(page.getByText('ניסיון אחד', { exact:true })).toBeVisible();
  await page.getByRole('button', { name: 'פרטים', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'פרטי ניסיון · שונה בשמירה' })).toBeVisible();
  const corrected = page.locator('.admin-scan-problem');
  await expect(corrected).toContainText('128451'); await expect(corrected).toContainText('128450');
  await expect(corrected.locator('img')).toHaveCount(0);
  await corrected.getByRole('button', { name: 'הצגת מה שהמנוע ראה', exact: true }).click();
  await expect(corrected.locator('img')).toHaveCount(1);
  await expect.poll(() => corrected.locator('img').evaluate((img: HTMLImageElement) => img.complete && img.naturalHeight === 64)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('one fill-up is one scan session; labels survive a reload, skip an undone save and hand-typed amounts', async ({ page }) => {
  const sharp = (await import('sharp')).default, { demoPhoto } = await import('../src/lib/scan/fixtures');
  const png = async (kind: 'pump' | 'odometer') => { const raw = demoPhoto(kind); return sharp(Buffer.from(raw.data), { raw: { width: raw.width, height: raw.height, channels: 4 } }).png().toBuffer(); };
  const blank = await sharp({ create: { width: 640, height: 480, channels: 3, background: '#777' } }).png().toBuffer();
  const scope = await signedInWithData(page, { fillups: [] });
  const mine = async () => (await listDocuments('scanSamples')).filter(d => d.data.uid === scope.uid).map(d => d.data);
  const dialog = page.getByRole('dialog', { name: 'תדלוק בשני צילומים', exact: true });

  // Opened twice for one fill-up: the second opening continues the same session (attempt 2, not 1 again).
  await page.goto('/fillup/new'); await page.getByTestId('fillup-camera').click();
  await dialog.locator('input[aria-label="תמונת משאבה"]').setInputFiles({ name: 'blank.png', mimeType: 'image/png', buffer: blank });
  await expect(dialog.getByText('הספרות עדיין לא ברורות מספיק', { exact: false })).toBeVisible();
  await dialog.getByRole('button', { name: 'סגירה', exact: true }).click();
  await page.getByTestId('fillup-camera').click();
  await dialog.locator('input[aria-label="תמונת משאבה"]').setInputFiles({ name: 'pump.png', mimeType: 'image/png', buffer: await png('pump') });
  await dialog.locator('input[aria-label="תמונת קילומטראז׳"]').setInputFiles({ name: 'odometer.png', mimeType: 'image/png', buffer: await png('odometer') });
  await expect(page.getByTestId('fillup-total')).toHaveValue('287.60');
  await expect(async () => expect(await mine()).toHaveLength(3)).toPass();
  let samples = await mine();
  expect(new Set(samples.map(s => s.session)).size).toBe(1);
  expect(samples.filter(s => s.kind === 'pump').map(s => s.attempt).sort()).toEqual([1, 2]);

  // A reload before saving: the draft brings the attempts back, and saving labels them.
  await page.reload();
  await expect(page.getByTestId('fillup-total')).toHaveValue('287.60');
  await page.getByRole('button', { name: /שמירת תדלוק/ }).click();
  // Reloaded with the summary still open: the labels still arrive.
  await expect(page.getByTestId('fillup-saved-undo')).toBeVisible();
  await page.reload();
  await expect(async () => { samples = await mine(); expect(samples.filter(s => s.final !== null)).toHaveLength(3); }).toPass({ timeout: 20_000 });
  expect(samples.map(s => s.result).sort()).toEqual(['manual', 'match', 'match']);

  // Saved, then deleted from the summary: those attempts are never labelled.
  await page.goto('/fillup/new'); await page.getByTestId('fillup-camera').click();
  await dialog.locator('input[aria-label="תמונת משאבה"]').setInputFiles({ name: 'pump.png', mimeType: 'image/png', buffer: await png('pump') });
  await dialog.locator('input[aria-label="תמונת קילומטראז׳"]').setInputFiles({ name: 'odometer.png', mimeType: 'image/png', buffer: await png('odometer') });
  await expect(page.getByTestId('fillup-odometer')).toHaveValue('128450');
  await page.getByTestId('fillup-odometer').fill('128460');
  await page.getByRole('button', { name: /שמירת תדלוק/ }).click();
  await page.getByTestId('fillup-saved-undo').click();
  await page.getByTestId('fillup-confirm-delete').click();
  await expect(async () => expect(await mine()).toHaveLength(5)).toPass();
  await page.waitForTimeout(7_000);
  samples = await mine();
  expect(samples.filter(s => s.final === null)).toHaveLength(2);

  // The amount was typed before scanning: the pump reading is not applied, so it is not labelled.
  await page.goto('/fillup/new');
  await page.getByTestId('fillup-total').fill('285');
  await page.getByTestId('fillup-camera').click();
  await dialog.locator('input[aria-label="תמונת משאבה"]').setInputFiles({ name: 'pump.png', mimeType: 'image/png', buffer: await png('pump') });
  await dialog.locator('input[aria-label="תמונת קילומטראז׳"]').setInputFiles({ name: 'odometer.png', mimeType: 'image/png', buffer: await png('odometer') });
  await expect(page.getByTestId('fillup-total')).toHaveValue('285');
  await expect(async () => expect(await mine()).toHaveLength(7)).toPass();
  await page.getByRole('button', { name: /שמירת תדלוק/ }).click();
  await page.getByTestId('fillup-saved-done').click();
  await expect(async () => { samples = await mine(); expect(samples.filter(s => s.final !== null)).toHaveLength(4); }).toPass({ timeout: 15_000 });
  const latestSession = samples.find(s => s.kind === 'pump' && s.final === null && s.attempt === 1 && samples.filter(o => o.session === s.session).length === 2 && samples.some(o => o.session === s.session && o.kind === 'odometer' && o.final !== null));
  expect(latestSession).toMatchObject({final:null,evidence:{protected:1},provenance:{applied:2,total:'manual',liters:'local'}});
});

test('one automatic fallback per unreadable photo, followed by review in the form', async ({ page }) => {
  const sharp = (await import('sharp')).default;
  const { demoPhoto } = await import('../src/lib/scan/fixtures');
  // Emulate the provider at the module boundary. The real worker must reject these
  // two printed rows without a price and extract a crop before the fallback can see them.
  await page.route('**/src/lib/scan/cloudPilot.ts*', route => route.fulfill({
    contentType: 'application/javascript', body: 'export const cloudPilot = true, ownerCloudBuild = false, webAttestationKey = "";',
  }));
  await page.route('**/src/lib/scan/cloudScan.ts*', route => route.fulfill({
    contentType: 'application/javascript',
    body: `export async function cloudScan(kind,crop,context,signal,onGenerate) {
      if (crop.width * crop.height >= 640 * 400) throw Error('Expected a crop');
      onGenerate();
      window.probeRequests = (window.probeRequests || 0) + 1;
      return { total:'287.60', liters:'40.000' };
    }`,
  }));
  const scope = await signedInWithData(page, { fillups: [] });
  await page.goto('/fillup/new');
  await page.getByTestId('fillup-camera').click();
  const image = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400"><rect width="640" height="400" fill="white"/><g font-family="Arial" font-size="58"><text x="135" y="140">287.60</text><text x="130" y="220">40.000</text></g></svg>');
  await page.getByLabel('תמונת משאבה').setInputFiles({ name:'pump.png', mimeType:'image/png', buffer:await sharp(image).png().toBuffer() });
  await expect(page.getByText('המשאבה נקראה', { exact:true })).toBeVisible();
  const odo = demoPhoto('odometer');
  await page.getByLabel('תמונת קילומטראז׳').setInputFiles({ name:'odometer.png', mimeType:'image/png',
    buffer:await sharp(Buffer.from(odo.data), {raw:{width:odo.width,height:odo.height,channels:4}}).png().toBuffer() });
  await expect(page.getByTestId('fillup-total')).toHaveValue('287.60');
  await expect(page.getByTestId('fillup-odometer')).toHaveValue('128450');
  expect(await page.evaluate(() => (window as Window & {probeRequests?:number}).probeRequests)).toBe(1);
  await expect.poll(async () => (await listDocuments('scanSamples')).filter(row => row.data.uid === scope.uid && row.data.fallback === 'read').length).toBe(1);
});

test('scan attempts survive an offline SDK mutation, account-local flush and reload',async({page})=>{
  const {uid}=await signedInWithData(page,{fillups:[]});
  await page.goto('/fillup/new');
  await expect(page.getByTestId('fillup-camera')).toBeVisible();
  const result=await page.evaluate(async uid=>{
    const modulePath='/src/lib/firebase.ts',samplesPath='/src/lib/scan/samples.ts';
    const source=await (await fetch(modulePath)).text();
    const sdkPath=source.match(/from\s*["']([^"']*firebase_firestore[^"']*)["']/)?.[1];
    if(!sdkPath)throw Error('Missing emulator SDK');
    const [{db},sdk,samples]=await Promise.all([import(modulePath),import(sdkPath),import(samplesPath)]);
    await sdk.disableNetwork(db);
    const entry=samples.recordScanSample({uid,session:'offline',attempt:1},{
      source:'file',frames:1,seconds:1,kind:'odometer',journal:true,
      result:{status:'read',values:{odometer:'174200'},confidence:.9},
      trace:{threshold:.45,capture:'gallery',decision:'single',response:'auto'}});
    samples.scheduleScanLabels(uid,[entry],{odometer:'174201'},0);
    samples.flushScanLabels(uid);
    const local=await sdk.getDocFromCache(sdk.doc(db,'scanSamples',entry.id));
    return {pending:local.metadata.hasPendingWrites,queued:!!localStorage.getItem('tm.scan-labels.v1')};
  },uid);
  expect(result).toEqual({pending:true,queued:true});
  const mine=async()=> (await listDocuments('scanSamples')).filter(d=>d.data.uid===uid);
  expect(await mine()).toHaveLength(0);
  await page.reload();
  await expect.poll(async()=> (await mine()).map(d=>d.data.final)).toEqual(['174201']);
  await expect.poll(()=>page.evaluate(()=>localStorage.getItem('tm.scan-labels.v1'))).toBeNull();
});

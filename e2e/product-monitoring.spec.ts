import { expect, test, type Page } from '@playwright/test';
import { fillupFixture, typeFillup } from './helpers/design-v2-fillup';

import { ALICE, completeGooglePopup, signOut, uidOf } from './helpers/app';
import { listDocuments, resetEmulators } from './helpers/emulator';

async function isolateCollectors(page: Page) {
  // Exercise the production opt-in UI, with both Google collectors isolated.
  await page.route('https://www.googletagmanager.com/**', r => r.fulfill({ contentType: 'text/javascript', body: '' }));
  await page.route('https://*.google-analytics.com/**', r => r.abort());
  await page.route('**/src/lib/monitoring/usage.ts*', async route => {
    const source = await route.fetch();
    const body = (await source.text()).replace(/export const measurementAvailable = [^;]+;/, 'export const measurementAvailable = true;');
    await route.fulfill({ response: source, body });
  });
  await page.route('**/firebase_performance.js*', r => r.fulfill({ contentType: 'text/javascript',
    body: 'export const initializePerformance = () => ({}); export const trace = () => ({record(){}});' }));
}

const events = (page: Page): Promise<string[]> => page.frameLocator('iframe[src="/usage-metrics.html"]').locator('body').evaluate(() => {
  const layer = (window as Window & { dataLayer?: ArrayLike<string>[] }).dataLayer ?? [];
  return layer.filter(args => args[0] === 'event').map(args => args[1]);
});

test('the optional usage report follows one new fill-up from opening to local handoff', async ({ page }) => {
  await isolateCollectors(page);
  await fillupFixture(page, { history: 'none' });
  await page.goto('/account/privacy');
  const toggle = page.getByRole('switch', { name: 'שיתוף נתוני שימוש מהמכשיר הזה' });
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await page.goto('/');
  await page.getByTestId('refuel-fab').click();
  await typeFillup(page, { odometer: 100000, liters: 20, price: 7, end: 'full' });
  await page.getByTestId('fillup-save').click();
  await expect(page.getByTestId('fillup-saved')).toBeVisible();
  await expect.poll(() => events(page)).toContain('write_synced');
  expect(await events(page)).toEqual(expect.arrayContaining(['usage_open', 'fillup_started', 'fillup_submitted', 'write_local', 'fillup_queued']));
  await page.goto('/account/privacy');
  await toggle.click();
  await expect(page.locator('iframe[src="/usage-metrics.html"]')).toHaveCount(0);
  await page.goto('/legal/terms');
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
});

test('accepting without measurement works immediately and a later sign-in respects the opt-out', async ({ page }) => {
  await resetEmulators();
  await isolateCollectors(page);
  const collectorRequests: string[] = [];
  page.on('request', request => {
    if (/usage-metrics\.html|googletagmanager\.com|google-analytics\.com/.test(request.url())) collectorRequests.push(request.url());
  });
  await page.goto('/');
  await page.getByTestId('onboarding-skip').click();
  await expect(page.getByRole('checkbox')).toHaveCount(1);
  await page.getByRole('button', { name: 'אישור ללא מדידה' }).click();
  await expect(page.getByTestId('signin-consent')).toBeChecked();
  const [popup] = await Promise.all([page.waitForEvent('popup'), page.getByTestId('signin-google').click()]);
  await completeGooglePopup(popup, ALICE);
  await expect(page.getByTestId('vehicle-wizard')).toBeVisible();
  await expect(page.locator('iframe[src="/usage-metrics.html"]')).toHaveCount(0);
  await page.goto('/account/privacy');
  await expect(page.getByRole('switch', { name: 'שיתוף נתוני שימוש מהמכשיר הזה' })).toHaveAttribute('aria-checked', 'false');
  await signOut(page);
  await page.getByTestId('signin-consent').check();
  await expect(page.getByTestId('signin-consent')).not.toHaveAccessibleName(/Google/);
  expect(await page.evaluate(() => localStorage.getItem('tm.measurement.enabled.v1'))).toBe('0');
  expect(collectorRequests).toEqual([]);
});

test('withdrawing the first acceptance also protects an already open sign-in tab', async ({ page, context }) => {
  await isolateCollectors(page);
  await page.goto('/');
  await page.getByTestId('onboarding-skip').click();
  const other = await context.newPage();
  await isolateCollectors(other);
  await other.goto('/');
  const otherConsent = other.getByTestId('signin-consent');
  await expect(otherConsent).toHaveAccessibleName(/שיתוף נתוני שימוש/);
  const consent = page.getByTestId('signin-consent');
  await consent.check();
  await expect.poll(() => events(other)).toContain('signin_viewed');
  await consent.uncheck();
  await expect(otherConsent).not.toHaveAccessibleName(/שיתוף נתוני שימוש/);
  await otherConsent.check();
  await expect(other.locator('iframe[src="/usage-metrics.html"]')).toHaveCount(0);
  expect(await other.evaluate(() => localStorage.getItem('tm.measurement.enabled.v1'))).toBe('0');
});

test('the first terms checkbox enables measurement through sign-in and the first offline action', async ({ page, context }) => {
  await resetEmulators();
  await isolateCollectors(page);
  await page.goto('/');
  await page.getByTestId('onboarding-skip').click();
  await expect(page.locator('iframe[src="/usage-metrics.html"]')).toHaveCount(0);
  await page.getByRole('link', { name: 'לתקנון' }).click();
  const toggle = page.getByRole('switch', { name: 'שיתוף נתוני שימוש מהמכשיר הזה' });
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('iframe[src="/usage-metrics.html"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'סגירה', exact: true }).click();
  await expect(page.getByTestId('signin-consent')).not.toBeChecked();
  await expect(page.getByTestId('signin-consent')).toHaveAccessibleName(/שיתוף נתוני שימוש וביצועים עם Google/);
  await page.getByTestId('signin-consent').check();
  await expect.poll(() => events(page)).toContain('signin_viewed');
  const [popup] = await Promise.all([page.waitForEvent('popup'), page.getByTestId('signin-google').click()]);
  await completeGooglePopup(popup, ALICE);
  await page.getByTestId('wizard-manual').click();
  await page.getByTestId('wizard-make').fill('בדיקה');
  await page.getByTestId('wizard-model').fill('דגם');
  await page.getByTestId('wizard-confirm-next').click();
  await page.getByTestId('wizard-skip').click();
  const uid = await uidOf(ALICE);
  await expect.poll(() => events(page)).toContain('write_synced');
  const [vehicle] = await listDocuments('users/' + uid + '/vehicles');
  const stages = ['signin_viewed', 'signin_started', 'signin_completed', 'vehicle_wizard_open', 'vehicle_created'];
  expect((await events(page)).filter(name => stages.includes(name))).toEqual(stages);
  await page.getByTestId('refuel-fab').click();
  await typeFillup(page, { odometer: 3000, liters: 20, price: 7, end: 'full' });
  await context.setOffline(true);
  await page.getByTestId('fillup-save').click();
  await expect(page.getByTestId('fillup-saved')).toBeVisible();
  expect(await listDocuments('users/' + uid + '/vehicles/' + vehicle.id + '/fillups')).toHaveLength(0);
  await expect.poll(() => page.evaluate(() => Object.entries(localStorage)
    .filter(([key]) => key.startsWith('tm.measurement.offline.')).map(([, value]) => value))).toContain('first_action_saved');
  await context.setOffline(false);
  await expect.poll(() => events(page)).toContain('first_action_saved');
  await expect.poll(async () => (await events(page)).filter(name => name === 'write_synced').length).toBe(2);
  expect((await events(page)).filter(name => name === 'write_local')).toHaveLength(2);
  expect(await listDocuments('users/' + uid + '/vehicles/' + vehicle.id + '/fillups')).toHaveLength(1);
});

test('a blocked device storage write does not report that usage measurement changed', async ({page}) => {
  await isolateCollectors(page);
  await fillupFixture(page,{history:'none'});
  await page.goto('/account/privacy');
  const toggle=page.getByRole('switch',{name:'שיתוף נתוני שימוש מהמכשיר הזה'});
  await expect(toggle).toBeChecked();
  await page.evaluate(()=>{
    const original=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){
      if(key==='tm.measurement.enabled.v1') throw new DOMException('blocked by test','QuotaExceededError');
      original.call(this,key,value);
    };
  });
  await toggle.click();
  await expect(page.getByText('העדפת המדידה לא נשמרה במכשיר')).toBeVisible();
  await expect(toggle).toBeChecked();
});

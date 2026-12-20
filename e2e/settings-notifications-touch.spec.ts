import { expect, test, type Page } from '@playwright/test';
import { signedInWithData } from './helpers/app';
import { getDocument } from './helpers/emulator';

const android = 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
test.use({ viewport: { width: 393, height: 736 }, isMobile: true, hasTouch: true, userAgent: android, colorScheme: 'dark' });
const threshold = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
async function openNotifications(page: Page) {
  const account = await signedInWithData(page);
  await page.getByTestId('open-account').tap();
  await page.getByTestId('settings-category-notifications').tap();
  await expect(page).toHaveURL(/\/account\/notifications$/);
  await expect(page.locator('.settings-motion-layer')).toBeEmpty();
  return account;
}

test('touch can toggle the same threshold again and leave during an app update notice', async ({ page }) => {
  const { uid } = await openNotifications(page);
  const choice = threshold(page, 'שבועיים');
  await choice.evaluate(el => {
    // Ensure the same real touch point can sit beneath a bottom notice even
    // when short localized copy would otherwise clamp the page scroll.
    document.querySelector('main')?.style.setProperty('padding-bottom', '180px');
    const targetY = window.innerHeight - 135;
    window.scrollTo(0, window.scrollY + el.getBoundingClientRect().top + el.clientHeight / 2 - targetY);
  });
  let x = 0, y = 0;
  await expect.poll(async () => {
    const pos = await choice.boundingBox();
    if (!pos) return null;
    x = pos.x + pos.width / 2; y = pos.y + pos.height / 2;
    return page.evaluate(({ x, y }) => document.elementFromPoint(x,y)?.closest('button')?.getAttribute('aria-label'), { x,y });
  }).toBe('שבועיים');
  await page.touchscreen.tap(x, y);
  await expect(choice).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('tm:app-update-available')));
  await page.touchscreen.tap(x, y);
  await expect(choice).toHaveAttribute('aria-pressed', 'false', { timeout: 2500 });
  const proof = process.env.SETTINGS_EVIDENCE_DIR;
  if (proof) await page.screenshot({ path: `${proof}/tank-notification-repeat-touch-dark-393.png`, animations: 'disabled' });
  await page.getByRole('button', { name: 'חזרה להגדרות' }).tap();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByText('גרסה חדשה זמינה', { exact: true })).toBeVisible();
  await expect.poll(async () => (await getDocument(`users/${uid}`))?.settings).toMatchObject({ reminderAt14Days: false });
});

test('rapid repeat touch for switches and chips does not wait for the local write journal', async ({ page }) => {
  const { uid } = await openNotifications(page);
  await page.evaluate(async uid => {
    type Journal = { enqueueMany: (...args: unknown[]) => Promise<unknown> };
    const testApi = Reflect.get(window, '__tankMalleTest') as { openOutbox: (uid: string) => Promise<Journal> };
    const journal = await testApi.openOutbox(uid);
    const proto = Object.getPrototypeOf(journal) as Journal;
    const enqueue = proto.enqueueMany;
    let release: () => void = () => {};
    const hold = new Promise<void>(done => { release = done; });
    Reflect.set(window, '__releaseThresholdJournal', release);
    proto.enqueueMany = async function (...args) {
      await hold;
      return enqueue.apply(this, args);
    };
  }, uid);
  const twoWeeks = threshold(page, 'שבועיים');
  try {
    const fuel = page.getByRole('switch', { name: 'שינויים במחיר הדלק' });
    await fuel.tap();
    await expect(fuel).toHaveAttribute('aria-checked', 'false', { timeout: 1500 });
    await page.getByText('שינויים במחיר הדלק', { exact: true }).tap();
    await expect(fuel).toHaveAttribute('aria-checked', 'true', { timeout: 1500 });
    const issue = page.getByRole('switch', { name: 'תקלות חשובות' });
    await issue.tap();
    await expect(issue).toHaveAttribute('aria-checked', 'false', { timeout: 1500 });
    await twoWeeks.tap();
    await expect(twoWeeks).toHaveAttribute('aria-pressed', 'true', { timeout: 1500 });
    await twoWeeks.tap();
    await expect(twoWeeks).toHaveAttribute('aria-pressed', 'false', { timeout: 1500 });
    const distance = threshold(page, '500 ק״מ');
    await distance.tap();
    await expect(distance).toHaveAttribute('aria-pressed', 'true', { timeout: 1500 });
    await page.getByRole('button', { name: 'חזרה להגדרות' }).tap();
    await expect(page).toHaveURL(/\/account$/);
    await page.getByTestId('settings-category-notifications').tap();
    await expect(distance).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'חזרה להגדרות' }).tap();
  } finally { await page.evaluate(() => Reflect.get(window, '__releaseThresholdJournal')()); }
  await expect.poll(async () => (await getDocument(`users/${uid}`))?.settings).toMatchObject({ reminderAt14Days: false, reminderAt500Km: true, priceNotifications: true, issueNotifications: false });
  await page.getByTestId('settings-category-notifications').tap();
  await expect(twoWeeks).toHaveAttribute('aria-pressed', 'false');
  await expect(threshold(page, '500 ק״מ')).toHaveAttribute('aria-pressed', 'true');
});


test('the last active reminder in each group stays on and can be replaced within that group', async ({ page }) => {
  const { uid } = await openNotifications(page);
  const week = threshold(page, 'שבוע');
  const km = threshold(page, '1,000 ק״מ');
  const soon = threshold(page, 'יום');
  const shortDistance = threshold(page, '500 ק״מ');
  const touchSelected = async (choice: typeof week) => {
    await expect(choice).toHaveAttribute('aria-disabled', 'true');
    await choice.scrollIntoViewIfNeeded();
    const pos = await choice.boundingBox();
    if (!pos) throw new Error('Last selected button is not visible');
    await page.touchscreen.tap(pos.x + pos.width / 2, pos.y + pos.height / 2);
    await expect(choice).toHaveAttribute('aria-pressed', 'true');
  };
  await touchSelected(week);
  await touchSelected(km);
  await soon.tap();
  await week.tap();
  await expect(week).toHaveAttribute('aria-pressed', 'false');
  await touchSelected(soon);
  await expect(km).toHaveAttribute('aria-disabled', 'true');
  await shortDistance.tap();
  await km.tap();
  await expect(km).toHaveAttribute('aria-pressed', 'false');
  await touchSelected(shortDistance);
  await expect.poll(async () => (await getDocument(`users/${uid}`))?.settings).toMatchObject({ reminderAt7Days: false, reminderAt1Day: true, reminderAt500Km: true, reminderAt1000Km: false });
  const notice = page.getByTestId('reminder-minimum');
  await expect(notice).toHaveText('לפחות אפשרות אחת נשארת פעילה בכל קבוצה.');
  for (const [width, color] of [[393, 'dark'], [320, 'light']] as const) {
    await page.setViewportSize({ width, height: 736 });
    await page.emulateMedia({ colorScheme: color });
    const noteBox = await notice.boundingBox(), exampleBox = await page.locator('.settings-reminder-example').boundingBox();
    if (!noteBox || !exampleBox) throw new Error('Reminder explanation and separate notice must both be visible');
    expect(noteBox.y - exampleBox.y - exampleBox.height).toBeGreaterThanOrEqual(6);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const proof = process.env.SETTINGS_EVIDENCE_DIR;
    if (proof) await page.screenshot({ path: `${proof}/tank-notifications-note-${color}-${width}.png`, fullPage: true, animations: 'disabled' });
  }
});

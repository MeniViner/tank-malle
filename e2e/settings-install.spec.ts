import { expect, test, type Page } from '@playwright/test';
import { signedInWithData } from './helpers/app';

const playUrl = 'https://play.google.com/store/apps/details?id=com.meniviner.tankmalle';
const androidUserAgent = 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

async function offerInstall(page: Page, choice?: 'accepted' | 'dismissed') {
  await page.evaluate(outcome => {
    const event = new Event('beforeinstallprompt', { cancelable: true });
    Object.defineProperties(event, {
      prompt: { value: async () => {
        document.documentElement.dataset.installCalls = String(Number(document.documentElement.dataset.installCalls || 0) + 1);
        if (!outcome) throw new Error('Browser could not show the prompt');
      } },
      userChoice: { value: Promise.resolve({ outcome }) },
    });
    window.dispatchEvent(event);
    if (!event.defaultPrevented) throw new Error('App did not capture the browser offer');
  }, choice);
}

async function openAbout(page: Page) {
  await page.getByTestId('open-account').tap();
  await page.getByTestId('settings-category-about').tap();
  await expect(page).toHaveURL(/\/account\/about$/);
}

const installRow = (page: Page) => page.getByTestId('account-install');
const storeRow = (page: Page) => page.getByRole('link', { name: /התקנה מחנות האפליקציות/ });

test.describe('About separate home-screen and Play Store actions', () => {
  test.use({ userAgent: androidUserAgent, viewport: { width: 320, height: 740 }, isMobile: true, hasTouch: true, colorScheme: 'dark', reducedMotion: 'reduce' });

  test.beforeEach(async ({ page }) => {
    await page.route(playUrl, route => route.fulfill({ status: 200, contentType: 'text/plain', body: 'Google Play handoff target' }));
    await signedInWithData(page);
  });

  test('an offer captured on Home installs the PWA without opening Google Play', async ({ page }) => {
    await offerInstall(page, 'accepted');
    await openAbout(page);
    await expect(installRow(page)).toHaveText('התקנה למסך הבית');
    await installRow(page).tap();
    await expect(page.locator('html')).toHaveAttribute('data-install-calls', '1');
    await expect(installRow(page)).toContainText('מותקנת');
    await expect(page).toHaveURL(/\/account\/about$/);
    await expect(storeRow(page)).toHaveAttribute('href', playUrl);
  });

  test('without a browser prompt the install row explains unavailable; below it the Play link still opens directly', async ({ page }) => {
    await openAbout(page);
    await expect(page.getByText(/בתפריט הדפדפן/)).toHaveCount(0);
    expect(await installRow(page).evaluate(el => el.nextElementSibling?.getAttribute('data-testid'))).toBe('account-play-store');
    await expect(page.getByTestId('account-play-rate')).toHaveAttribute('href', playUrl);
    await expect(page.getByRole('button', { name: 'בדיקת עדכון', exact: true })).toBeVisible();
    await expect(page.getByTestId('account-play-check')).toHaveCount(0);
    const proof = process.env.SETTINGS_EVIDENCE_DIR;
    if (proof) await page.screenshot({ path: `${proof}/tank-about-split-install-dark-320.png`, animations: 'disabled' });
    await installRow(page).tap();
    await expect(page.getByText('התקנה למסך הבית לא זמינה כאן כרגע.')).toBeVisible();
    await expect(page).toHaveURL(/\/account\/about$/);
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('tm:app-update-available')));
    await expect(page.locator('[data-update-prompt=inline]')).toBeVisible();
    await expect(page.locator('[data-update-prompt=floating]')).toHaveCount(0);
    await storeRow(page).tap();
    await expect(page).toHaveURL(playUrl);
  });

  test('dismissed and failed PWA prompts do not send the user to Play or lock navigation', async ({ page }) => {
    await offerInstall(page, 'dismissed');
    await openAbout(page);
    await installRow(page).tap();
    await expect(page.locator('html')).toHaveAttribute('data-install-calls', '1');
    await expect(page).toHaveURL(/\/account\/about$/);
    await offerInstall(page);
    await installRow(page).tap();
    await expect(page.getByText('לא ניתן לפתוח את ההתקנה כרגע. אפשר לנסות שוב.')).toBeVisible();
    await page.getByRole('button', { name: 'חזרה להגדרות' }).tap();
    await expect(page).toHaveURL(/\/account$/);
  });

  test('while already installed, the home-screen row is not a button but Play remains a separate link', async ({ page }) => {
    await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
    await openAbout(page);
    await expect(installRow(page)).toContainText('מותקנת');
    await expect(installRow(page).and(page.getByRole('button'))).toHaveCount(0);
    await expect(storeRow(page)).toHaveAttribute('href', playUrl);
  });
});

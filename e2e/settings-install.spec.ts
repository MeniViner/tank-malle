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
  await page.getByTestId('open-account').click();
  await page.getByTestId('settings-category-about').click();
  await expect(page).toHaveURL(/\/account\/about$/);
}

const installRow = (page: Page) => page.getByTestId('account-install');

test.describe('About install in an Android browser', () => {
  test.use({ userAgent: androidUserAgent, viewport: { width: 320, height: 844 }, colorScheme: 'dark', reducedMotion: 'reduce' });

  test.beforeEach(async ({ page }) => {
    await page.route(playUrl, route => route.fulfill({ status: 200, contentType: 'text/plain', body: 'Google Play handoff target' }));
    await signedInWithData(page);
  });

  test('an install offer captured on Home is used before handoff to the clean Play URL', async ({ page }) => {
    await offerInstall(page, 'accepted');
    await openAbout(page);
    await expect(installRow(page)).not.toContainText(/Google Play|בתפריט הדפדפן/);
    let sawPrompt = false;
    await page.exposeFunction('recordInstallBeforePlay', () => { sawPrompt = true; });
    await page.evaluate(() => {
      const observer = new MutationObserver(() => {
        const record = Reflect.get(window, 'recordInstallBeforePlay');
        if (document.documentElement.dataset.installCalls === '1') void record();
      });
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-install-calls'] });
    });
    await installRow(page).click();
    await expect(page).toHaveURL(playUrl);
    expect(sawPrompt).toBe(true);
  });

  test('without a browser prompt, the row opens Play directly and does not mention any menu', async ({ page }) => {
    await openAbout(page);
    await expect(installRow(page)).toContainText('Google Play');
    await expect(page.getByText(/בתפריט הדפדפן/)).toHaveCount(0);
    const proof = process.env.SETTINGS_EVIDENCE_DIR;
    if (proof) await page.screenshot({ path: `${proof}/tank-about-play-dark-320.png`, animations: 'disabled' });
    await installRow(page).click();
    await expect(page).toHaveURL(playUrl);
  });

  test('dismissing a prompt stays on About; a new failed prompt safely falls back to Play', async ({ page }) => {
    await offerInstall(page, 'dismissed');
    await openAbout(page);
    await installRow(page).click();
    await expect(page.locator('html')).toHaveAttribute('data-install-calls', '1');
    await expect(page).toHaveURL(/\/account\/about$/);
    await expect(installRow(page)).toContainText('Google Play');
    await offerInstall(page);
    await expect(installRow(page)).not.toContainText('Google Play');
    await installRow(page).click();
    await expect(page).toHaveURL(playUrl);
  });

  test('a browser-reported installation does not offer to install again', async ({ page }) => {
    await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
    await openAbout(page);
    await expect(installRow(page)).toHaveText('האפליקציה מותקנת');
    await expect(installRow(page).and(page.getByRole('button'))).toHaveCount(0);
  });
});

test('without an Android device or an install offer About does not show a dead install CTA', async ({ page }) => {
  await signedInWithData(page);
  await openAbout(page);
  await expect(installRow(page)).toHaveCount(0);
});

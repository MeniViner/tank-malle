import { expect, test, type Page } from '@playwright/test';
import { homeFixture } from './helpers/design-v2-home';

async function swipeUp(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const x = 100;
  const y = Math.floor(page.viewportSize()!.height * .7);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= 12; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - (i * 30) }] });
    await page.waitForTimeout(16);
  }
  await page.evaluate(() => {
    document.documentElement.dataset.releaseScrollEnd = 'pending';
    document.addEventListener('scrollend', () => { document.documentElement.dataset.releaseScrollEnd = 'done'; }, { once:true });
  });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(page.locator('html')).toHaveAttribute('data-release-scroll-end','done');
  await cdp.detach();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(90);
}

for (const { width, height, colorScheme } of [
  { width: 320, height: 680, colorScheme: 'light' },
  { width: 393, height: 780, colorScheme: 'dark' },
  { width: 393, height: 780, colorScheme: 'light' },
] as const) {
  test.describe(`${width}px ${colorScheme}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true, colorScheme, reducedMotion:'reduce',
      userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' });
    test('RTL arrow, legal rows, and consent controls behave', async ({ page }, info) => {
      const production = process.env.TANK_TEST_PRODUCTION_BASE_URL;
      test.skip(!production, 'measurement is intentionally unavailable in the emulator build');
      const local = new URL(production!);
      expect(local.hostname).toBe('127.0.0.1');
      await page.context().route('**/*', route => new URL(route.request().url()).origin === local.origin
        ? route.continue() : route.abort());
      await page.goto(local.href);
      await page.getByTestId('onboarding-skip').tap();
      const consent = page.getByTestId('signin-consent');
      const toggle = page.getByTestId('signin-email-toggle');
      const arrow = toggle.locator('span');
      const rotation = () => arrow.evaluate(node => getComputedStyle(node).transform);
      const authAttempts: string[] = [];
      page.on('popup', p => authAttempts.push(p.url()));
      await expect(consent).not.toBeChecked();
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      expect(await rotation()).toMatch(/^matrix\(-1, 0, 0, -1,/);
      await toggle.tap();
      await expect(page.getByRole('textbox', {name:'אימייל'})).toBeVisible();
      await expect(page.locator('input[type=password]')).toBeVisible();
      expect(await rotation()).toMatch(/^matrix\(0, -1, 1, 0,/);
      await toggle.tap();
      expect(await rotation()).toMatch(/^matrix\(-1, 0, 0, -1,/);
      const terms = page.locator('a[href="/legal/terms"]');
      const privacy = page.locator('a[href="/legal/privacy"]');
      const optout = page.getByRole('button', { name: 'אישור ללא מדידה' });
      const optStyle = await optout.evaluate(node => {
        const css = getComputedStyle(node);
        return [css.color, css.textDecorationLine, css.backgroundColor];
      });
      expect(optStyle).toEqual(['rgb(0, 0, 0)', 'underline', 'rgba(0, 0, 0, 0)']);
      const links = await Promise.all([terms.boundingBox(), privacy.boundingBox()]);
      for (const box of links) expect(box!.height).toBeGreaterThanOrEqual(44);
      expect(Math.abs(links[0]!.y - links[1]!.y)).toBeLessThan(2);
      const sharing = await page.locator('.entry-consent-measurement label').boundingBox();
      const action = await optout.boundingBox();
      expect(sharing!.y).toBeGreaterThanOrEqual(links[1]!.y + links[1]!.height - 2);
      expect(action!.y).toBeGreaterThanOrEqual(sharing!.y + sharing!.height - 1);
      await page.screenshot({ path: info.outputPath('signin.png'), fullPage: true });
      await page.getByTestId('signin-google').tap();
      await expect(consent).toBeFocused();
      await expect(consent).not.toBeChecked();
      expect(authAttempts).toHaveLength(0);
      for (const [link, target] of [[terms, '/legal/terms'], [privacy, '/legal/privacy']] as const) {
        await link.tap();
        await expect(page).toHaveURL(new RegExp(`${target}$`));
        await page.goBack();
        await expect(consent).not.toBeChecked();
      }
      await optout.tap();
      await expect(consent).toBeChecked();
      expect(authAttempts).toHaveLength(0);
      await page.reload();
      await expect(consent).not.toBeChecked();
      await expect(optout).toHaveCount(0);
    });

    test('the pinned row remains usable after touch scrolling, independently of the status', async ({page}, info) => {
      await homeFixture(page);
      const row = page.getByTestId('home-header');
      const status = page.getByTestId('home-status');
      const vehicle = page.getByTestId('open-car-switch');
      const notifications = page.getByRole('button', { name: 'התראות', exact: true });
      const avatar = page.getByTestId('open-account');
      await expect(status).toBeInViewport();
      await expect(vehicle.locator('.tm-home-car-name')).toBeVisible();
      await expect(vehicle.locator('.tm-mini-plate')).toBeVisible();
      const oldTop = (await row.boundingBox())!.y;
      await swipeUp(page);
      await expect(status).not.toBeInViewport();
      const pinned = (await row.boundingBox())!;
      expect(Math.abs(pinned.y - oldTop)).toBeLessThanOrEqual(2);
      for (const part of [vehicle.locator('.tm-mini-plate'), vehicle.locator('.tm-home-car-name'), notifications.locator('svg'), avatar]) {
        const box = (await part.boundingBox())!;
        expect(Math.abs((box.y + box.height / 2) - (pinned.y + pinned.height / 2))).toBeLessThanOrEqual(3);
      }
      await page.screenshot({ path: info.outputPath('pinned-home.png'), animations: 'disabled' });
      await vehicle.tap();
      await expect(page.getByTestId('car-switch-sheet')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('car-switch-sheet')).toHaveCount(0);
      await notifications.tap();
      await expect(page).toHaveURL(/\/notifications$/);
      await page.goto('/');
      await expect(status).toBeVisible();
      await swipeUp(page);
      await avatar.tap();
      await expect(page).toHaveURL(/\/account(?:\/.*)?$/);
    });

    test('the slim banner fits, dismisses, and refreshes only when safe', async ({page}, info) => {
      await homeFixture(page);
      await expect(page.getByTestId('home-status')).toBeVisible();
      const popup = page.locator('[data-update-prompt="floating"]');
      const dismiss = popup.getByRole('button', {name: 'סגירה', exact: true});
      const refresh = popup.getByRole('button', {name: 'רענון', exact: true});
      const announce = () => page.evaluate(() => window.dispatchEvent(new CustomEvent('tm:app-update-available',{detail:{reload:true}})));
      await announce();
      await expect(popup.getByText('גרסה חדשה זמינה')).toBeVisible();
      const card = (await popup.locator('.tm-update-card').boundingBox())!;
      const fab = (await page.locator('.tm-refuel-fab').boundingBox())!;
      expect(card.width).toBe(Math.min(348, width - 32));
      expect(card.height).toBe(62);
      expect(card.y + card.height).toBeLessThan(fab.y);
      for (const locator of [dismiss, refresh]) {
        const box = (await locator.boundingBox())!;
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
        await expect(locator).toBeInViewport({ratio:1});
      }
      await page.screenshot({path:info.outputPath('update-strip.png'),animations:'disabled'});
      await page.evaluate(() => { document.body.dataset.beforeReload = 'yes'; });
      await dismiss.tap();
      await expect(popup).toHaveCount(0);
      await expect(page.locator('body')).toHaveAttribute('data-before-reload','yes');
      await announce();
      await page.evaluate(() => window.addEventListener('tm:before-app-update', event=>event.preventDefault(), {once:true}));
      await refresh.tap();
      await expect(popup.getByRole('status')).toHaveText('סיימו את השמירה או שמרו את הטיוטה לפני הרענון.');
      await expect(popup.getByRole('status')).toBeInViewport({ratio:1});
      await expect(page.locator('body')).toHaveAttribute('data-before-reload','yes');
      await Promise.all([page.waitForEvent('domcontentloaded'),refresh.tap()]);
      await expect(page.getByTestId('home-header')).toBeVisible();
      await expect(page.locator('body')).not.toHaveAttribute('data-before-reload','yes');
      await expect(popup).toHaveCount(0);
    });
  });
}

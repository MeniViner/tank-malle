import { expect, test, type Locator } from '@playwright/test';
import { signedInWithData } from './helpers/app';

for (const platform of ['Web', 'Android']) test(platform + ' keeps the four primary header rows visible and actionable at every scroll depth', async ({page}) => {
  await page.setViewportSize({width: 360, height: 480});
  await page.emulateMedia({reducedMotion: 'reduce'});
  const {uid} = await signedInWithData(page, {fillups: Array.from({length: 12}, (_, i) => ({
    id: 'scroll-' + i, date: new Date(Date.now() - (12 - i) * 86400000),
    odometer: 20000 + i * 320, liters: 28, isFullTank: true,
  }))});

  if (platform === 'Android') {
    // Exercise the native shell layout without launching background Android plugins.
    await page.route(url => url.pathname === '/src/lib/native/platform.ts', route =>
      route.fulfill({contentType: 'application/javascript', body: 'export const nativeBuild = true, androidBuild = true; export const pinnedHeaders = true;'}));
    await page.route(url => url.pathname === '/src/components/NativeShell.tsx', route =>
      route.fulfill({contentType: 'application/javascript', body: 'export default function NativeShell() { return null; }'}));
  }
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setSafeAreaInsetsOverride', {insets: {top: 22}});
  await page.reload();
  await expect(page.locator('.app-shell[data-pinned-headers]')).toBeVisible();

  async function pin(header: Locator, control: Locator) {
    await expect(header).toBeVisible();
    await page.evaluate(() => scrollTo(0, 0));
    const original = await header.boundingBox();
    expect(original!.y).toBeGreaterThanOrEqual(22);
    for (const fraction of [0.5, 1, 0.25]) {
      await page.evaluate(ratio => scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * ratio), fraction);
      await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(5);
      await expect(header).toBeInViewport({ratio: 1});
      expect((await header.boundingBox())!.y).toBeCloseTo(original!.y, 0);
      expect(await control.evaluate(node => {
        const {x, y, width, height} = node.getBoundingClientRect();
        return node.contains(document.elementFromPoint(x + width / 2, y + height / 2));
      })).toBe(true);
    }
  }

  const account = page.getByTestId('open-account');
  const tab = (name: string) => page.getByTestId('tab-bar').getByRole('link', {name, exact:true});
  for (const viewport of [{width:360,height:480}, {width:850,height:450}]) {
    await page.setViewportSize(viewport);
    await expect(page.locator('.tablet-shell')).toHaveCount(viewport.width > 721 ? 1 : 0);
    await pin(page.getByTestId('home-header'), account);
    await account.click();
    const home = page.getByRole('button', {name:'חזרה לבית'});
    await pin(page.locator('.settings-nav'), home);
    await expect(page.locator('.settings-brand')).toContainText('טנק מלא');
    await page.getByTestId('settings-category-about').click();
    await page.getByRole('button', {name:'חזרה להגדרות'}).click();
    await expect(home).toBeInViewport({ratio:1});
    await home.click();
    await tab('יומן').click();
    await pin(page.locator('.journal-heading'), page.getByTestId('journal-add'));
    await tab('תובנות').click();
    await pin(page.locator('.insights-heading'), page.locator('.insights-heading .period-trigger'));
    if (viewport.width > 721) await pin(page.locator('.insights-tabs'), page.getByTestId('insights-tab-price'));
    await tab('בית').click();
  }
  await page.setViewportSize({width: 320, height: 480});
  if (platform === 'Android') await page.evaluate(() => {
    const qa = document.createElement('div');
    qa.className = 'native-qa-label pt-safe';
    qa.textContent = 'סביבת בדיקה';
    document.querySelector('.app-shell')!.before(qa);
  });
  await pin(page.getByTestId('home-header'), account);
  await page.evaluate(async owner => {
    const path = '/src/lib/demo/demo.ts';
    (await import(path)).startDemo(owner, 'fuel');
  }, uid);
  await expect(page.getByTestId('demo-banner')).toBeVisible();
  await pin(page.getByTestId('home-header'), account);
});

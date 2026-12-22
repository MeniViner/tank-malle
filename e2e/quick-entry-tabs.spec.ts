import { expect, test } from '@playwright/test';
import { homeFixture } from './helpers/design-v2-home';

test.use({ viewport: { width: 393, height: 780 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });

test('refuel and parking can be switched and opened on every primary web tab', async ({ page }, info) => {
  await homeFixture(page);
  const nav = page.getByTestId('tab-bar');
  const switcher = nav.getByTestId('entry-switcher');
  const swap = switcher.getByTestId('entry-swap');
  const dots = switcher.getByTestId('entry-dots');
  const refuel = switcher.getByTestId('refuel-fab');
  const parking = switcher.getByTestId('parking-fab');

  await expect(refuel).toBeVisible();
  for (const tab of ['history', 'stats', 'vehicle'] as const) {
    await nav.getByTestId(`tab-${tab}`).tap();
    await expect(page).toHaveURL(new RegExp(`/${tab}$`));
    await expect(refuel).toBeVisible();
    await expect(swap).toBeInViewport({ ratio: 1 });
    if (tab === 'history') {
      const box = (await refuel.boundingBox())!;
      const touch = await page.context().newCDPSession(page);
      try {
        const y = box.y + box.height / 2;
        await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + 56, y }] });
        await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: box.x + 16, y }] });
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      } finally {
        await touch.detach();
      }
    } else if (tab === 'stats') {
      await dots.getByRole('button', { name: 'הצגת חניתי' }).tap();
    } else {
      await swap.tap();
    }
    await expect(parking).toBeVisible();
    await expect(dots.getByRole('button', { name: 'הצגת חניתי' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('care-entry')).toHaveCount(0);
    if (tab === 'history') await page.screenshot({ path: info.outputPath('parking-on-history.png') });
    if (tab === 'history') await parking.click(); else await parking.tap();
    await expect(page.getByTestId('care-entry')).toHaveAttribute('data-collection', 'vehicleExpenses');
    await expect(page.getByTestId('parking-city')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('care-entry')).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/${tab}$`));
    await swap.tap();
    await expect(refuel).toBeVisible();
  }
  await refuel.tap();
  await expect(page).toHaveURL(/\/fillup\/new$/);
  await expect(page.getByTestId('fillup-form')).toBeVisible();
  await expect(nav).toHaveCount(0);
});

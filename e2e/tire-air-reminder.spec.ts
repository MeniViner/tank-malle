import { expect, test, type Page } from '@playwright/test';
import { fillupFixture, newServerFillup, typeFillup, type FillupFixture } from './helpers/design-v2-fillup';
import { finishFillupSave } from './helpers/fillup';

test.use({ viewport: { width: 390, height: 844 } });

async function saveFuel(page: Page, scope: FillupFixture, odometer: number) {
  await page.goto('/fillup/new');
  await typeFillup(page, { odometer, liters: 27, price: 7.15, end: 'full' });
  await page.getByTestId('fillup-save').click();
  await expect(page.getByTestId('fillup-saved')).toBeVisible();
  await newServerFillup(scope, odometer);
}

const capture = (page: Page, file: string) => process.env.TIRE_AIR_CAPTURE_DIR
  ? page.screenshot({ path: `${process.env.TIRE_AIR_CAPTURE_DIR}/${file}`, animations: 'disabled' }) : Promise.resolve();

test('custom interval, unchanged price step, repeat snooze, next-refuel deferral and completion', async ({ page }) => {
  test.setTimeout(100_000);
  const scope = await fillupFixture(page, { history: 'closed' });
  const pump = page.getByTestId('fillup-pump-question');
  const reminder = page.getByRole('dialog', { name: 'מילאת אוויר בצמיגים?' });
  const snooze = reminder.getByRole('button', { name: 'להזכיר בעוד 5 דקות' });
  const finish = page.getByTestId('fillup-saved-done');
  await saveFuel(page, scope, 100600);
  await expect(pump).toContainText('המחיר במשאבה היה');
  await page.getByRole('button', { name: 'הגדרת תזכורת לניפוח צמיגים' }).click();
  const setup = page.getByRole('dialog', { name: 'תזכורת לניפוח צמיגים' });
  await expect(setup.getByRole('button', { name: '3 תדלוקים' })).toHaveAttribute('aria-pressed', 'true');
  await capture(page, 'tank-malle-candidate-interval.png');
  await setup.getByRole('button', { name: 'בחירת מספר אחר' }).click();
  const input = setup.getByRole('textbox', { name: 'מספר תדלוקים' });
  await input.fill('0');
  await expect(setup.getByRole('button', { name: 'הפעלת תזכורת' })).toBeDisabled();
  await input.fill('2');
  await setup.getByRole('button', { name: 'הפעלת תזכורת' }).click();
  await expect(pump).toContainText('המחיר במשאבה היה');
  await finishFillupSave(page);
  await saveFuel(page, scope, 100990);
  await finishFillupSave(page);
  await saveFuel(page, scope, 101385);
  await expect(pump.getByRole('button', { name: 'כן', exact: true })).toBeEnabled({ timeout: 18000 });
  await pump.getByRole('button', { name: 'כן', exact: true }).click();
  await expect(pump).toContainText('מחיר המשאבה אושר.');
  await finish.click();
  await expect(reminder).toBeVisible();
  await expect(pump).toBeVisible();
  await expect(reminder.getByRole('button')).toHaveCount(3);
  await expect(reminder).toContainText('בעוד 5 דק׳');
  await capture(page, 'tank-malle-candidate-snooze.png');
  await page.keyboard.press('Escape');
  await expect(reminder).toBeVisible();
  await page.clock.install();
  await snooze.click();
  await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$/);
  // Anchor to the persisted browser deadline, not the time at which the
  // test runner finishes waiting for navigation. Real milliseconds keep
  // ticking under Playwright's installed clock.
  const dueIn = await page.evaluate(() => {
    const key = Object.keys(localStorage).find(key => key.startsWith('tm.tire-air.v1.'))!;
    return Number(JSON.parse(localStorage[key]).snoozedUntil) - Date.now();
  });
  expect(dueIn).toBeGreaterThan(290_000);
  await page.clock.fastForward(dueIn - 8_000);
  await expect(reminder).toHaveCount(0);
  await page.clock.fastForward(8_001);
  await expect(reminder).toBeVisible();
  await snooze.click();
  await expect(reminder).toHaveCount(0);
  await page.clock.fastForward(300_001);
  await expect(reminder.getByRole('button')).toHaveCount(3);
  await reminder.getByRole('button', { name: 'להזכיר בתדלוק הבא' }).click();
  await expect(reminder).toHaveCount(0);
  await page.clock.fastForward(300_001);
  await expect(reminder).toHaveCount(0);
  await page.clock.setSystemTime(Date.now());
  await page.goto('/fillup/new');
  await typeFillup(page, { odometer: 101775, liters: 27, price: 7.15, end: 'full' });
  await page.context().setOffline(true);
  try {
    await page.getByTestId('fillup-save').click();
    await expect(page.getByTestId('fillup-saved')).toHaveAttribute('data-write-state', 'pending');
    await finish.click();
    await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$/);
    await expect(reminder).toHaveCount(0);
  } finally {
    await page.context().setOffline(false);
  }
  await newServerFillup(scope, 101775);
  await expect(reminder).toBeVisible();
  await reminder.getByRole('button', { name: 'מילאתי אוויר' }).click();
  await expect(reminder).toHaveCount(0);
  await saveFuel(page, scope, 102175);
  await finishFillupSave(page);
});

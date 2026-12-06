import { expect, test } from '@playwright/test';

for (const family of ['tank','atlas']) {
  test.describe(family, () => {
    test.use({viewport: family === 'tank' ? {width:1024,height:768} : {width:1280,height:720}});

    test('keeps parked drafts separate from completed fills, other scenarios and driving mode', async ({page}) => {
      await page.goto('/design/android-auto/'+family+'.html#parked');
      const surface = page.locator('#surface');
      await expect(surface.getByText('הרישום ייפתח בחניה')).toBeVisible();
      await expect(surface.locator('[data-act^="mark-"]')).toHaveCount(0);

      await page.locator('#sample').selectOption('at-pump');
      await page.locator('#tour').selectOption('stations');
      const pump = surface.locator('.stop-row').filter({hasText:'פז ירמיהו'}).first();
      await expect(pump).toContainText('12 מ׳ בקו אווירי');
      await page.locator('#tour').selectOption('parked');
      await page.locator('[data-mode="park"]').click();
      await expect(surface.getByText('התחנה שזוהתה')).toBeVisible();
      const fillup = surface.getByRole('button',{name:'תדלוק חדש'});
      await fillup.click();
      await fillup.click();
      await expect(surface.getByRole('status')).toContainText('טיוטת תדלוק נשמרה');
      await expect(surface.getByRole('status').locator('bdi')).toHaveText('1');
      await page.reload();
      await expect(surface.getByRole('status').locator('bdi')).toHaveText('1');

      await surface.getByRole('button',{name:'סימון הוצאה'}).click();
      await surface.getByRole('button',{name:'סימון תקלה'}).click();
      await expect(surface.getByRole('status')).toContainText('טיוטת תקלה נשמרה');
      await expect(surface.getByRole('status').locator('bdi')).toHaveText('3');
      await expect(surface.getByText('צריכה בתדלוק המלא האחרון')).toHaveCount(0);
      await page.locator('[data-mode="drive"]').click();
      await expect(surface.locator('[data-act^="mark-"]')).toHaveCount(0);

      await page.locator('#sample').selectOption('offline');
      await page.locator('[data-mode="park"]').click();
      await expect(surface.getByRole('status')).toContainText('עדיין אין טיוטות');
      await expect(surface.getByText('התחנה שזוהתה')).toHaveCount(0);
      await page.locator('#sample').selectOption('after-fill');
      await expect(surface.getByText('צריכה בתדלוק המלא האחרון')).toBeVisible();
      await expect(surface.getByText(/ממוצע אישי/)).toBeVisible();
    });

    test('explains a GPS gap, missing evidence, and phone notification consent', async ({page}) => {
      await page.goto('/design/android-auto/'+family+'.html#tank');
      const surface = page.locator('#surface');
      await expect(surface.getByText('לפי מרחק והרגלי נסיעה',{exact:true})).toBeVisible();
      await page.locator('#sample').selectOption('gps-gap');
      await expect(surface.getByText(/קליטת GPS חלקית/)).toBeVisible();
      await page.locator('#tour').selectOption('travel');
      const gps = surface.locator('.vehicle-fact').filter({hasText:'מרחק שנקלט היום בטלפון'});
      await expect(gps).toContainText('16');
      await expect(gps).toContainText('קליטת GPS חלקית');
      await page.locator('#sample').selectOption('offline');
      await expect(gps).toContainText('אין מדידת GPS זמינה');
      await expect(gps.locator('strong')).toHaveText('—');
      await page.locator('#tour').selectOption('tank');
      await expect(surface.getByText(/לפי הרגלי נסיעה/)).toBeVisible();
      await page.locator('#sample').selectOption('nohistory');
      await expect(surface.locator('.tank-instrument')).toHaveCount(0);
      await page.locator('#sample').selectOption('muted');
      await page.locator('#tour').selectOption('care');
      const reminder = surface.locator('.vehicle-fact').filter({hasText:'התראה בטלפון בכניסה לרכב'});
      await expect(reminder).toContainText('כבויה');
      await expect(surface.getByText('טיפול תקופתי')).toBeVisible();
      await page.locator('#sample').selectOption('city');
      await expect(reminder).toContainText('עד פעם ביום לרכב הזה');
    });

    test('opens the stop journal from home and lists dated personal prices on the station map', async ({page}) => {
      await page.goto('/design/android-auto/'+family+'.html');
      const surface = page.locator('#surface');
      await page.locator('[data-mode="park"]').click();
      await surface.getByRole('button',{name:'רישום בעצירה',exact:true}).click();
      await expect(surface.getByRole('heading',{name:'רישום בעצירה'})).toBeVisible();
      await page.locator('#tour').selectOption('stations');
      await expect(surface.locator('.stop-row').filter({hasText:/שילמת ·/}).first()).toBeVisible();
      await page.locator('#tour').selectOption('map');
      await expect(surface.locator('[data-target-nav]').first()).toBeVisible();
      const pins = surface.locator('button[data-spot]');
      await pins.last().click();
      await page.locator('#tour').selectOption('parked');
      await expect(surface.getByText('התחנה שזוהתה')).toHaveCount(0);
      await expect(surface.getByRole('status')).toContainText('עדיין אין טיוטות');
    });

    test('opens a specific stop and keeps the current screen when switching scenarios', async ({page, context}) => {
      await page.goto('/design/android-auto/'+family+'.html?park=1&scenario=at-pump#parked');
      const surface = page.locator('#surface');
      await expect(page.locator('#sample')).toHaveValue('at-pump');
      await expect(surface.getByRole('heading',{name:'פז ירמיהו'})).toBeVisible();
      await expect(surface.locator('.stop-last-price')).toContainText(/27 בנוב׳.*7\.18.*לליטר/);
      const issueIcon = surface.getByRole('button',{name:'סימון תקלה'}).locator('use');
      const target = await issueIcon.getAttribute('href');
      expect(target).toBe('#brand-wrench');
      await expect(page.locator('symbol'+target)).toHaveCount(1);
      await surface.getByRole('button',{name:'תדלוק חדש'}).click();
      await expect(surface.getByRole('status')).toContainText('פז ירמיהו');

      await page.locator('#tour').selectOption('map');
      await page.locator('#sample').selectOption('gps-gap');
      await expect(page.locator('#tour')).toHaveValue('map');
      if (family === 'atlas') await expect(page.locator('#top [aria-current="page"]')).toHaveText('מפה');
      const shared = await context.newPage();
      await shared.goto(page.url());
      await expect(shared.locator('#tour')).toHaveValue('map');
      await expect(shared.locator('#sample')).toHaveValue('gps-gap');
      await expect(shared.getByRole('button',{name:'חניה',exact:true})).toHaveAttribute('aria-pressed','true');
    });

    test('keeps the cost and station screens reachable when a comparison cannot be made', async ({page}) => {
      const exceptions: string[] = [];
      page.on('pageerror', e => exceptions.push(e.message));
      await page.goto('/design/android-auto/'+family+'.html');
      const surface = page.locator('#surface');
      for (const sample of ['offline','nohistory','unknown','after-fill']) {
        await page.locator('#sample').selectOption(sample);
        await page.locator('#tour').selectOption('alternative');
        await expect(page.locator('#tour')).toHaveValue('stations');
        await page.locator('#tour').selectOption('method');
        await expect(surface.locator('.empty')).toBeVisible();
        if (sample === 'after-fill') await expect(surface.getByText('המכל מלא לפי האומדן')).toBeVisible();
      }
      expect(exceptions).toEqual([]);
    });
  });
}

test('both gallery links open the parked comparison in parking mode', async ({page}) => {
  await page.goto('/design/android-auto/index.html#parked');
  for (const family of ['tank','atlas']) {
    const card = page.locator('article[data-id="'+family+'"]');
    await expect(card.getByRole('link').first()).toHaveAttribute('href', family+'.html?park=1#parked');
    await expect(card.frameLocator('iframe').locator('[data-act="mark-fillup"]')).toBeVisible();
  }
});

test('the gallery compares both designs with the same update scenario', async ({page}) => {
  await page.goto('/design/android-auto/index.html#demo-stop');
  for (const family of ['tank','atlas']) {
    const card = page.locator('article[data-id="'+family+'"]');
    await expect(card.frameLocator('iframe').getByRole('heading',{name:'פז ירמיהו'})).toBeVisible();
    await expect(card.getByRole('link').first()).toHaveAttribute('href',family+'.html?park=1&scenario=at-pump#parked');
  }
  await page.locator('#screen').selectOption('demo-range');
  for (const family of ['tank','atlas']) {
    const frame = page.locator('article[data-id="'+family+'"]').frameLocator('iframe');
    await expect(frame.getByText(/קליטת GPS חלקית · האומדן/)).toBeVisible();
  }
});

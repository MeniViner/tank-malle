import { expect, test } from "@playwright/test";
import { homeFixture } from "./helpers/design-v2-home";

test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

test("opens the car home on tablets, keeps real station data and restores the phone layout", async ({ page, context }, testInfo) => {
  await homeFixture(page);
  const home = page.getByTestId("home-page");
  const stations = page.getByTestId("tablet-stations");
  const rail = page.getByRole("navigation", { name: "ניווט ראשי" });
  await expect(stations).toHaveCount(0);

  for (const [width, height] of [[800, 480], [1024, 600], [1280, 720], [768, 1024]]) {
    await page.setViewportSize({ width, height });
    await expect(page.getByRole("heading", { name: "בית הרכב", exact: true })).toBeVisible();
    await expect(stations).toContainText("דלק תחנה 95");
    await expect(stations).toContainText("7.52");
    expect((await home.boundingBox())!.width).toBeGreaterThan(width * .8);
    const nav = (await rail.boundingBox())!;
    expect(nav.x + nav.width).toBeCloseTo(width, 0);
    expect(nav.height).toBeCloseTo(height, 0);
    const costs = (await page.getByTestId("tco-card").boundingBox())!;
    const card = (await stations.boundingBox())!;
    expect(Math.abs(costs.y - card.y)).toBeLessThan(2);
    expect(costs.x).toBeGreaterThan(card.x);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const parkingToggle = await rail.getByTestId("entry-swap").boundingBox();
    const insightsTab = await rail.getByTestId("tab-stats").boundingBox();
    expect(parkingToggle).not.toBeNull();
    expect(insightsTab).not.toBeNull();
    expect(parkingToggle!.y + parkingToggle!.height).toBeLessThanOrEqual(insightsTab!.y);
  }

  await page.setViewportSize({ width: 1024, height: 600 });
  await page.reload();
  await expect(stations).toContainText("דלק תחנה 95");
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 31.665, longitude: 34.565, accuracy: 8 });
  await stations.getByRole("button", { name: "לפי המיקום שלי" }).click();
  const stationLinks = stations.locator('a[href^="https://waze.com/ul?"]');
  await expect(stationLinks).toHaveCount(3);
  const destination = new URL((await stationLinks.first().getAttribute("href"))!);
  expect(destination.searchParams.get("ll")).toMatch(/^[\d.]+,[\d.]+$/);
  expect(destination.searchParams.get("navigate")).toBe("yes");
  await expect(stations).toContainText("בקו אווירי");
  await page.screenshot({ path: testInfo.outputPath("tablet-home.png") });

  await rail.getByTestId("entry-swap").click();
  await rail.getByTestId("parking-fab").click();
  const parkingDialog = page.getByRole("dialog", { name: "חניתי", exact: true });
  await expect(parkingDialog.getByRole("heading", { name: "חניתי", exact: true })).toBeVisible();
  await expect(parkingDialog.getByTestId("care-entry")).toHaveAttribute("data-collection", "vehicleExpenses");
  await parkingDialog.getByRole("button", { name: "סגירה", exact: true }).click();

  await rail.getByRole("link", { name: "יומן", exact: true }).click();
  await expect(page).toHaveURL(/\/history$/);
  await rail.getByRole("link", { name: "בית", exact: true }).click();
  await expect(stations).toContainText("דלק תחנה 95");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(stations).toHaveCount(0);
  await expect(home.getByRole("heading", { name: "מצב הרכב" })).toHaveCount(1);
  expect((await rail.boundingBox())!.width).toBeCloseTo(390, 0);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(stations).toHaveCount(0);
});

test.describe("receiver with system bars", () => {
  test.use({ screen: { width: 800, height: 480 }, viewport: { width: 800, height: 408 } });

  test("opens the tablet layout when Android reserves space at the top and bottom", async ({ page }) => {
    await homeFixture(page);
    await expect(page.getByRole("heading", { name: "בית הרכב", exact: true })).toBeVisible();
    await expect(page.getByTestId("tablet-stations")).toBeVisible();
  });
});

test.describe("wide browser without touch", () => {
  test.use({ hasTouch: false, viewport: { width: 1180, height: 710 } });

  test("explores all briefs, station costs, the journal and fixed insight tabs", async ({ page }, info) => {
    await homeFixture(page);
    const rail = page.getByTestId('tab-bar');
    const shot = async (name: string) => {
      await page.evaluate(async () => { await document.fonts.ready; });
      await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    };
    await expect(page.getByTestId('tco-card')).toBeVisible();
    await expect(page.getByTestId('home-fuel-month')).toContainText('₪');
    await shot('home');
    await page.getByRole('button', { name: 'כל התקצירים' }).click();
    const choices = page.getByRole('region', { name: 'תקצירי הרכב' }).getByRole('button');
    await expect(choices).toHaveCount(12);
    for (let i = 0; i < 12; i++) {
      await choices.nth(i).click();
      await expect(choices.nth(i)).toHaveAttribute('aria-pressed', 'true');
      if (i > 0) await expect(page.getByTestId('tablet-brief')).toBeVisible();
      if (i === 3) await shot('briefs');
    }
    await page.getByRole('button', { name: 'התקציר הבא' }).click();
    await expect(choices.first()).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'חזרה לבית' }).click();
    await rail.getByTestId('tab-stations').click();
    const directory = page.getByTestId('station-directory');
    await expect(directory).toContainText('7.52');
    await directory.getByRole('button', { name: 'השוואה לתחנה אחרת' }).click();
    await directory.getByRole('button', { name: /סונול שפיה/ }).click();
    await expect(directory.locator('.station-comparison')).toContainText('דלק תחנה 95');
    await directory.getByRole('button', { name: '30 ל׳' }).click();
    await expect(directory.locator('.station-comparison')).toContainText('226');
    await shot('stations');
    await directory.getByRole('searchbox').fill('פז');
    await expect(directory.locator('.station-option').first()).toBeVisible();
    await expect(directory.locator('a[href^="https://waze.com/ul?"]').first()).toBeVisible();
    await rail.getByTestId('tab-history').click();
    const receipt = page.getByRole('complementary', { name: 'תצוגה מקדימה של הרשומה' });
    await expect(receipt).toContainText('7.52');
    const entries = page.locator('.journal-month-rows .tm-journal-row');
    await entries.nth(1).click();
    await expect(receipt).toContainText('סונול שפיה');
    await shot('journal');
    await receipt.getByRole('button', { name: 'לפתיחת הקבלה' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await rail.getByTestId('tab-stats').click();
    const tabs = page.getByRole('navigation', { name: 'מדורי תובנות' });
    await expect(tabs).toBeVisible();
    await page.evaluate(async () => { await document.fonts.ready; });
    const before = await tabs.boundingBox();
    for (const key of ['cons', 'price', 'spend', 'community']) {
      const tab = page.getByTestId('insights-tab-' + key);
      await tab.click();
      await expect(tab).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('insights-panel-' + key)).toBeVisible();
      await shot('insights-' + key);
      const box = (await tabs.boundingBox())!;
      expect(Math.abs(box.x - before!.x)).toBeLessThan(2);
      expect(Math.abs(box.y - before!.y)).toBeLessThan(2);
    }
    await rail.getByTestId('tab-vehicle').click();
    await expect(page.locator('.tm-vehicle-overview')).toBeVisible();
    await shot('vehicle');
    await page.setViewportSize({width: 800, height: 480});
    await shot('vehicle-small');
    for (const width of [741, 800, 1024]) {
      await page.setViewportSize({width, height: 480});
      const plate = page.locator('.vehicle-sticky-header .tm-plate-number');
      await expect(plate).toBeVisible();
      expect(await plate.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    }
    await page.setViewportSize({width: 800, height: 480});
    await rail.getByTestId('tab-home').click();
    await expect(page.getByTestId('tco-card')).toBeVisible();
    await shot('home-small');
  });
});

test.describe("low landscape tablet", () => {
  test.use({ screen: { width: 800, height: 450 }, viewport: { width: 720, height: 390 } });

  test("keeps the compact rail, briefs and navigation usable in 16:9", async ({ page }, info) => {
    await homeFixture(page);
    const rail = page.getByTestId("tab-bar");
    const expectFits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(720);
    for (const tab of ["home", "history", "stations", "stats", "vehicle"]) {
      await rail.getByTestId("tab-" + tab).click();
      await expect(rail.getByTestId("refuel-fab")).toBeInViewport({ ratio: 0.95 });
      const loaded = { home: "tco-card", history: "journal-summary", stations: "station-directory", stats: "insights-panel-cons", vehicle: null }[tab];
      if (loaded) await expect(page.getByTestId(loaded)).toBeVisible();
      else await expect(page.locator(".tm-vehicle-overview")).toBeVisible();
      await expectFits();
      await page.evaluate(async () => { await document.fonts.ready; });
      await page.screenshot({ path: info.outputPath("compact-" + tab + ".png"), animations: "disabled" });
    }
    await rail.getByTestId("tab-home").click();
    const overview = page.getByTestId("tco-card");
    const stations = page.getByTestId("tablet-stations");
    await expect(overview).toBeInViewport({ ratio: 0.9 });
    await expect(stations).toBeInViewport({ ratio: 0.9 });
    await page.getByRole("button", { name: "כל התקצירים" }).click();
    await page.getByRole("button", { name: "קבלה אחרונה" }).click();
    await expect(page.getByRole("button", { name: "לפתיחת הקבלה" })).toBeInViewport();
    await page.getByRole("button", { name: "לפתיחת הקבלה" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expectFits();
  });
});

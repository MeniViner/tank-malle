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

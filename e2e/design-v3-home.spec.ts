import { expect, test, type Locator } from "@playwright/test";
import { signedInWithData } from "./helpers/app";
import { getDocument, setDocument } from "./helpers/emulator";
import { HOME_CAR, homeAppearance, homeFillups, homeFixture } from "./helpers/design-v2-home";
import { lowContrast } from "./helpers/contrast";

/**
 * Design v3 Stage 2 — Home (DESIGN-V3 §2/§3/§4). Behavioural coverage of the
 * existing Home stays in design-v2-home / home-cost-insights / tco / tank specs.
 */

test.use({ viewport: { width: 390, height: 844 } });

async function fontSize(target: Locator) {
  return target.evaluate(element => Number.parseFloat(getComputedStyle(element).fontSize));
}
async function size44(target: Locator) {
  const box = await target.boundingBox();
  expect(box?.height, "target height").toBeGreaterThanOrEqual(44);
  expect(box?.width, "target width").toBeGreaterThanOrEqual(44);
}
const shekels = (text: string) => Number(text.replace(/[^\d.]/g, ""));


test("v3 Home: order, 64 > 56 > 44 size hierarchy, facts strip, avatar ring, TCO toggle and legend", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const scope = await homeFixture(page);

  await expect(page.getByTestId("tco-card")).toBeVisible();
  await expect(page.getByTestId("recent-fillups-timeline")).toBeVisible();
  // Order (§2): status → spotlight → facts → cost → consumption → next refuel → recent.
  const order = await page.getByTestId("home-page").evaluate(root => ["home-status", "home-facts", "tco-card", "consumption-summary", "tank-hero", "recent-fillups-timeline"]
    .map(id => root.querySelector(`[data-testid="${id}"]`)).map((element, index, all) => !!element && (index === 0 || !!(all[index - 1]!.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING))));
  expect(order).toEqual([true, true, true, true, true, true]);

  // Size hierarchy is a rule: cost 64 > consumption 56 > next refuel 44 > everything else.
  const cost = page.getByTestId("tco-card").locator(".tm-tco-value");
  const consumption = page.locator(".home-consumption-value > .tm-number");
  const next = page.getByTestId("tank-headline");
  await expect(next).not.toHaveClass(/tm-tank-headline-small/);
  expect(await fontSize(cost)).toBe(64);
  expect(await fontSize(consumption)).toBe(56);
  expect(await fontSize(next)).toBe(44);
  const largestOther = await page.getByTestId("home-page").evaluate(root => {
    const heroes = [root.querySelector("[data-testid=tco-card] .tm-tco-value"), root.querySelector(".home-consumption-value > .tm-number"), root.querySelector("[data-testid=tank-headline]")];
    let max = 0;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const element = node.parentElement!;
      if (!node.textContent?.trim() || heroes.some(hero => hero?.contains(element)) || element.closest(".sr-only")) continue;
      max = Math.max(max, Number.parseFloat(getComputedStyle(element).fontSize));
    }
    return max;
  });
  expect(largestOther).toBeLessThan(44);

  // Header avatar mirrors the actual home estimate and starts its sweep at noon.
  const ring = page.getByTestId("avatar-ring");
  const levelArc = ring.locator(".tm-header-ring-level");
  await expect(levelArc).toHaveAttribute("transform", "rotate(-90 22 22)");
  await expect(levelArc).toHaveCSS("stroke-width", "2.5px");
  await size44(page.getByTestId("open-account"));
  await expect(page.getByTestId("open-car-switch").locator(".tm-mini-plate")).toBeVisible();
  await expect(page.getByTestId("open-car-switch").locator(":scope > svg")).toHaveCount(1);
  await expect(page.getByTestId("tab-vehicle").locator("svg")).toBeVisible();

  // This history also qualifies for the previous-month invitation during the first week.
  if (new Date(scope.now).getDate() <= 7) {
    await page.locator('[data-spotlight-type="month"] .tm-spotlight-dismiss').click();
  }
  // Status line: no cards → "all fine" (the refuel variant is covered by the trip test).
  await expect(page.getByTestId("home-spotlight")).toHaveCount(0);
  await expect(page.getByTestId("home-status")).toHaveText(/^הכל תקין/);
  expect(await fontSize(page.getByTestId("home-status"))).toBe(15);

  // Facts (density pass): three glass tiles, buttons ≥44px, larger Plex Sans values with 11px units.
  const facts = page.getByTestId("home-facts");
  await expect(facts.locator(":scope > .fact")).toHaveCount(3);
  await expect(facts.locator(":scope > button.fact")).toHaveCount(3);
  await expect(facts.locator(".fl").nth(0)).toContainText("נוסע ביום");
  await expect(facts.locator(".fl").nth(1)).toContainText(/^דלק ב/);
  await expect(facts.locator(".fl").nth(2)).toContainText("בנזין 95 היום");
  await expect(page.getByTestId("home-fuel-price").locator(".fv > .n")).toHaveText("7.77");
  await expect(page.getByTestId("home-fuel-price")).toContainText("לליטר");
  for (const row of await facts.locator(":scope > .fact").all()) {
    await size44(row);
    const value = row.locator(".fv > .n");
    expect(await value.evaluate(element => getComputedStyle(element).fontFamily)).toContain("IBM Plex Sans");
    expect(await fontSize(value)).toBeGreaterThanOrEqual(23);
    expect(await row.evaluate(element => getComputedStyle(element).borderTopStyle)).toBe("solid");
  }
  expect(await fontSize(facts.locator(".fv > u").first())).toBe(11);
  await expect(facts).toHaveClass(/facts-tiles/);

  // TCO: chip flips number, legend and sub-line; card opens the sheet on the chosen period.
  const card = page.getByTestId("tco-card");
  // The breakdown starts behind "הצג פרטים"; once opened it stays open after a reload.
  await expect(card.getByTestId("tco-legend")).toHaveCount(0);
  await card.getByTestId("tco-details").click();
  await expect(card.getByTestId("tco-details")).toHaveText("הסתרת פרטים");
  const legend = card.getByTestId("tco-legend").locator("[data-tco-legend]");
  const bar = card.getByTestId("tco-bar").locator("i");
  await expect(legend).toHaveCount(await bar.count());
  const monthAmounts = (await legend.locator("strong").allInnerTexts()).map(shekels);
  expect(monthAmounts).toEqual([...monthAmounts].sort((a, b) => b - a));
  const monthValue = await cost.innerText();
  const yearInSub = shekels((await card.getByTestId("tco-sub").innerText()).split("·")[0]);
  const chip = card.getByTestId("tco-period");
  await size44(chip);
  await expect(chip).toHaveAccessibleName(/בחודש/);
  await chip.click();
  await expect(card).toHaveAttribute("data-period", "year");
  await expect(chip).toHaveAccessibleName(/בשנה/);
  expect(shekels(await cost.innerText())).toBe(yearInSub);
  await expect(card.getByTestId("tco-sub")).toContainText("בחודש");
  expect(shekels((await card.getByTestId("tco-sub").innerText()).split("·")[0])).toBe(shekels(monthValue));
  const yearAmounts = (await legend.locator("strong").allInnerTexts()).map(shekels);
  yearAmounts.forEach((amount, index) => expect(Math.abs(amount - monthAmounts[index] * 12)).toBeLessThanOrEqual(12));
  await card.click({ position: { x: 30, y: 20 } });
  await expect(page.getByTestId("tco-sheet")).toBeVisible();
  await expect(page.getByRole("radio", { name: "בשנה", exact: true })).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(card.getByRole("button", { name: "כמה הרכב עולה לך", exact: true })).toBeFocused();
  await chip.click();
  await expect(card).toHaveAttribute("data-period", "month");

  // Consumption: ⓘ beside the label, coloured comparison text (no pill), quiet chart.
  const info = page.getByTestId("consumption-details-open");
  await size44(info);
  const label = page.getByTestId("consumption-summary").locator(".home-consumption-heading .home-label");
  const [labelBox, infoBox] = [await label.boundingBox(), await info.boundingBox()];
  expect(labelBox!.x - (infoBox!.x + infoBox!.width)).toBeLessThan(12);
  const comparison = page.getByTestId("consumption-comparison");
  await expect(comparison.locator(".tm-pill")).toHaveCount(0);
  expect(await comparison.evaluate(element => getComputedStyle(element).backgroundColor)).toBe("rgba(0, 0, 0, 0)");
  const chart = page.getByTestId("consumption-chart");
  await expect(chart.locator(".tm-sparkline-value")).toHaveCount(6);
  await expect(chart.locator(".tm-sparkline-date")).toHaveCount(2);
  await expect(chart.locator(".tm-sparkline-legend")).toHaveCount(0);
  await expect(chart.locator("figcaption > span").first()).toHaveText("6 תדלוקים אחרונים");
  await expect(chart.locator("figcaption > span").last()).toContainText("הרגיל שלך 12.4");
  await info.click();
  await expect(page.getByTestId("consumption-details-sheet")).toBeVisible();
  await page.keyboard.press("Escape");

  // Next refuel: a light card (no ink slab), caption "במיכל כ־…", footer basis + "עדכון ›".
  const hero = page.getByTestId("tank-hero");
  const colors = await hero.evaluate(element => ({ bg: getComputedStyle(element).backgroundColor,
    surface: getComputedStyle(document.body).getPropertyValue("--surface") }));
  expect(colors.bg).toBe("rgb(255, 255, 255)");
  await expect(hero.locator(".tm-tank-gauge-caption")).toContainText(/^במיכל כ־\d+%/);
  await expect(page.getByTestId("tank-hero-update")).toHaveText("עדכון ›");
  await size44(page.getByTestId("tank-hero-update"));
  // "עדכון" opens the odometer sheet directly, without the tank sheet behind it.
  await page.getByTestId("tank-hero-update").click();
  await expect(page.getByTestId("tank-odometer-sheet")).toBeVisible();
  await expect(page.getByTestId("tank-sheet")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("tank-odometer-sheet")).toHaveCount(0);
  const habit = hero.locator(".tm-gauge-habit-labelled em");
  if (await habit.count()) {
    await expect(habit).toHaveText(/כאן (בד״כ מתדלקים|לפי ההעדפה שלך)/);
    const used = await hero.locator(".tm-gauge-tick-use").count();
    const filled = await hero.locator(".tm-gauge-tick-filled").count();
    expect(used).toBeLessThanOrEqual(filled);
  }

  // Recent: two rows and "היומן המלא ›".
  const recent = page.getByTestId("recent-fillups-timeline");
  await expect(recent.locator(".ledger-row")).toHaveCount(2);
  await recent.getByRole("link", { name: "היומן המלא ›" }).click();
  await expect(page).toHaveURL(/\/history$/);

  // Contrast ≥ 4.5:1 for Home text, light then dark.
  await page.goto("/");
  await expect(page.getByTestId("tco-card")).toBeVisible();
  expect(await lowContrast(page, "[data-testid=home-page]")).toEqual([]);
  await homeAppearance(page, scope.uid, "dark", "plate");
  await expect(page.getByTestId("tco-card")).toBeVisible();
  expect(await lowContrast(page, "[data-testid=home-page]")).toEqual([]);
  expect(await page.getByTestId("tank-hero").evaluate(element => getComputedStyle(element).backgroundColor)).not.toBe("rgb(21, 19, 15)");
});

test("v3 facts: a month without fill-ups shows the previous month with data, never 0 ₪", async ({ page }) => {
  const now = new Date();
  const previous = new Date(now.getFullYear(), now.getMonth() - 1, 12, 12);
  const earlier = new Date(now.getFullYear(), now.getMonth() - 1, 3, 12);
  await signedInWithData(page, { vehicle: HOME_CAR, regulatedPrice: 7.77, fillups: [
    { id: "a", date: earlier, odometer: 100000, liters: 40, pricePerLiter: 7.5, totalCost: 300 },
    { id: "b", date: previous, odometer: 100500, liters: 40, pricePerLiter: 7.5, totalCost: 310.4 },
  ] });
  await page.goto("/");
  const month = page.getByTestId("home-fuel-month");
  const name = new Intl.DateTimeFormat("he-IL", { month: "long" }).format(previous);
  await expect(month).toContainText(`דלק ב${name}`);
  await expect(month.locator(".fv > .n")).toHaveText("610");
  await expect(month.locator(".fv > u")).toHaveText("₪");
  await expect(month).not.toContainText(/(?<![\d,.])0\s₪/);
  await month.click();
  await expect(page).toHaveURL(/\/stats\?tab=spend/);
});

test("v3 facts on an EV: electricity month and per-100 km, no fuel price row", async ({ page }) => {
  const scope = await homeFixture(page);
  await setDocument(scope.base, { ...await getDocument(scope.base), powertrain: "ev", battery: { kwh: 64, wltp: 450 } });
  const facts = page.getByTestId("home-facts");
  await expect(facts.locator(".fl").nth(1)).toContainText(/^חשמל ב/);
  await expect(page.getByTestId("home-energy-100")).toContainText("חשמל ל-100 ק״מ");
  await expect(page.getByTestId("home-energy-100").locator(".fv > .n")).toHaveText(/^\d[\d,]*$/);
  await expect(page.getByTestId("home-energy-100").locator(".fv > u")).toHaveText("₪");
  await expect(page.getByTestId("home-fuel-price")).toHaveCount(0);
});


test("Home glass metrics stay aligned at 320px in light and dark", async ({ page }, testInfo) => {
  const now = Date.now();
  const fillups = homeFillups(now).map((row,index)=>({...row,odometer:129000+273*index,liters:30,pricePerLiter:7,totalCost:210}));
  const scope = await signedInWithData(page, {vehicle:{...HOME_CAR,make:"יונדאי",model:"i20"},regulatedPrice:7.61,fillups});
  const facts = page.getByTestId("home-facts");
  await page.setViewportSize({width:320,height:720});
  const verifyFits = async () => {
    const rows = await facts.locator(":scope > .fact").evaluateAll(tiles => tiles.map(tile => {
      const val = tile.querySelector(".fv > .n")!;
      const valueRange = document.createRange();
      valueRange.selectNodeContents(val);
      const valueInk = valueRange.getBoundingClientRect();
      const b=tile.getBoundingClientRect();
      return {left:b.left,right:b.right,top:b.top,bottom:b.bottom,label:tile.querySelector(".fl-text")!.getBoundingClientRect().top,
        value:val.getBoundingClientRect().top,unit:tile.querySelector(".fv > u")!.getBoundingClientRect().top,
        footer:tile.querySelector("small")!.getBoundingClientRect().top, overflow:tile.scrollWidth>tile.clientWidth,
        valueInside:valueInk.left >= b.left+4 && valueInk.right <= b.right-4};
    }));
    expect(rows).toHaveLength(3);
    for(const row of rows){
      expect(row.left).toBeGreaterThanOrEqual(0);expect(row.right).toBeLessThanOrEqual(320);
      expect(row.overflow).toBe(false);expect(row.valueInside).toBe(true);
      for(const field of ['top','bottom','label','value','unit','footer'] as const) expect(row[field],`aligned ${field}`).toBeCloseTo(rows[0][field],0);
    }
    expect(await facts.evaluate(node=>getComputedStyle(node,'::before').backgroundImage)).toContain('radial-gradient');
  };
  for(const theme of ['dark','light'] as const){
    await homeAppearance(page,scope.uid,theme,'plate');
    await expect(page.getByTestId('home-km-day').locator('.fv > u')).toHaveText('ק״מ בממוצע');
    await expect(page.getByTestId('home-km-day').locator('small')).toContainText('ק״מ בחודש');
    await expect(page.getByTestId('home-km-day').locator('small')).not.toContainText('בממוצע');
    await expect(page.getByTestId('home-fuel-price').locator('.fv > .n')).toHaveText('7.61');
    await expect(page.getByTestId('home-fuel-month').locator('.fv > u')).toHaveText('₪');
    await verifyFits();
    await page.screenshot({path:testInfo.outputPath(`home-metrics-${theme}-320.png`),animations:'disabled'});
  }
  // UI-only extreme strings exercise the actual Home layout; nothing is written to the ledger.
  await facts.locator(':scope > .fact').evaluateAll(tiles=>tiles.forEach((tile,index)=>{
    const sample=['12,480','123,456','1,234.56'][index];
    const slot=tile.querySelector<HTMLElement>('.fv')!;
    slot.dataset.valueLength=String(sample.length);
    slot.querySelector('.n')!.textContent=sample;
    tile.querySelector('small')!.textContent=['כ־124,800 ק״מ בחודש','בד״כ 27,450 ₪ בחודש לפי הממוצע','המחיר המרבי בתחנות בשירות עצמי'][index];
  }));
  await page.screenshot({path:testInfo.outputPath('home-metrics-stress-light-320.png'),animations:'disabled'});
  await verifyFits();
});

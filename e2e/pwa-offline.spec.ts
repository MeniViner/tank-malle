import { test, expect, type Page } from "@playwright/test";
import {
  DENY_ALL_RULES,
  installRules,
  listDocuments,
  restoreRules,
} from "./helpers/emulator";
import { signedInWithData } from "./helpers/app";
import {
  expectNetworkCut,
  fillForm,
  navigationDelivery,
  outboxCount,
  waitForServiceWorkerControl,
} from "./helpers/pwa";

/**
 * A full offline restart, against the optimized emulator-only build.
 *
 * `reliability.spec.ts` proves the data-preservation contract, but its
 * "offline" is a blocked Firestore port: the dev server it runs on has no
 * service worker, so the app could not be reloaded with the network truly
 * gone. This spec runs in the `pwa` project — its isolated build served by
 * `vite preview`, service worker included — and takes the browser fully
 * offline with `context.setOffline(true)`: no Vite, no emulators, no fonts.
 *
 * What it proves: the app restarts from the service worker with nothing on
 * the wire; fill-ups typed in that state are kept across another cold
 * restart; and when connectivity returns they reach the server exactly once —
 * or, when the server rejects them, they stay retryable with the input intact.
 *
 * Server state is read through the emulator's REST admin path, never through
 * the client's own cache.
 */

test.describe.configure({ mode: "serial" });

test.describe("tablet car home", () => {
  test.use({ hasTouch: true, viewport: { width: 1024, height: 600 } });

  test("reopens a synced vehicle on the tablet without a hotspot", async ({ page, context }) => {
    await signedInWithData(page, { fillups: [{
      id: "cached-stop", date: new Date(Date.now() - 60_000), odometer: 125000,
      liters: 25, pricePerLiter: 7.25, totalCost: 181.25, stationName: "תחנת הבדיקה",
    }] });
    await waitForServiceWorkerControl(page);
    await expect(page.getByTestId("tablet-stations")).toContainText("תחנת הבדיקה");
    const url = page.url();
    await context.setOffline(true);
    try {
      await expectNetworkCut(page);
      await page.close();
      const reopened = await context.newPage();
      await reopened.goto(url);
      await expect(reopened.getByRole("heading", { name: "בית הרכב", exact: true })).toBeVisible();
      await expect(reopened.getByTestId("tablet-stations")).toContainText("תחנת הבדיקה");
      await expect(reopened.getByTestId("tablet-stations")).toContainText("7.25");
    } finally { await context.setOffline(false); }
  });
});

async function waitForDocuments(
  path: string,
  count: number,
  timeoutMs = 30_000,
): Promise<{ id: string; data: Record<string, unknown> }[]> {
  const deadline = Date.now() + timeoutMs;
  let documents = await listDocuments(path);
  while (documents.length < count && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 300));
    documents = await listDocuments(path);
  }
  return documents;
}

/**
 * Sign in, seed a vehicle, and warm the service worker.
 *
 * The screens the offline part will visit are loaded once online: the
 * precache holds every chunk regardless, but visiting also fills the
 * Firestore cache the history and settings screens read from on a cold start.
 */
async function primed(page: Page): Promise<{ uid: string; vehicleId: string; fillups: string }> {
  const identity = await (await page.request.get('/build-info.json')).json();
  expect(identity.mode, 'PWA must serve the isolated emulator build').toBe('e2e');
  const { uid, vehicleId } = await signedInWithData(page, {});
  for (const route of ["/", "/fillup/new", "/history", "/settings/unsynced"]) {
    await page.goto(route);
    await expect(page.locator("#root")).not.toBeEmpty();
  }
  await page.goto("/");
  await waitForServiceWorkerControl(page);
  return { uid, vehicleId, fillups: `users/${uid}/vehicles/${vehicleId}/fillups` };
}

/** Reload with the network cut and prove the document came from the worker. */
async function offlineRestart(page: Page): Promise<void> {
  const response = await page.reload();
  // Inspect the response that actually delivered this new document. A warm
  // worker can report workerStart=0 in Chromium's navigation timing entry;
  // that timing value alone is not a reliable delivery assertion.
  expect(response?.fromServiceWorker(), "the document was served by the service worker").toBe(true);
  await expect(page.locator("#root")).not.toBeEmpty({ timeout: 20_000 });
  const delivery = await navigationDelivery(page);
  test.info().annotations.push({ type: "offline-navigation", description: JSON.stringify({ ...delivery, fromServiceWorker: response?.fromServiceWorker() }) });
  expect(delivery.transferSize, "nothing for the document came over the network").toBe(0);
  await expectNetworkCut(page);
  // V2's display, Hebrew UI and pump readout faces must be available on a
  // genuinely offline cold restart, including faces not used by this route.
  const fonts = await page.evaluate(async () => Promise.all([
    ['700 64px "Karantina"', 'אבג123'],
    ['400 16px "IBM Plex Sans Hebrew"', 'אבג123'],
    ['600 30px "IBM Plex Mono"', '123456'],
  ].map(async ([font, text]) => {
    const faces = await document.fonts.load(font, text);
    return { font, count: faces.length, loaded: faces.every(face => face.status === "loaded") };
  })));
  for (const font of fonts) {
    expect(font.count, `${font.font} has a precached local font face`).toBeGreaterThan(0);
    expect(font.loaded, `${font.font} loads while the entire browser is offline`).toBe(true);
  }
}

test.afterEach(async () => {
  // A test that swapped the rules must never leave the next one running
  // against deny-all.
  await restoreRules();
});

test("Sonol Shfeya remains searchable without history after a fully offline PWA restart", async ({ page, context }) => {
  const { uid, fillups } = await primed(page);
  await context.setOffline(true);
  try {
    await offlineRestart(page);
    await page.goto("/fillup/new");
    const trigger = page.getByTestId("fillup-station");
    await trigger.click();
    const dialog = page.getByRole("dialog");
    const search = dialog.getByPlaceholder("חיפוש תחנה…");
    await search.click();
    for (const character of "סונול שפיה") {
      await page.keyboard.insertText(character);
      await expect(search).toBeFocused();
    }
    await dialog.getByRole("button", { name: /סונול שפיה.*מאיר שפיה/ }).click();
    await expect(trigger).toBeFocused();
    await expect(trigger).toContainText("סונול שפיה");
    expect(await outboxCount(page, uid)).toBe(0);
    expect(await listDocuments(fillups)).toHaveLength(0);
  } finally {
    await context.setOffline(false);
  }
});

/* ------------------------------------------------------------------ *
 * Offline restart, two records, another restart, rejection, retry
 * ------------------------------------------------------------------ */

test("two fill-ups saved across offline restarts are kept through a server rejection and sync once on retry", async ({
  page,
  context,
}) => {
  const { uid, fillups } = await primed(page);

  // Nothing on the wire from here: the app must restart from the worker.
  await context.setOffline(true);
  await offlineRestart(page);
  await expect(page.getByText("מאזדה", { exact: false }).first()).toBeVisible({ timeout: 20_000 });

  await fillForm(page, { odometer: 100_000, liters: 30, price: 7 });
  await fillForm(page, { odometer: 100_400, liters: 32, price: 7 });

  // Honestly labelled — saved on the device, not "synced" — and durably kept.
  await page.getByTestId("open-account").click();
  await page.getByTestId("settings-category-data").click();
  await expect(page.getByTestId("account-unsynced")).toBeVisible();
  await expect(page.getByTestId("account-unsynced-count")).toHaveText("2");
  expect(await outboxCount(page, uid)).toBe(2);

  // A second cold start, still offline: both records are listed and pending.
  await offlineRestart(page);
  await page.goto("/settings/unsynced");
  await expect(page.locator("[data-outbox-op]")).toHaveCount(2, { timeout: 20_000 });
  await expect(page.locator('[data-outbox-status="pending"]')).toHaveCount(2);
  expect(await outboxCount(page, uid)).toBe(2);

  // Connectivity returns to a server that refuses the writes. The SDK replays
  // its queue, the server rejects it, and the rollback must not erase what
  // was typed: both entries become failed, input intact, nothing on the server.
  await installRules(DENY_ALL_RULES);
  await context.setOffline(false);
  await expect(page.locator('[data-outbox-status="failed"]')).toHaveCount(2, { timeout: 45_000 });
  await expect(page.locator("[data-outbox-op]")).toHaveCount(2);
  await expect(page.locator('[data-outbox-status="failed"]').getByText("30.0", { exact: true })).toBeVisible();
  await expect(page.locator('[data-outbox-status="failed"]').getByText("32.0", { exact: true })).toBeVisible();
  expect(await listDocuments(fillups)).toHaveLength(0);
  expect(await outboxCount(page, uid)).toBe(2);

  // The server is fixed; each entry is retried by hand and reaches it once.
  await restoreRules();
  const retry = page.getByRole("button", { name: "ניסיון חוזר" });
  await expect(retry).toHaveCount(2);
  await retry.first().click();
  await expect(page.locator("[data-outbox-op]")).toHaveCount(1, { timeout: 30_000 });
  await retry.first().click();
  await expect(page.locator("[data-outbox-op]")).toHaveCount(0, { timeout: 30_000 });

  const records = await waitForDocuments(fillups, 2);
  expect(records.map((entry) => entry.data.odometer).sort()).toEqual([100_000, 100_400]);
  expect(await outboxCount(page, uid)).toBe(0);

  // No second copy shows up later: the retry reused the original document ids.
  await new Promise((resolve) => setTimeout(resolve, 1500));
  expect(await listDocuments(fillups)).toHaveLength(2);
});

/* ------------------------------------------------------------------ *
 * Offline restart, one record, restart, connectivity returns — synced once
 * ------------------------------------------------------------------ */

test("a fill-up saved after an offline restart reaches the server exactly once when connectivity returns", async ({
  page,
  context,
}) => {
  const { uid, fillups } = await primed(page);

  await context.setOffline(true);
  await offlineRestart(page);
  await expect(page.getByText("מאזדה", { exact: false }).first()).toBeVisible({ timeout: 20_000 });

  await fillForm(page, { odometer: 120_000, liters: 35, price: 7.2 });
  await page.getByTestId("open-account").click();
  await page.getByTestId("settings-category-data").click();
  await expect(page.getByTestId("account-unsynced")).toBeVisible();
  await expect(page.getByTestId("account-unsynced-count")).toHaveText("1");
  expect(await outboxCount(page, uid)).toBe(1);
  expect(await listDocuments(fillups)).toHaveLength(0);

  await offlineRestart(page);
  await page.goto("/settings/unsynced");
  await expect(page.locator('[data-outbox-status="pending"]')).toHaveCount(1, { timeout: 20_000 });

  // Back online against the real rules: the queued write is delivered by the
  // SDK, acknowledged, and the outbox lets go of it. Exactly one record.
  await context.setOffline(false);
  const records = await waitForDocuments(fillups, 1);
  expect(records).toHaveLength(1);
  expect(records[0].data.odometer).toBe(120_000);
  expect(records[0].data.liters).toBe(35);

  await expect(page.locator("[data-outbox-op]")).toHaveCount(0, { timeout: 30_000 });
  await expect.poll(() => outboxCount(page, uid), { timeout: 20_000 }).toBe(0);
  await new Promise((resolve) => setTimeout(resolve, 1500));
  expect(await listDocuments(fillups)).toHaveLength(1);
});

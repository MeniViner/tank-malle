import { expect, test, type Page } from "@playwright/test";
import { signedInWithData } from "./helpers/app";
import { getDocument, listDocuments, seedFillups } from "./helpers/emulator";
import { finishFillupSave, setFillupEndState } from "./helpers/fillup";
import { journalOperations } from "./helpers/journal";

const markerId = "8ec48cf8-d63d-4143-94b0-46fc6caa5454";
const stationName = "תחנת העצירה שנשמרה";

async function openMarkedFillup(page: Page, scope: string, at: number) {
  // Exercise the same browser history state sent by the native draft list on the phone.
  await page.evaluate(state => {
    window.history.pushState({ usr: state, key: "parked-fixture", idx: 2 }, "", "/fillup/new?parked=1");
    window.dispatchEvent(new PopStateEvent("popstate", { state: window.history.state }));
  }, { scope, stop: { id: markerId, at, kind: "fillup", station: { name: stationName } } });
}

test("parked entry confirms the full odometer and shows measured consumption", async ({ page }) => {
  const { uid, vehicleId } = await signedInWithData(page, {
    vehicle: { make: "יונדאי", model: "i20" },
    fillups: [{ id: "start", date: new Date(Date.now() - 7 * 86_400_000), odometer: 146990, liters: 30 }],
  });
  await page.goto("/account/vehicle");
  await page.getByRole("button", { name: "רישום בעצירה" }).click();
  await page.getByRole("button", { name: "תדלוק חדש" }).click();
  await page.getByLabel("שלוש ספרות אחרונות במד המרחק").fill("220");
  await expect(page.getByTestId("fillup-odometer")).toHaveValue("");
  await page.getByRole("button", { name: /אישור 147,?220 ק״מ/ }).click();
  await expect(page.getByTestId("fillup-odometer")).toHaveValue(/147,?220/);
  await page.getByTestId("fillup-liters").fill("20");
  await page.getByTestId("fillup-price").fill("7.5");
  await setFillupEndState(page, "full");
  await page.getByTestId("fillup-save").click();
  await expect(page.getByTestId("fillup-saved-segment")).toContainText("11.5");
  await finishFillupSave(page);
  const path = `users/${uid}/vehicles/${vehicleId}/fillups`;
  await expect.poll(async () => (await listDocuments(path)).filter(f => f.data.odometer === 147220).length).toBe(1);
  await page.goto("/drive-stop");
  await page.getByRole("button", { name: "תזכורת חודשית ללחץ אוויר" }).click();
  await expect(page.getByRole("dialog")).toContainText("תזכורת");
});

test("a marked stop belongs to one vehicle and keeps its original station and durable record ID", async ({ page }) => {
  const { uid, vehicleId } = await signedInWithData(page);
  const at = Date.now() - 120_000;
  await openMarkedFillup(page, uid + "/other-vehicle", at);
  await expect(page.getByTestId("fillup-station")).not.toContainText(stationName);
  await page.goto("/drive-stop");
  await openMarkedFillup(page, uid + "/" + vehicleId, at);
  await expect(page.getByTestId("fillup-station")).toContainText(stationName);
  await page.getByTestId("fillup-odometer").fill("147220");
  await page.getByTestId("fillup-liters").fill("20");
  await page.getByTestId("fillup-price").fill("7.5");
  await setFillupEndState(page, "full");
  await page.getByTestId("fillup-save").click();
  await finishFillupSave(page);
  const path = `users/${uid}/vehicles/${vehicleId}/fillups`;
  await expect.poll(() => getDocument(path + "/stop-" + markerId)).toMatchObject({
    odometer: 147220,
    station: { name: stationName },
  });
  await page.goto("/drive-stop");
  await openMarkedFillup(page, uid + "/" + vehicleId, at);
  await expect(page.getByTestId("fillup-station")).toContainText(stationName);
  await page.getByTestId("fillup-odometer").fill("147221");
  await page.getByTestId("fillup-liters").fill("21");
  await page.getByTestId("fillup-price").fill("7.6");
  await setFillupEndState(page, "full");
  await page.getByTestId("fillup-save").click();
  await expect(page.getByText(/העצירה כבר נרשמה/).first()).toBeVisible();
  expect(await getDocument(path + "/stop-" + markerId)).toMatchObject({odometer:147220, liters:20});
  const records = await listDocuments(path);
  expect(records.map(r => r.id)).toEqual(["stop-" + markerId]);
});

test("an offline parked fill survives reopening and cannot overwrite another device's receipt", async ({page,context}) => {
  const {uid,vehicleId}=await signedInWithData(page);
  const at=Date.now()-120000, id="stop-"+markerId;
  const path=`users/${uid}/vehicles/${vehicleId}/fillups`;
  await openMarkedFillup(page,uid+"/"+vehicleId,at);
  await expect(page.getByTestId("fillup-station")).toContainText(stationName);
  await page.getByTestId("fillup-odometer").fill("147220");
  await page.getByTestId("fillup-liters").fill("20");
  await page.getByTestId("fillup-price").fill("7.5");
  await setFillupEndState(page,"full");
  await context.setOffline(true);
  try {
    await page.getByTestId("fillup-save").click();
    await expect(page.getByTestId("fillup-saved")).toBeVisible();
    await expect.poll(async ()=>(await journalOperations(page,uid)).find(row=>row.docId===id)?.payload?.liters).toBe(20);
    expect(await listDocuments(path)).toHaveLength(0);
    await seedFillups(uid,vehicleId,[{id,date:new Date(at),odometer:147220,liters:22,pricePerLiter:7.5,totalCost:165}]);
    await page.close();
  } finally { await context.setOffline(false); }
  const reopened=await context.newPage();
  await reopened.goto("/settings/unsynced");
  const status=async ()=>(await journalOperations(reopened,uid)).find(op=>op.docId===id)?.status;
  await expect.poll(status,{timeout:30000}).toMatch(/^(failed|conflict)$/);
  if (await status() === "failed") await reopened.getByRole("button",{name:"ניסיון חוזר",exact:true}).first().click();
  await expect.poll(status,{timeout:30000}).toBe("conflict");
  const held=(await journalOperations(reopened,uid)).find(op=>op.docId===id);
  expect(held?.payload).toMatchObject({liters:20,odometer:147220});
  expect(await getDocument(path+"/"+id)).toMatchObject({liters:22,totalCost:165});
  expect(await listDocuments(path)).toHaveLength(1);
});

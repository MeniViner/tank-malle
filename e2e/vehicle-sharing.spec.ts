import { expect, test } from "@playwright/test";
import { ALICE, BOB, completeGooglePopup, signedInWithData, signIn, uidOf } from "./helpers/app";
import { getDocument, listAccounts, listDocuments, seedFillups, seedVehicle, setActiveVehicle } from "./helpers/emulator";
import { typeFillup } from "./helpers/design-v2-fillup";
import { finishFillupSave } from "./helpers/fillup";

test("approved family member uses normal vehicle, journal and refuel screens on the owner's canonical data",async({page,browser,baseURL})=>{
  const owner=await signedInWithData(page,{account:ALICE,vehicle:{make:"יונדאי",model:"i20",tankLiters:50,tankLitersSource:"user"},
    fillups:[{id:"previous",date:new Date(Date.now()-86400000*7),odometer:100000,liters:35,pricePerLiter:7,totalCost:245}]});
  const guestContext=await browser.newContext({baseURL,locale:"he-IL",timezoneId:"Asia/Jerusalem",viewport:{width:430,height:900}});
  try{
    const guest=await guestContext.newPage();
    await signIn(guest,BOB);const guestUid=await uidOf(BOB);
    await expect.poll(async()=>Boolean((await getDocument("users/"+guestUid))?.settings)).toBeTruthy();
    // Deliberate same raw ID under different owner accounts.
    await seedVehicle(guestUid,"v1",{make:"מאזדה",model:"3"});
    await setActiveVehicle(guestUid,"v1");
    await seedFillups(guestUid,"v1",[{id:"private",date:new Date(Date.now()-86400000*2),odometer:50000,liters:25,pricePerLiter:7,totalCost:175}]);
    await page.goto("/shared-vehicles?vehicle=v1");
    await page.getByRole("button",{name:"יצירת קישור לשיתוף"}).click();
    const link=page.getByLabel("קישור להזמנה");
    await expect(link).toBeVisible();
    const token=new URL(await link.inputValue()).searchParams.get("invite");
    await guest.goto("/shared-vehicles?invite="+token);
    await guest.getByLabel("השם שיוצג לשותפים ולצד רשומות חדשות").fill("אבי");
    await guest.getByRole("button",{name:"בקשת גישה",exact:true}).click();
    await expect(guest.getByText(/בקשה ממתינה לאישור/)).toBeVisible();
    await expect(guest.getByRole("button",{name:"פתיחת רכב"})).toHaveCount(0);
    await page.getByRole("button",{name:"אישור",exact:true}).click();
    await guest.getByRole("button",{name:"פתיחת רכב",exact:true}).click();
    await expect(guest.getByTestId("home-shared-vehicle")).toBeVisible();
    await expect(guest.getByTestId("journal-entry-fillups/previous")).toBeVisible();
    await expect(guest.getByTestId("journal-entry-fillups/private")).toHaveCount(0);
    // Use the same normal fillup form, not a second sharing-specific form.
    await guest.goto("/fillup/new");
    await expect(guest.getByTestId("shared-fillup-online")).toBeVisible();
    await typeFillup(guest,{odometer:100300,liters:25,price:7,end:"full"});
    await guest.getByTestId("fillup-save").click();
    await finishFillupSave(guest);
    const collection="users/"+owner.uid+"/vehicles/v1/fillups";
    const authorCollection="users/"+owner.uid+"/vehicles/v1/recordAuthors";
    await expect.poll(async()=>(await listDocuments(collection)).length).toBe(2);
    const row=(await listDocuments(collection)).find(item=>item.id!=="previous")!;
    await expect.poll(async()=>(await listDocuments(authorCollection)).length).toBe(1);
    expect((await getDocument(authorCollection+"/fillups:"+row.id))?.displayName).toBe("אבי");
    expect((await listDocuments("users/"+guestUid+"/vehicles/v1/fillups")).length).toBe(1);
    await guest.goto("/history");
    await expect(guest.getByTestId("journal-entry-fillups/"+row.id)).toContainText("אבי");
    await guest.getByTestId("journal-entry-fillups/"+row.id).click();
    await guest.getByTestId("journal-entry-edit").click();
    await expect(guest.getByTestId("fillup-delete")).toHaveCount(0);
    await guest.getByTestId("fillup-odometer").fill("100310");
    await guest.getByTestId("fillup-save").click();
    await expect.poll(async()=>(await getDocument(collection+"/"+row.id))?.odometer).toBe(100310);
    await guest.goto("/fillup/"+row.id);
    await expect(guest.getByTestId("shared-fillup-online")).toBeVisible();
    await page.goto("/shared-vehicles?vehicle=v1");
    page.once("dialog",dialog=>dialog.accept());
    await page.getByRole("button",{name:"הסרה",exact:true}).click();
    await expect(page.getByText("הגישה הוסרה, ההיסטוריה נשמרה.")).toBeVisible();
    await expect(guest.getByText("הגישה לרכב המשותף אינה זמינה")).toBeVisible();
    await expect(guest.getByTestId("fillup-save")).toHaveCount(0);
    await guest.goto("/");
    await expect(guest.getByTestId("home-shared-vehicle")).toHaveCount(0);
    await expect(guest.getByTestId("journal-entry-fillups/private")).toBeVisible();
    await expect(guest.getByTestId("journal-entry-fillups/"+row.id)).toHaveCount(0);
    await page.goto("/history");
    await expect(page.getByTestId("journal-entry-fillups/"+row.id)).toContainText("אבי");
    // The former guest no longer has a grant, but account erasure must still
    // remove their creator identity from the owner's retained record.
    const canonicalBefore=await getDocument(collection+"/"+row.id);
    await guest.goto("/account/profile");
    await guest.getByTestId("account-delete").click();
    await guest.getByRole("button",{name:"המשך למחיקה",exact:true}).click();
    const popup=guest.waitForEvent("popup");
    await guest.getByRole("button",{name:"כן, מחקו הכול",exact:true}).click();
    await completeGooglePopup(await popup,BOB);
    await expect.poll(async()=>(await listAccounts()).some(account=>account.localId===guestUid),{timeout:30000}).toBe(false);
    expect(await getDocument("users/"+guestUid)).toBeNull();
    expect(await getDocument(collection+"/"+row.id)).toEqual(canonicalBefore);
    expect(await getDocument(authorCollection+"/fillups:"+row.id)).toMatchObject({authorUid:null,displayName:""});
    await expect(page.getByTestId("journal-entry-fillups/"+row.id)).toContainText("משתמש שנמחק");
    await expect(page.getByTestId("journal-entry-fillups/"+row.id)).not.toContainText("אבי");
  }finally{await guestContext.close();}
});

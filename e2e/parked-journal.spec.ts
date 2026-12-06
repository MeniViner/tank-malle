import {test,expect} from '@playwright/test';
import {ALICE,createVehicle,firstVehicleId,signIn,uidOf} from './helpers/app';
import {listDocuments,resetEmulators,seedFillups,setActiveVehicle} from './helpers/emulator';
import {finishFillupSave,setFillupEndState} from './helpers/fillup';

test('parked entry opens from Account, confirms the full odometer and shows real segment feedback',async({page})=>{
  await resetEmulators(); await signIn(page,ALICE);
  await createVehicle(page,{account:ALICE,make:'יונדאי',model:'i20'});
  const uid=await uidOf(ALICE), vehicle=await firstVehicleId(uid), now=Date.now();
  await seedFillups(uid,vehicle,[{id:'start',date:new Date(now-7*86400000),odometer:146990,liters:30}]);
  await setActiveVehicle(uid,vehicle);
  await page.goto('/account');
  await page.getByRole('button',{name:'רישום בעצירה'}).click();
  await page.getByRole('button',{name:'תדלוק חדש'}).click();
  await page.getByLabel('שלוש ספרות אחרונות במד המרחק').fill('220');
  await expect(page.getByTestId('fillup-odometer')).toHaveValue('');
  await page.getByRole('button',{name:/אישור 147,?220 ק״מ/}).click();
  await expect(page.getByTestId('fillup-odometer')).toHaveValue(/147,?220/);
  await page.getByTestId('fillup-liters').fill('20');
  await page.getByTestId('fillup-price').fill('7.5');
  await setFillupEndState(page,'full');
  await page.getByTestId('fillup-save').click();
  await expect(page.getByTestId('fillup-saved-segment')).toContainText('11.5');
  await finishFillupSave(page);
  await expect.poll(async()=>(await listDocuments(`users/${uid}/vehicles/${vehicle}/fillups`)).filter(f=>f.data.odometer===147220).length).toBe(1);
  await page.goto('/drive-stop');
  await page.getByRole('button',{name:'תזכורת חודשית ללחץ אוויר'}).click();
  await expect(page.getByRole('dialog')).toContainText('תזכורת');
});

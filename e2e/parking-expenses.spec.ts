import { test, expect, type Locator } from '@playwright/test';
import { DEFAULT_ACCENT, findAccent } from '../src/lib/accents';
import { homeAppearance, homeFixture } from './helpers/design-v2-home';
import { composeParkingNotes } from '../src/lib/maintenance/parking';
import { AUTH_HOST, getDocument, listDocuments, resetEmulators, seedVehicle, setActiveVehicle, setDocument } from './helpers/emulator';
// Read the rendered positions after the group transform. SVG path names
// describe their starting positions only.
async function expectArrowColors(swap: Locator, upper: string, lower: string) {
  await expect.poll(() => swap.locator('path').evaluateAll(paths => paths
    .map(path => ({ top: path.getBoundingClientRect().top, fill: getComputedStyle(path).fill }))
    .sort((a,b) => a.top - b.top)
    .map(path => path.fill))).toEqual([upper, lower]);
}

test.use({viewport:{width:390,height:844},colorScheme:'dark',isMobile:true,hasTouch:true});
test('parking shares the refuel position, saves in the ledger and suggests previous places', async({page},testInfo)=>{
  test.setTimeout(120000);
  // The feature is independent of the Google popup; exercise the supported
  // real password flow with a fake account in the local emulator.
  await resetEmulators();
  const email='parking@example.test',password='Parking-test-local-123!';
  const account=await fetch(`${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=local-test`,{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password,returnSecureToken:true}),
  });
  expect(account.ok).toBe(true);
  const {localId:uid}=await account.json() as {localId:string};
  await page.goto('/');
  const skip=page.getByRole('button',{name:'דלג',exact:true});
  await expect(async()=>expect((await skip.count())+(await page.getByTestId('signin').count())).toBeGreaterThan(0)).toPass();
  if(await skip.count())await skip.click();
  await page.getByTestId('signin-email-toggle').click();
  await page.getByTestId('signin-consent').check();
  await page.getByLabel('אימייל',{exact:true}).fill(email);
  await page.getByLabel('סיסמה',{exact:true}).fill(password);
  await page.getByTestId('signin-email-submit').click();
  await expect(page.getByTestId('signin')).toHaveCount(0);
  await expect.poll(async()=> (await getDocument(`users/${uid}`))?.settings).toBeTruthy();
  await seedVehicle(uid,'v1',{make:'יונדאי',model:'i20',year:2012,tankLiters:45,tankLitersSource:'user'});
  await setActiveVehicle(uid,'v1');
  const path=`users/${uid}/vehicles/v1/vehicleExpenses`;
  await setDocument(path+'/known',{schemaVersion:1,version:1,title:'חניה',category:'parking',day:'2026-12-01',costAgorot:1200,notes:composeParkingNotes('', 'אשקלון', 'מרכז')});
  for (const [id,lot] of [['a','חניון מרכז התחבורה הדרומי'],['b','חניה ליד מרכז התרבות'],['c','חניון תחנת הרכבת בצפון']] as const) {
    await setDocument(`${path}/historic-${id}`,{schemaVersion:1,version:1,title:'חניה',category:'parking',day:'2026-12-01',costAgorot:1200,notes:composeParkingNotes('', 'אשקלון', lot)});
  }
  await page.goto('/');
  const parking=page.getByTestId('parking-fab'),refuel=page.getByTestId('refuel-fab');
  await expect(refuel).toBeVisible();
  const f=(await refuel.boundingBox())!;
  expect(f.width).toBe(72);expect(f.height).toBe(72);
  const switcher=page.getByTestId('entry-switcher');
  const dots=switcher.getByTestId('entry-dots');
  const swap=switcher.getByTestId('entry-swap');
  const checkPager=async()=>{
    await expect(dots.getByRole('button')).toHaveCount(2);
    await expect(swap).toHaveCount(1);
    await expect(swap.locator('svg')).toHaveCount(1);
    const dotRow=(await dots.boundingBox())!, swapRow=(await swap.boundingBox())!;
    const nav=(await page.getByTestId('tab-bar').boundingBox())!;
    const face=(await switcher.locator('button.tm-refuel-fab').boundingBox())!;
    const center=(box:{x:number;width:number})=>box.x+box.width/2;
    for(const box of [face,dotRow,swapRow]) expect(Math.abs(center(box)-center(nav))).toBeLessThan(.2);
    expect(swapRow.y).toBeGreaterThanOrEqual(dotRow.y+dotRow.height);
    expect(swapRow.height).toBeGreaterThanOrEqual(24);
    const icon=(await swap.locator('svg').boundingBox())!;
    expect(icon.width).toBe(20);expect(icon.height).toBe(14);
    expect(Math.abs(center(icon)-center(nav))).toBeLessThan(.2);
    expect((swapRow.y+swapRow.height/2)-(icon.y+icon.height/2)).toBeCloseTo(3.25,1);
    expect(icon.y).toBeGreaterThan(dotRow.y+dotRow.height);
    expect(icon.y+icon.height).toBeLessThan(page.viewportSize()!.height);
    await expect(switcher.locator('button.tm-refuel-fab .tm-entry-face > svg')).toHaveCount(2);
  };
  await checkPager();
  await swap.tap();
  await expect(parking).toBeVisible();
  await swap.tap();
  await expect(refuel).toBeVisible();
  await page.screenshot({path:testInfo.outputPath('refuel-home.png'),animations:'disabled'});
  for(const [width,height] of [[320,680],[360,690]]) {
    await page.setViewportSize({width,height});
    await checkPager();
    await page.screenshot({path:testInfo.outputPath(`refuel-home-${width}.png`),animations:'disabled'});
  }
  await page.setViewportSize({width:320,height:680});
  const dragStart=(await refuel.boundingBox())!;
  const touch = await page.context().newCDPSession(page);
  await expectArrowColors(swap, 'rgb(230, 180, 23)', 'rgb(17, 17, 17)');
  await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:dragStart.x+57,y:dragStart.y+31}]});
  await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:dragStart.x+18,y:dragStart.y+33}]});
  await expect(switcher).toHaveAttribute('data-dragging','true');
  await expect(refuel).toHaveCSS('border-top-width','0px'); // The action target is not a painted frame.
  await expect(refuel).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
  await expect(refuel.locator('.tm-entry-deck')).toHaveCSS('overflow','visible');
  const faces = await switcher.locator('.tm-entry-face').evaluateAll(nodes=>nodes.map(node=>{
    const {x,y,right}=node.getBoundingClientRect(); const css=getComputedStyle(node);
    return {x,y,right,text:node.textContent,border:css.borderTopWidth,shadow:css.boxShadow,z:Number(css.zIndex)};
  }));
  expect(faces[0].x).toBeLessThan(dragStart.x);
  expect(faces[1].x).toBeGreaterThan(dragStart.x);
  expect(faces[1].right).toBeGreaterThan(dragStart.x+dragStart.width);
  expect(faces[1].y).toBeGreaterThan(faces[0].y);
  expect(faces[1].z).toBeLessThan(faces[0].z);
  for(const face of faces){expect(face.border).toBe('2px');expect(face.shadow).not.toBe('none');}
  expect(faces.map(face=>face.text)).toEqual(['תדלקתי','חניתי']);
  await expect(swap.locator('g')).not.toHaveCSS('transform','matrix(1, 0, 0, 1, 0, 0)');
  await page.screenshot({path:testInfo.outputPath('entry-switcher-swipe-320.png')});
  await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await page.setViewportSize({width:390,height:844});
  await expect(parking).toBeVisible();
  await expect.poll(()=>parking.boundingBox()).toEqual(f);
  await expectArrowColors(swap, 'rgb(17, 17, 17)', 'rgb(230, 180, 23)');
  await expect(page.getByRole('button',{name:'הצגת חניתי'})).toHaveAttribute('aria-pressed','true');
  await checkPager();
  for(const [width,height] of [[320,680],[360,690]]) {
    await page.setViewportSize({width,height});
    await checkPager();
    await page.screenshot({path:testInfo.outputPath(`parking-home-${width}.png`),animations:'disabled'});
  }
  await page.setViewportSize({width:390,height:844});
  await expect(swap).toHaveAccessibleName('מעבר לתדלקתי');
  await swap.click();
  await expect(refuel).toBeVisible();
  await expect(swap).toHaveAccessibleName('מעבר לחניתי');
  await swap.focus();
  await swap.press('Enter');
  await expect(parking).toBeVisible();
  await page.context().setGeolocation({latitude:31.669835,longitude:34.570686,accuracy:5});
  await page.context().grantPermissions(['geolocation']);
  await parking.click();
  await expect(page.getByTestId('care-entry')).toHaveAttribute('data-collection','vehicleExpenses');
  await expect(page.getByTestId('care-cost')).toBeVisible();
  await expect(page.getByTestId('care-cost')).toHaveValue('0');
  await expect(page.getByTestId('parking-city')).toHaveValue('אשקלון');
  await expect(page.getByTestId('parking-place')).toHaveValue('חניה מכללת אשקלון');
  await expect(page.getByTestId('parking-time')).toBeVisible();
  await expect(page.getByTestId('parking-short-date')).toHaveText(/^\d{2}\/\d{2}\/\d{2}$/);
  const dateBox=(await page.getByTestId('parking-date-control').boundingBox())!;
  const timeBox=(await page.getByTestId('parking-time').boundingBox())!;
  expect(Math.abs(dateBox.width-timeBox.width)).toBeLessThan(1);
  for (const id of ['parking-date-control','parking-time']) {
    const control=page.getByTestId(id), box=(await control.boundingBox())!;
    const icon=(await control.locator('.care-parking-temporal-icon').boundingBox())!;
    expect(icon.x).toBeGreaterThan(box.x+box.width/2);
  }
  await page.getByTestId('care-day').fill('2026-12-17');
  await expect(page.getByTestId('parking-short-date')).toHaveText('17/12/26');
  await page.getByTestId('parking-time').click();
  await page.getByLabel('שעות',{exact:true}).selectOption('15');
  await page.getByLabel('דקות',{exact:true}).selectOption('45');
  await page.getByRole('button',{name:'בחירת שעה',exact:true}).click();
  await expect(page.getByTestId('parking-time')).toHaveText('15:45');
  await expect(page.getByTestId('parking-reminder-enable')).toBeInViewport();
  await expect(page.getByTestId('care-save')).toBeInViewport();
  await expect(page.getByTestId('care-notes')).not.toBeVisible();
  await expect(page.getByTestId('parking-location-feedback')).toHaveCSS('font-size','11px');
  await page.getByTestId('parking-place').fill('');
  const history=page.getByTestId('parking-suggestions'), row=page.getByTestId('parking-history-row');
  const disclosure=history.locator('summary');
  await expect(row).not.toBeVisible();
  await page.setViewportSize({width:360,height:760});
  await page.screenshot({path:testInfo.outputPath('parking-history-collapsed.png'),animations:'disabled'});
  await disclosure.click();
  await expect(row).toBeVisible();
  expect(await row.evaluate(element=>element.scrollWidth>element.clientWidth)).toBe(true);
  await page.screenshot({path:testInfo.outputPath('parking-history-open.png'),animations:'disabled'});
  await row.getByRole('button',{name:/^מרכז · אשקלון$/}).click();
  await disclosure.click();
  await expect(row).not.toBeVisible();
  await page.setViewportSize({width:390,height:844});
  await expect(page.getByTestId('parking-city')).toHaveValue('אשקלון');
  await expect(page.getByTestId('parking-place')).toHaveValue('מרכז');
  await page.screenshot({path:testInfo.outputPath('parking-form.png'),animations:'disabled'});
  for (const [width,height] of [[360,760],[320,680]]) {
    await page.setViewportSize({width,height});
    const header=page.getByTestId('parking-form-header');
    await expect(header.getByTestId('care-back')).toHaveCount(0);
    await expect(header.getByRole('heading',{name:'חניתי'})).toBeInViewport();
    await expect(header.getByRole('button',{name:'ייבוא או סריקת קבלת חניה'})).toBeInViewport();
    await expect(page.getByTestId('parking-reminder-enable')).toBeInViewport({ratio:1});
    await expect(page.getByText('הערות ועוד פרטים',{exact:true})).toBeInViewport({ratio:1});
    await expect(page.getByTestId('care-save')).toBeInViewport({ratio:1});
    await page.screenshot({path:testInfo.outputPath(`parking-form-${width}.png`),animations:'disabled'});
  }
  await page.setViewportSize({width:390,height:844});
  await page.getByTestId('parking-receipt-open').click();
  const image=await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=1100;c.height=380;
    const ctx=c.getContext('2d')!;ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);
    ctx.fillStyle='#000';ctx.font='44px sans-serif';
    ['Parking receipt','Total paid: 24.50','City: Jerusalem','Parking lot: Central'].forEach((line,index)=>ctx.fillText(line,25,65+index*70));
    return c.toDataURL('image/png').split(',')[1];
  });
  await page.getByLabel('בחירת תמונה',{exact:true}).setInputFiles({name:'receipt.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')});
  await expect(page.getByTestId('parking-receipt-apply')).toBeVisible({timeout:65000});
  await expect(page.getByLabel('סכום ששולם',{exact:true})).toHaveValue('24.5');
  await page.getByTestId('parking-receipt-apply').click();
  await expect(page.getByTestId('care-cost')).toHaveValue('24.5');
  await expect(page.getByTestId('parking-city')).toHaveValue('Jerusalem');
  await page.getByTestId('parking-reminder-enable').click();
  const reminder=page.getByTestId('parking-reminder-sheet');
  await expect(reminder).toBeVisible();
  await page.screenshot({path:testInfo.outputPath('parking-reminder-timer.png'),animations:'disabled'});
  await reminder.getByRole('button',{name:'שעה נבחרת'}).click();
  await reminder.getByLabel('שעת התזכורת').fill('23:45');
  await expect(reminder.getByText('מועד התזכורת:',{exact:false})).toBeVisible();
  await page.screenshot({path:testInfo.outputPath('parking-reminder-clock.png'),animations:'disabled'});
  await reminder.getByTestId('parking-reminder-set').click();
  await expect(reminder.getByTestId('parking-reminder-saved')).toBeVisible();
  await reminder.getByTestId('parking-reminder-edit').click();
  await expect(reminder.getByTestId('parking-reminder-set')).toHaveText('שמירת המועד החדש');
  await reminder.getByRole('button',{name:'חזרה',exact:true}).click();
  await expect(reminder.getByTestId('parking-reminder-saved')).toBeVisible();
  await reminder.getByRole('button',{name:'ביטול באתר',exact:true}).click();
  await expect(reminder.getByTestId('parking-reminder-saved')).toHaveCount(0);
  await reminder.getByRole('button',{name:'טיימר',exact:true}).click();
  await page.clock.install();
  await reminder.getByLabel('תוך כמה דקות').fill('1');
  await reminder.getByTestId('parking-reminder-set').click();
  await expect(reminder.getByTestId('parking-reminder-saved')).toBeVisible();
  await expect(reminder.getByTestId('parking-reminder-edit')).toBeInViewport();
  await expect(reminder.getByLabel('תוך כמה דקות')).toHaveCount(0);
  await expect(reminder.getByText('פתחו את הקובץ ושמרו ביומן עם התראה.')).toHaveCount(0);
  const calendar=reminder.getByRole('button',{name:'הוספה ליומן הטלפון'});
  await page.setViewportSize({width:360,height:690});
  await expect(calendar).toBeInViewport({ratio:1});
  await page.screenshot({path:testInfo.outputPath('parking-reminder-saved-360.png'),animations:'disabled'});
  await page.setViewportSize({width:320,height:610});
  await expect(calendar).toBeInViewport({ratio:1});
  await expect(reminder.getByRole('button',{name:'ביטול באתר'})).toBeInViewport({ratio:1});
  expect(await calendar.evaluate(node=>node.scrollWidth>node.clientWidth)).toBe(false);
  await page.screenshot({path:testInfo.outputPath('parking-reminder-saved-320.png'),animations:'disabled'});
  const downloaded=page.waitForEvent('download');
  await reminder.getByRole('button',{name:'הוספה ליומן הטלפון'}).click();
  expect((await downloaded).suggestedFilename()).toMatch(/\.ics$/);
  await expect(reminder.getByText('פתחו את הקובץ ושמרו ביומן עם התראה.')).toBeVisible();
  await expect(reminder.getByRole('button',{name:'הורדה חוזרת'})).toBeInViewport({ratio:1});
  await expect(reminder.getByTestId('parking-reminder-edit')).toBeInViewport();
  await page.screenshot({path:testInfo.outputPath('parking-reminder-export-320.png'),animations:'disabled'});
  await page.setViewportSize({width:360,height:690});
  await page.screenshot({path:testInfo.outputPath('parking-reminder-export-360.png'),animations:'disabled'});
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('dialog',{name:'תזכורת לסיום חניה'}).getByRole('button',{name:'סגירה',exact:true}).click();
  await page.getByTestId('care-save').click();
  await expect(page.getByTestId('care-entry')).toHaveCount(0);
  await page.clock.fastForward(61_000);
  await expect(page.getByTestId('parking-reminder-due')).toBeVisible();
  await page.getByRole('button',{name:'הבנתי',exact:true}).click();

  await expect.poll(async()=>JSON.stringify(await listDocuments(path))).toContain('2450');
  await expect.poll(async()=>JSON.stringify(await listDocuments(path))).toContain('15:45');
  await expect.poll(async()=>JSON.stringify(await listDocuments(path))).toContain('2026-12-17');
  await page.goto('/stats?tab=spend&period=all');
  await expect(page.getByTestId('parking-by-city')).toContainText('Jerusalem');
  await expect(page.getByTestId('parking-by-place')).toContainText('Central');
  await expect(page.getByTestId('parking-by-month')).toBeVisible();
  await page.goto('/');
  await page.getByRole('button',{name:'הצגת תדלקתי'}).click();
  await refuel.click();
  await expect(page).toHaveURL(/\/fillup\/new/);

});


test('full-frame switcher arrows follow the selected primary color in both themes', async ({page},testInfo)=>{
  const {uid}=await homeFixture(page);
  await page.setViewportSize({width:320,height:680});
  const switcher=page.getByTestId('entry-switcher');
  const swap=page.getByTestId('entry-swap');
  const top=swap.locator('.tm-entry-arrow-top'),bottom=swap.locator('.tm-entry-arrow-bottom');
  const rgb=(hex:string)=>`rgb(${hex.slice(1).match(/../g)!.map(part=>Number.parseInt(part,16)).join(', ')})`;
  for(const theme of ['light','dark'] as const){
    for(const palette of [DEFAULT_ACCENT, findAccent('mint')!]){
      await homeAppearance(page,uid,theme,palette.id as 'plate'|'mint');
      const accent=rgb(palette[theme]), neutral=rgb(theme==='dark'?palette.contrastDark:palette.contrastLight);
      await expect(switcher).toHaveAttribute('data-selected','refuel');
      await expectArrowColors(swap,accent,neutral);
      const edge=theme==='dark'?'rgb(138, 131, 118)':'rgb(110, 104, 91)';
      await expect(top).toHaveCSS('stroke',edge);
      await expect(bottom).toHaveCSS('stroke',edge);
      await page.screenshot({path:testInfo.outputPath(`whole-swipe-${theme}-${palette.id}-320.png`),animations:'disabled'});
      await swap.click();
      await expect(switcher).toHaveAttribute('data-selected','parking');
      await expectArrowColors(swap,neutral,accent);
      await swap.click();
      await expect(switcher).toHaveAttribute('data-selected','refuel');
      await expectArrowColors(swap,accent,neutral);
    }
  }
});

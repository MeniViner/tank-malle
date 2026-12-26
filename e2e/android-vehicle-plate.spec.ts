import { expect, test } from '@playwright/test';
import { signedInWithData } from './helpers/app';
import { getDocument, setDocument } from './helpers/emulator';

for (const platform of ['Web', 'Android']) test(platform + ' vehicle plate shrinks into the header, reverses and keeps management tappable', async ({page}) => {
  await page.setViewportSize({width: 390, height: 760});
  const { uid, vehicleId } = await signedInWithData(page);
  const path = `users/${uid}/vehicles/${vehicleId}`;
  const vehicle = await getDocument(path);
  await setDocument(path, { ...vehicle, plateNumber: '12345678', nickname: 'שמש' });

  if (platform === 'Android') {
    // Use the actual app route and emulator, without starting native background work.
    await page.route(url => url.pathname === '/src/lib/native/platform.ts', route =>
      route.fulfill({contentType: 'application/javascript', body: 'export const nativeBuild = true; export const androidBuild = true; export const pinnedHeaders = true;'}));
    await page.route(url => url.pathname === '/src/components/NativeShell.tsx', route =>
      route.fulfill({contentType: 'application/javascript', body: 'export default function NativeShell() { return null; }'}));
  }
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setSafeAreaInsetsOverride', {insets: {top: 26}});
  await page.goto('/vehicle');
  const header = page.locator('.vehicle-sticky-header');
  const plate = header.locator('.tm-plate-xl');
  const name = header.locator('.tm-home-car-name');
  const manage = header.getByRole('link', {name:'ניהול רכבים'});
  await expect(plate).toContainText('123-45-678');
  await expect(name).toHaveText('שמש');
  await page.evaluate(() => document.fonts.ready);
  const capture = async (state: string) => {
    const dir = process.env.VEHICLE_PLATE_EVIDENCE;
    if (dir && platform === 'Android') await page.screenshot({path: `${dir}/auto19-vehicle-${state}.png`, animations:'disabled'});
  };
  async function position(y: number) {
    await page.evaluate(top => new Promise<void>(done => {
      scrollTo({top, behavior:'instant'});
      requestAnimationFrame(() => requestAnimationFrame(() => done()));
    }), y);
    const row = (await header.boundingBox())!, box = (await plate.boundingBox())!;
    expect(row.height).toBe(60);
    expect(row.y).toBeCloseTo(26, 0);
    expect(await manage.evaluate(link => {
      const {x, y, width, height} = link.getBoundingClientRect();
      return link.contains(document.elementFromPoint(x + width / 2, y + height / 2));
    })).toBe(true);
    expect(await plate.locator('.tm-plate-number').evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
    return box;
  }
  const top = await position(0);
  expect(top.width).toBeGreaterThan(300);
  await capture('top');
  const middle = await position(32);
  expect(middle.y).toBeLessThan(top.y);
  expect(middle.width).toBeLessThan(top.width);
  await capture('mid');
  const end = await position(214);
  expect(end.width).toBeLessThan(middle.width);
  expect(end.width).toBeCloseTo(102, 0);
  await capture('end');
  expect(await position(10000)).toEqual(end);
  expect(await position(0)).toEqual(top);

  const longName = 'רכב משפחתי עם כינוי ארוך במיוחד';
  await setDocument(path, { ...vehicle, plateNumber: '7654321', nickname: longName });
  await expect(name).toHaveText(longName);
  await expect(plate).toContainText('76-543-21');
  await page.setViewportSize({width: 320, height: 580});
  await page.emulateMedia({reducedMotion:'reduce'});
  const compact = await position(32);
  expect(compact.width).toBe(end.width);
  const label = (await name.boundingBox())!, button = (await manage.boundingBox())!;
  expect(button.x + button.width).toBeLessThan(label.x);
  expect(label.x + label.width).toBeLessThan(compact.x);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await setDocument(path, { ...vehicle, nickname: 'בלי לוחית' });
  await expect(plate).toHaveCount(0);
  await expect(name).toHaveText('בלי לוחית');
  await manage.click();
  await expect(page).toHaveURL(/\/settings\/vehicles$/);
});

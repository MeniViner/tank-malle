import { expect, test } from '@playwright/test';
import { signedInWithData } from './helpers/app';
import { getDocument, setDocument } from './helpers/emulator';

const output = process.env.SETTINGS_EVIDENCE_DIR;
const pages = ['hub','profile','display','vehicle','notifications','data','privacy','about'] as const;

test('narrow settings evidence in both themes from the running app', async ({page}) => {
  test.skip(!output,'Set SETTINGS_EVIDENCE_DIR to capture the app');
  test.setTimeout(70_000);
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.setViewportSize({width:320,height:844});
  const {uid} = await signedInWithData(page,{regulatedPrice:7.21});
  const profile = `users/${uid}`;
  for(const [theme,width] of [['light',320],['dark',390]] as const) {
    await page.setViewportSize({width,height:844});
    const current = await getDocument(profile);
    await setDocument(profile,{...current,settings:{...current?.settings as object,theme}});
    for(const id of pages) {
      await page.goto(id === 'hub' ? '/account' : `/account/${id}`);
      await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
      const scene = page.getByTestId('settings-scene');
      await expect(scene.getByRole('heading',{level:1})).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      const metrics = await scene.evaluate((node) => ({ width:document.documentElement.scrollWidth, height:node.scrollHeight, background:getComputedStyle(node).backgroundColor, panel:getComputedStyle(node.querySelector('.tm-group,.settings-category-group')!).backgroundColor }));
      expect(metrics.width,`${theme}/${id}`).toBe(width);
      expect(metrics.height,`${theme}/${id} exceeds 1.5 screens`).toBeLessThan(1266);
      expect(metrics.background).not.toMatch(/rgba\(|transparent/);
      expect(metrics.panel).not.toMatch(/rgba\(|transparent/);
      await page.screenshot({path:`${output}/tank-settings-${theme}-${width}-${id}.png`,fullPage:true,animations:'disabled'});
    }
  }
});

import { expect, test } from '@playwright/test';
import { signedInWithData } from './helpers/app';
import { HOME_CAR } from './helpers/design-v2-home';
test('narrow Home keeps unknown metrics distinct from real amounts and the two facts still open their routes',async ({page},testInfo)=>{
  await signedInWithData(page,{vehicle:HOME_CAR,regulatedPrice:7.61});
  await page.setViewportSize({width:320,height:680});
  const facts=page.getByTestId('home-facts');
  const distance=page.getByTestId('home-km-day'), fuel=page.getByTestId('home-fuel-month'), price=page.getByTestId('home-fuel-price');
  await expect(facts.locator(':scope > button')).toHaveCount(3);
  for(const unknown of [distance,fuel]){
    await expect(unknown.locator('.fv .n')).toHaveText('—');
    await expect(unknown.locator('.fv > u')).toHaveCount(0);
    await expect(unknown.locator('.fv')).not.toHaveAttribute('data-value-length');
  }
  await expect(price.locator('.fv .n')).toHaveText('7.61');
  await expect(price.locator('.fv > u')).toHaveText('₪ לליטר');
  await expect(price.locator('.fv')).toHaveAttribute('data-value-length','4');
  await page.screenshot({ path: testInfo.outputPath('restored-home-320.png'), animations: 'disabled' });
  await price.click();
  await expect(page.getByTestId('price-sheet')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(price).toBeFocused();
  await fuel.click();
  await expect(page).toHaveURL(/\/stats\?tab=spend/);
});

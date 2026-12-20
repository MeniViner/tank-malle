import { expect, test } from '@playwright/test';
import { AUTH_HOST, resetEmulators } from './helpers/emulator';
test('dashboard sign-in keeps email validation, rejects bad credentials and clears the password', async ({page})=>{
  await resetEmulators();
  const email='web-release-fixture@example.test', password='EmulatorOnly-123!';
  const result=await fetch(`${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=local-test`,{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password,returnSecureToken:true}),
  });
  expect(result.ok).toBe(true);
  await page.addInitScript(()=>localStorage.setItem('tm.onboarded','1'));
  await page.goto('/');
  await expect(page.getByTestId('signin-heading')).toBeVisible();
  await expect(page.getByTestId('signin-consent')).not.toBeChecked();
  const toggle=page.getByTestId('signin-email-toggle'),submit=page.getByTestId('signin-email-submit');
  const passwordField=page.getByLabel('סיסמה',{exact:true});
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded','true');
  await submit.click();
  await expect(page.getByTestId('signin-consent-error')).toBeVisible();
  await page.getByTestId('signin-consent').check();
  await submit.click();
  await expect(page.getByText('יש להזין אימייל וסיסמה.')).toBeVisible();
  await page.getByLabel('אימייל',{exact:true}).fill(email);
  await passwordField.fill('EmulatorOnly-incorrect');
  await submit.click();
  await expect(page.getByTestId('signin-auth-error')).toBeVisible();
  await expect(passwordField).toHaveValue('');
  await toggle.click();
  await expect(passwordField).toHaveCount(0);
  await toggle.click();
  await expect(passwordField).toHaveValue('');
  await passwordField.fill(password);
  await submit.click();
  await expect(page.getByTestId('vehicle-wizard')).toBeVisible();
});

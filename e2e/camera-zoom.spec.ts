import { expect, test } from '@playwright/test';
import { signedInWithData } from './helpers/app';

test('camera zoom crops the scanned pixels with the preview and closes its stream', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Canvas captureStream fixture; physical Android/iPhone cameras are not tested here.');
  await page.setViewportSize({ width: 320, height: 568 });
  await signedInWithData(page, { fillups: [] });
  await page.goto('/fillup/new');
  await page.getByTestId('fillup-camera').click();
  await page.evaluate(() => {
    const fixture = window as typeof window & {
      __zoomPixels?: number[][];
      __zoomStream?: MediaStream;
    };
    fixture.__zoomPixels = [];
    // Keep recognition pending/unreadable so a detected value cannot close the UI.
    window.Worker = class {
      onmessage: ((event: MessageEvent) => void) | null = null;
      onerror = null;
      postMessage(message: { data: Uint8ClampedArray }) {
        fixture.__zoomPixels!.push(Array.from(message.data.slice(0, 3)));
        setTimeout(() => this.onmessage?.({ data: { status: 'unreadable' } } as MessageEvent), 0);
      }
      terminate() { this.onmessage = null; }
    } as unknown as typeof Worker;
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { configurable: true, value: async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1024; canvas.height = 768;
      const context = canvas.getContext('2d')!;
      const draw = () => {
        context.fillStyle = '#ff0000'; context.fillRect(0, 0, 1024, 768);
        context.fillStyle = '#0000ff'; context.fillRect(256, 192, 512, 384);
      };
      draw();
      const stream = canvas.captureStream(10);
      fixture.__zoomStream = stream;
      const timer = setInterval(() => { if (stream.active) draw(); else clearInterval(timer); }, 80);
      return stream;
    } });
  });
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'פתיחת מצלמה', exact: true }).click();
  const slider = dialog.getByRole('slider', { name: 'זום דיגיטלי', exact: true });
  await expect(slider).toBeVisible();
  await expect(slider).toHaveAttribute('min', '1');
  await expect(slider).toHaveAttribute('max', '4');
  expect((await slider.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await expect.poll(() => page.evaluate(() => (window as any).__zoomPixels.some((rgb: number[]) => rgb[0] > 240 && rgb[2] < 15))).toBe(true);
  expect(await dialog.locator('.tm-sheet-body').evaluate(el => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth)).toBe(true);
  await dialog.getByRole('button', { name: 'הגדלה פי 2' }).click();
  await expect(slider).toHaveValue('2');
  await expect(dialog.getByRole('button', { name: 'הגדלה פי 2' })).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByRole('button', { name: 'הגדלה פי 1' }).click();
  await expect(slider).toHaveValue('1');
  await slider.focus();
  await page.keyboard.press('Home');
  for (let step = 0; step < 10; step++) await page.keyboard.press('ArrowRight');
  await expect(slider).toHaveValue('2');
  await expect(dialog.locator('.scan-camera-frame')).toHaveCSS('transform', 'matrix(2, 0, 0, 2, 0, 0)');
  await expect.poll(() => page.evaluate(() => (window as any).__zoomPixels.some((rgb: number[]) => rgb[0] < 15 && rgb[2] > 240))).toBe(true);
  await slider.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(slider).toHaveValue('1.9');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.setViewportSize({ width: 568, height: 320 });
  expect(await dialog.locator('.tm-sheet-body').evaluate(el => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth)).toBe(true);
  await dialog.getByRole('button', { name: 'סגירת מצלמה', exact: true }).click();
  await expect(slider).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => (window as any).__zoomStream.getTracks().every((track: MediaStreamTrack) => track.readyState === 'ended'))).toBe(true);
});

test('manual entry opens the field for each scan step on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await signedInWithData(page, { fillups: [] });
  await page.goto('/fillup/new');
  const dialog = page.getByRole('dialog', { name: 'תדלוק בשני צילומים' });
  for (const field of ['fillup-total', 'fillup-odometer']) {
    await page.getByTestId('fillup-camera').click();
    if (field === 'fillup-odometer') await dialog.getByRole('button', { name: 'דילוג לקילומטראז׳' }).click();
    expect(await dialog.locator('.tm-sheet-body').evaluate(el => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth)).toBe(true);
    await dialog.getByRole('button', { name: 'מילוי ידני' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId(field)).toBeFocused();
  }
});

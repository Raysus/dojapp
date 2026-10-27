import { expect, test } from '@playwright/test';

for (const phone of [
  { name: 'Android', userAgent: 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36' },
  { name: 'iPhone', userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1' },
]) {
  test.describe(phone.name, () => {
    test.use({ viewport: { width: 390, height: 844 }, userAgent: phone.userAgent });
    test('offers web installation without requiring an APK or weakening phone protection', async ({ page, context }) => {
      await context.route('**/*', route => {
        const url = new URL(route.request().url());
        return url.origin === 'http://127.0.0.1:4173' ? route.continue() : route.abort();
      });
      await page.route('http://127.0.0.1:4173/api/**', route => route.fulfill({ status: 401, json: { message: 'Unauthenticated test' } }));
      await page.route('**/mobile-release.json', route => route.fulfill({ json: {
        version: '1.0.1', versionCode: 2, notes: '', apkPath: '/descargas/dojirapp.apk',
      } }));
      await page.route('**/descargas/dojirapp.apk', route => {
        expect(route.request().method()).toBe('HEAD');
        return route.fulfill({ status: 200, contentType: 'application/vnd.android.package-archive', body: '' });
      });
      await page.goto('/instalar');
      await expect(page.getByRole('heading', { name: 'Dojirapp en tu teléfono' })).toBeVisible();
      const welcome = page.getByRole('button', { name: 'Entendido', exact: true });
      if (await welcome.isVisible()) await welcome.click();
      const download = page.getByRole('link', { name: 'Descargar APK de Android' });
      if (phone.name === 'Android') {
        await expect(page.getByText('Instalar aplicación', { exact: true })).toBeVisible();
        await expect(page.getByText(/Mantén activadas las protecciones/)).toBeVisible();
        await expect(download).toBeHidden();
        await page.getByText('Instalación alternativa mediante APK', { exact: true }).click();
        await expect(download).toBeVisible();
        await expect(page.getByText(/podrías tener borradores sin enviar/)).toBeVisible();
      } else {
        await expect(page.getByText('Abre Safari', { exact: true })).toBeVisible();
        await expect(page.getByText(/Una APK de Android no se instala en iPhone/)).toBeVisible();
        await expect(download).toHaveCount(0);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
  });
}

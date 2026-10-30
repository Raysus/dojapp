import { createHash } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

async function checkMark(page: Page, selector: string) {
  const mark = page.locator(`${selector} svg image`).first();
  await expect(mark).toBeVisible();
  const src = await mark.getAttribute('href');
  expect(src).toMatch(/brand-mark.*\.svg/);
  const [actual, official] = await Promise.all([
    page.request.get(src!), page.request.get('/brand/mark.svg'),
  ]);
  expect(actual.ok() && official.ok()).toBe(true);
  const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
  expect(hash(await actual.body())).toBe(hash(await official.body()));
  expect(await mark.evaluate(async element => {
    const image = new Image();
    image.src = element.getAttribute('href')!;
    await image.decode();
    return image.naturalWidth > 0;
  })).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
}

for (const width of [320, 1280]) {
  test(`landing and login use the APK mark at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route('http://127.0.0.1:4173/api/**', async route => {
      if (new URL(route.request().url()).pathname === '/api/billing/plans') await route.fulfill({ json: [] });
      else await route.fulfill({ status: 404, json: { message: 'Optional data not included in public layout fixture' } });
    });
    for (const route of ['/', '/login']) {
      await page.goto(route);
      await checkMark(page, '.brandMark');
    }
  });
}
for (const role of ['ADMIN', 'PROFESSOR', 'STUDENT', 'GUARDIAN']) {
  test(`${role}: mobile header uses the official full-colour mark`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const payload = Buffer.from(JSON.stringify({ sub: 'brand-test', role, email: 'brand@example.test',
      exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url');
    await page.addInitScript(token => localStorage.setItem('token', token), `e30.${payload}.test`);
    await page.route('http://127.0.0.1:4173/api/**', async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/api/users/me') {
        await route.fulfill({ json: { id: 'brand-test', role, name: 'Perfil de prueba', email: 'brand@example.test',
          mustChangePassword: false, emailVerified: true, processorAgreementVersion: '2026-09-30',
          processorAgreementAcceptedAt: '2026-10-01' } });
      } else await route.fulfill({ status: 404, json: { message: 'Optional data not included in layout fixture' } });
    });
    const route = { ADMIN: '/admin', PROFESSOR: '/professor', STUDENT: '/student', GUARDIAN: '/familia' }[role];
    await page.goto(route!);
    await checkMark(page, '.mobileTopBar-mark');
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await checkMark(page, '.mobileTopBar-mark');
  });
}

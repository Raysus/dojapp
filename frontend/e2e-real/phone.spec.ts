import { expect, test } from '@playwright/test';
import { fixture, login, restrictToLocalNetwork } from './helpers';

test.beforeEach(async ({ context }) => restrictToLocalNetwork(context));

test('family document controls remain usable in a phone viewport', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('dojirapp.phoneInstall.dismissed', '1'));
  const f = fixture();
  await login(page, f.guardian);
  await page.goto(`/familia?hijo=${f.studentId}&dojo=${f.schools[0]}&ver=documentos`);
  await expect(page.getByRole('heading', { name: 'Documentos del alumno', exact: true })).toBeVisible();
  const requirement = page.getByRole('combobox', { name: 'Documento que deseas renovar', exact: true });
  await requirement.selectOption(f.requirementId);
  const expiry = page.getByLabel('Fecha de vencimiento', { exact: false });
  await expiry.fill('2099-12-31');
  await expiry.focus();
  await expect(expiry).toBeFocused();
  // Chromium can tab through the native date segments before leaving the field.
  for (let step = 0; step < 5; step += 1) {
    if (!(await expiry.evaluate(input => input === input.ownerDocument.activeElement))) break;
    await page.keyboard.press('Tab');
  }
  await expect(page.getByRole('button', { name: 'Adjuntar para revisión', exact: true })).toBeFocused();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('combobox', { name: 'En esta sección', exact: true }).selectOption({ label: 'Autorizaciones' });
  await expect(page.getByRole('button', { name: 'Autorizaciones de Alumno', exact: true })).toBeVisible();
});

import { expect, test, type Page } from '@playwright/test';

const school = '10000000-0000-4000-8000-000000000001';
const organization = { id: 'organization', name: 'Organización de karate' };
const profile = {
  id: 'teacher-profile', email: 'profile@example.test', name: 'Profesor de prueba', role: 'PROFESSOR',
  emailVerified: true, mustChangePassword: false,
  processorAgreementAcceptedAt: '2026-10-01', processorAgreementVersion: '2026-09-30',
};

function teacherToken() {
  const payload = { sub: profile.id, email: profile.email, role: profile.role, type: 'access', exp: Math.floor(Date.now() / 1000) + 3600 };
  return `e30.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.test`;
}

async function allowCookieChoice(page: Page) {
  const acknowledge = page.getByRole('button', { name: 'Entendido', exact: true });
  if (await acknowledge.isVisible()) await acknowledge.click();
}

test('organization representative explicitly chooses the audience for each publication', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(token => localStorage.setItem('token', token), teacherToken());
  const scopes: string[] = [];
  await page.route('http://127.0.0.1:4173/api/**', async route => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api/, '');
    let json: unknown = [];
    if (path === '/users/me') json = profile;
    else if (path === '/dojos/mine') json = [{ id: school, name: 'Escuela del representante', myRole: 'PROFESSOR', style: { name: 'Karate' } }];
    else if (path.endsWith('/content-options')) json = { organization };
    else if (path.endsWith('/contents') && route.request().method() === 'POST') {
      scopes.push(route.request().postDataJSON().scope);
      json = { id: 'material' };
    }
    await route.fulfill({ json });
  });
  await page.goto(`/professor/dojos/${school}/material`);
  await allowCookieChoice(page);
  const open = page.getByRole('button', { name: '+ Material' });
  await open.click();
  const audience = page.getByLabel('Dónde se publica');
  await audience.selectOption('ORGANIZATION');
  await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await open.click();
  await expect(audience).toHaveValue('DOJO');
  await page.getByLabel('Título', { exact: true }).fill('Material para compartir');
  await page.getByLabel('Texto (opcional)', { exact: true }).fill('Antes de entrenar, saluda.');
  await audience.selectOption('ORGANIZATION');
  await page.getByRole('button', { name: 'Publicar material' }).click();
  await expect(page.getByText('Material publicado.')).toBeVisible();
  expect(scopes).toEqual(['ORGANIZATION']);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('visitor compares plans and opens the sample school with a fictional session', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('http://127.0.0.1:4173/api/**', async route => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api/, '');
    let json: unknown = [];
    if (path === '/billing/plans') json = [{ id: 'base', name: 'Hajime', slug: 'hajime', priceCents: 0, currency: 'CLP', maxActiveStudents: 15, requiresQuote: false }];
    else if (path === '/demo/session') {
      expect(route.request().postDataJSON()).toMatchObject({ role: 'profesor', email: 'visitor@example.test', privacyOk: true, contactOk: false });
      json = { access_token: teacherToken() };
    } else if (path === '/users/me') json = profile;
    else if (path === '/dojos/mine') json = [{ id: school, name: 'Escuela de ejemplo QA', myRole: 'PROFESSOR', style: { name: 'Karate' } }];
    await route.fulfill({ json });
  });
  await page.goto('/');
  await allowCookieChoice(page);
  await page.getByRole('link', { name: 'Comparar los planes en detalle', exact: false }).click();
  await expect(page).toHaveURL(/\/planes$/);
  await expect(page.getByText('Hajime', { exact: true }).first()).toBeVisible();
  await page.goBack();
  await page.getByRole('button', { name: 'Conocer la app' }).click();
  const demo = page.getByRole('dialog', { name: 'Escuela de ejemplo' });
  const enter = demo.getByRole('button', { name: /Entrar como profesor/ });
  await expect(enter).toBeDisabled();
  await demo.getByLabel('Nombre', { exact: true }).fill('Visitante de prueba');
  await demo.getByLabel('Correo', { exact: true }).fill('visitor@example.test');
  await demo.getByRole('checkbox', { name: /Acepto la Política de privacidad/ }).check();
  await enter.click();
  await expect(page).toHaveURL(/\/professor$/);
  await expect(page.getByText('Escuela de ejemplo QA', { exact: true })).toBeVisible();
});

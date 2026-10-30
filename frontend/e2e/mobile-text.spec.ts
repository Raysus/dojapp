import { expect, test, type Page } from '@playwright/test';

type Role = 'ADMIN' | 'PROFESSOR' | 'STUDENT' | 'GUARDIAN';
async function session(page: Page, role: Role) {
  const payload = Buffer.from(JSON.stringify({ sub: 'layout-test', email: 'layout@example.test', role,
    exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url');
  await page.addInitScript(token => localStorage.setItem('token', token), `e30.${payload}.test`);
  await page.route('http://127.0.0.1:4173/api/**', async route => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api/, '');
    let json: unknown = [];
    if (path === '/users/me') json = { id: 'layout-test', role, email: 'layout@example.test',
      name: 'María de los Ángeles Fernández', emailVerified: true, mustChangePassword: false,
      processorAgreementAcceptedAt: '2026-10-01', processorAgreementVersion: '2026-09-30' };
    else if (path === '/admin/styles') json = [{ id: 's1', name: 'Karate tradicional Shotokan',
      description: 'Formación y entrenamiento de estudiantes', _count: { dojos: 1, grades: 1 } }];
    else if (path === '/admin/dojos') json = [{ id: 'd1', name: 'Escuela de artes marciales y formación integral',
      styleId: 's1', style: { id: 's1', name: 'Shotokan' }, _count: { memberships: 100 } }];
    else if (path.includes('/grades')) json = [{ id: 'g1', name: 'Primer Dan cinturón negro', order: 1 }];
    else if (path === '/admin/users') json = [{ id: 'u1', name: 'María de los Ángeles Fernández',
      email: 'maria.fernandez.apoderado@example.test', role: 'PROFESSOR', createdAt: '2026-10-01T12:00:00Z',
      dojoMemberships: [], studentGrades: [] }];
    else if (path.includes('instructor-credentials')) json = { items: [], total: 0, pageSize: 25 };
    else if (path === '/admin/billing/plans') json = [{ id: 'plan1', slug: 'base', name: 'Plan Escuela', priceCents: 10000, maxActiveStudents: 50, requiresQuote: false }];
    else if (path === '/admin/billing/dojos') json = [{ id: 'd1', name: 'Escuela de artes marciales y formación integral', style: { name: 'Shotokan' }, _count: { memberships: 20 }, subscription: null }];
    else if (path === '/admin/demo/leads') json = [{ id: 'lead1', name: 'María de los Ángeles Fernández', email: 'maria.fernandez.apoderado@example.test', dojoName: 'Escuela de artes marciales y formación integral', visits: 2, lastVisitAt: '2026-10-01T12:00:00Z', lastRole: 'PROFESSOR', contactOk: true }];
    else if (path === '/admin/payment-commissions') json = { month: '2026-10', count: 0, items: [],
      summary: { expected: 0, charged: 0, returned: 0, unconfirmed: 0, refundUnknown: 0 } };
    await route.fulfill({ json });
  });
}

async function noPageOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
}

for (const width of [320, 390, 768]) {
  test(`admin actions remain readable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await session(page, 'ADMIN');
    await page.goto('/admin');
    const refresh = page.getByRole('button', { name: 'Refrescar', exact: true }).first();
    await expect(refresh).toBeVisible();
    // A short action must fit on one line rather than breaking into syllables.
    expect(await refresh.evaluate(e => e.getBoundingClientRect().width)).toBeGreaterThan(85);
    await noPageOverflow(page);
    await page.goto('/admin?tab=users');
    await expect(page.getByText('maria.fernandez.apoderado@example.test', { exact: true })).toBeVisible();
    const assign = page.getByRole('button', { name: 'Asignar', exact: true });
    await expect(assign).toBeVisible();
    expect(await assign.evaluate(e => e.getBoundingClientRect().width)).toBeGreaterThan(75);
    await noPageOverflow(page);
    await page.goto('/admin?tab=billing');
    await expect(page.getByRole('heading', { name: 'Planes publicados' })).toBeVisible();
    await expect(page.locator('td[data-label="Persona"]')).toContainText('María');
    expect(await page.locator('.dataTable td:not([data-label])').count()).toBe(0);
    await noPageOverflow(page);
  });
}

for (const role of ['ADMIN', 'PROFESSOR', 'STUDENT', 'GUARDIAN'] as const) {
  test(`${role}: full mobile title at narrow width and enlarged text`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await session(page, role);
    await page.goto('/encuestas');
    await expect(page.getByRole('heading', { name: 'Encuestas de tu escuela' })).toBeVisible();
    await page.addStyleTag({ content: 'html { font-size: 24px; }' });
    await page.evaluate(() => document.fonts.ready);
    const title = page.locator('.mobileTopBar-title');
    await expect(title).toHaveText('Encuestas de tu escuela');
    expect(await title.evaluate(e => ({ hidden: getComputedStyle(e).overflow === 'hidden',
      clipped: e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1 })))
      .toEqual({ hidden: false, clipped: false });
    await expect.poll(() => page.locator('.mobileShell').evaluate(e => {
      const measured = e.querySelector('.mobileTopBar-inner')!.getBoundingClientRect().height;
      return Math.abs(parseFloat(getComputedStyle(e).getPropertyValue('--mobile-top-height')) - measured);
    })).toBeLessThan(1);
    await noPageOverflow(page);
  });
}

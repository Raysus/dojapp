import { expect, test, type Page } from '@playwright/test';

// API contracts are isolated here. Existing PostgreSQL QA covers server persistence.
// These tests exercise the real router, HTTP client, auth storage and offline queue.
const school = { id: 'dojo-e2e', name: 'Escuela E2E', myRole: 'PROFESSOR' };
const path = `/dojos/${school.id}/attendance`;
const email = 'profesor@example.test';

function token(role: 'PROFESSOR' | 'STUDENT') {
  const encode = (data: object) => Buffer.from(JSON.stringify(data)).toString('base64url');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
    sub: 'user-e2e', email, role, type: 'access', exp: Math.floor(Date.now() / 1000) + 3600,
  })}.test-signature`;
}

async function setupApi(page: Page, role: 'PROFESSOR' | 'STUDENT' = 'PROFESSOR') {
  const state = { present: false, writes: 0 };
  const accessToken = token(role);
  await page.route('http://127.0.0.1:4173/api/**', async route => {
    const url = new URL(route.request().url());
    const endpoint = url.pathname.replace(/^\/api/, '');
    const method = route.request().method();
    let body: unknown;
    if (endpoint === '/auth/login') {
      expect(route.request().postDataJSON()).toEqual({ email, password: 'browser-test-password' });
      body = { access_token: accessToken, refresh_token: 'test-refresh-token' };
    } else if (endpoint === '/users/me') {
      body = { id: 'user-e2e', email, name: 'Profesor E2E', role, dojos: [],
        emailVerified: true, mustChangePassword: false,
        processorAgreementAcceptedAt: '2026-10-01T00:00:00.000Z', processorAgreementVersion: '2026-09-30' };
    } else if (endpoint === '/dojos/mine') {
      body = [school];
    } else if (endpoint === path) {
      if (method === 'POST') {
        expect(route.request().headers().authorization).toBe(`Bearer ${accessToken}`);
        const rows = route.request().postDataJSON() as Array<{ userId: string; present: boolean }>;
        expect(rows).toHaveLength(1);
        expect(rows[0].userId).toBe('ana-e2e');
        state.present = rows[0].present;
        state.writes++;
      }
      body = [{ userId: 'ana-e2e', name: 'Ana E2E', date: url.searchParams.get('date'),
        present: state.present, late: false, version: state.writes }];
    } else if (endpoint === `/dojos/${school.id}/class-plan`) {
      body = { date: url.searchParams.get('date'), slotId: '', classMinutes: 60, plan: null, history: [] };
    } else if (endpoint === `/dojos/${school.id}/class-closure`) {
      body = { current: null, previous: null };
    } else if (endpoint.endsWith('/schedule') || endpoint.endsWith('/calendar') ||
      endpoint.endsWith('/class-requests') || endpoint.endsWith('/class-requests/mine')) {
      body = [];
    } else {
      // Optional shell calls get a visible 404; don't silently invent successful responses.
      await route.fulfill({ status: 404, json: { message: `No fixture for ${endpoint}` } });
      return;
    }
    await route.fulfill({ json: body });
  });
  return state;
}

async function login(page: Page) {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Entendido', exact: true }).click();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill('browser-test-password');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(/\/(professor|student)$/);
}

test('login, save attendance and recover it after reload', async ({ page }) => {
  const state = await setupApi(page);
  await login(page);
  await page.goto(path);
  await page.getByRole('button', { name: /Ana E2E\s*Ausente/ }).click();
  await page.getByRole('button', { name: 'Guardar asistencia', exact: true }).click();
  await expect(page.getByText('Lista guardada correctamente')).toBeVisible();
  // Marking a row can auto-sync before the explicit save; both are valid writes.
  expect(state.writes).toBeGreaterThan(0);
  const writesBeforeReload = state.writes;
  await page.reload();
  await expect(page.getByRole('button', { name: /Ana E2E\s*Presente/ })).toBeVisible();
  expect(state.writes).toBe(writesBeforeReload);
});

test('keeps an offline attendance draft after reload and syncs on reconnect', async ({ page, context }) => {
  const state = await setupApi(page);
  await login(page);
  await page.goto(path);
  await expect(page.getByRole('button', { name: /Ana E2E\s*Ausente/ })).toBeVisible();
  await context.setOffline(true);
  await page.getByRole('button', { name: /Ana E2E\s*Ausente/ }).click();
  await page.getByRole('button', { name: 'Guardar borrador offline', exact: true }).click();
  await expect(page.getByText('Asistencias pendientes (1)')).toBeVisible();
  expect(state.writes).toBe(0);
  // Restore transport while keeping navigator offline during reload so cached drafts
  // are read before automatic synchronization. No service-worker dependency in this suite.
  await page.addInitScript(() => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false }));
  await page.evaluate(() => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false }));
  await context.setOffline(false);
  await page.reload();
  await expect(page.getByRole('button', { name: /Ana E2E\s*Presente/ })).toBeVisible();
  expect(state.writes).toBe(0);
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true });
    window.dispatchEvent(new Event('online'));
  });
  await expect.poll(() => state.writes).toBe(1);
  await expect(page.getByText('Asistencias pendientes (1)')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: /Ana E2E\s*Presente/ })).toBeVisible();
});

test('anonymous visitors must log in before opening attendance', async ({ page }) => {
  await page.goto(path);
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('button', { name: 'Guardar asistencia', exact: true })).toHaveCount(0);
});

test('a student cannot open the professor attendance route', async ({ page }) => {
  const state = await setupApi(page, 'STUDENT');
  await login(page);
  await page.goto(path);
  await expect(page).toHaveURL(/\/unauthorized$/);
  await expect(page.getByRole('heading', { name: 'Acceso no autorizado' })).toBeVisible();
  expect(state.writes).toBe(0);
});

import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4173';
const school = '10000000-0000-4000-8000-000000000001';

test.beforeEach(async ({ context }) => {
  await context.route(url => url.origin !== origin, route => route.abort('blockedbyclient'));
});

test('the judge sees a match start without reloading and confirms its result', async ({ page }) => {
  const identity = { sub: 'judge', role: 'GUARDIAN', email: 'judge@example.test' };
  const token = `e30.${Buffer.from(JSON.stringify(identity)).toString('base64url')}.fixture`;
  await page.addInitScript(value => localStorage.setItem('token', value), token);
  let started = false;
  let winner: string | null = null;
  await page.route(`${origin}/api/**`, async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/users/me') {
      await route.fulfill({ json: { ...identity, id: identity.sub, name: 'Juez QA', emailVerified: true, dojos: [] } });
      return;
    }
    if (path === `/api/school-functions/dojos/${school}/judge/torneo-qa`) {
      await route.fulfill({ json: {
        title: 'Torneo QA',
        serverTime: new Date().toISOString(),
        entries: [{ id: 'a', name: 'Participante A' }, { id: 'b', name: 'Participante B' }],
        categories: [{ id: 'kata', name: 'Kata', discipline: 'KATA', matches: [{
          id: 'combate', round: 1, tatami: '1', akaEntryId: 'a', aoEntryId: 'b', winnerEntryId: winner,
          operationStatus: started ? 'IN_PROGRESS' : 'PENDING',
        }] }],
      } });
      return;
    }
    if (path.endsWith('/matches/combate/result') && route.request().method() === 'POST') {
      expect(route.request().postDataJSON()).toMatchObject({ winnerEntryId: 'a', note: 'Decisión del panel', expectedVersion: 0 });
      winner = 'a';
      await route.fulfill({ json: { ok: true } });
      return;
    }
    await route.fulfill({ status: 404, json: {} });
  });
  await page.goto(`/funciones/escuelas/${school}/torneos/torneo-qa`);
  await page.getByRole('button', { name: 'Entendido', exact: true }).click({ timeout: 10_000 });
  await page.getByLabel('Categoría y combate').selectOption('combate');
  await expect(page.getByText('Pendiente de inicio por el organizador')).toBeVisible();
  started = true;
  await expect(page.getByText('Combate en curso', { exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Ganador', exact: true }).selectOption('a', { timeout: 10_000 });
  await page.getByLabel('Fundamento del resultado').fill('Decisión del panel');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Confirmar ganador y actualizar llave' }).click({ timeout: 10_000 });
  await expect(page.getByText('Ganador confirmado: Participante A')).toBeVisible();
});

test('the public screen keeps the selected tatami when its last match ends', async ({ page }) => {
  let tatami = '1';
  await page.route(`${origin}/api/public/tournament-screen/torneo-qa`, route => route.fulfill({ json: {
    title: 'Torneo QA',
    serverTime: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    matches: [{
      id: `match-${tatami}`, code: 'Kata · 1-1', tatami, status: 'CALLED',
      aka: 'Participante 1', ao: 'Participante 2', akaScore: '0', aoScore: '0',
    }],
  } }));
  await page.goto('/torneo/pantalla/torneo-qa');
  const filter = page.getByRole('combobox');
  await filter.selectOption('1');
  await expect(page.getByText('Llamado a competir', { exact: false })).toBeVisible();
  tatami = '2';
  await expect(page.getByText('No hay combates llamados o programados en este tatami.')).toBeVisible();
  await expect(filter).toHaveValue('1');
  await filter.selectOption('');
  await expect(page.getByRole('heading', { name: 'Tatami 2' })).toBeVisible();
});

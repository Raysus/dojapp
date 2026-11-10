import { expect, test } from '@playwright/test';
import { api, fixture, login, accessToken, restrictToLocalNetwork } from './helpers';
test.beforeEach(async ({ context }) => restrictToLocalNetwork(context));
test('class intentions, QR rotation and teacher review use real authorization and PostgreSQL', async ({
  page,
  request,
}) => {
  const f = fixture(),
    school = f.schools[2];
  const teacher = { Authorization: `Bearer ${await accessToken(request, f.teacher)}` };
  const guardian = { Authorization: `Bearer ${await accessToken(request, f.guardian)}` };
  const outsider = { Authorization: `Bearer ${await accessToken(request, f.outsider)}` };
  const base = `${api}/class-participation/dojos/${school}`;
  expect((await request.get(`${base}/students/${f.studentId}`)).status()).toBe(401);
  expect((await request.get(`${base}/students/${f.studentId}`, { headers: outsider })).status()).toBe(403);
  const data = {
    studentId: f.studentId,
    date: f.tomorrow,
    slotId: f.participationSlotId,
    attending: true,
    expectedVersion: null,
  };
  const saves = await Promise.all([1, 2].map(() => request.post(`${base}/confirmations`, { headers: guardian, data })));
  expect(saves.map((r) => r.status()).sort()).toEqual([201, 409]);
  const before = await request.get(`${base}/session`, {
    headers: teacher,
    params: { date: f.tomorrow, slotId: f.participationSlotId },
  });
  expect(await before.json()).toMatchObject({
    confirmations: [{ studentId: f.studentId, attending: true, stale: false }],
    checkins: [],
  });
  expect(
    (
      await request.post(`${base}/confirmations`, {
        headers: guardian,
        data: { ...data, date: f.classDate, slotId: f.qrSlotId },
      })
    ).status(),
  ).toBe(409);
  const selection = { date: f.classDate, slotId: f.qrSlotId };
  const first = await request.post(`${base}/qr`, { headers: teacher, data: selection });
  expect(first.ok()).toBe(true);
  expect(first.headers()['cache-control']).toContain('no-store');
  const qr = (await first.json()) as { url: string; svg: string };
  const url = new URL(qr.url);
  expect(url.hash).toContain('checkin=');
  expect(url.search).toBe('');
  const token = new URLSearchParams(url.hash.slice(1)).get('checkin')!;
  await page.goto('/avisos' + url.hash);
  await expect(page).toHaveURL(/\/login$/);
  // Browser history must retain the fragment through a real page reload at login.
  await page.reload();
  await page.getByRole('button', { name: 'Entendido', exact: true }).click();
  await page.getByLabel('Email', { exact: true }).fill(f.guardian);
  await page.getByLabel('Contraseña', { exact: true }).fill(f.password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL('/avisos' + url.hash);
  await page.getByLabel('Alumno y escuela').selectOption(`${school}:${f.studentId}`);
  await expect(page).toHaveURL(current => current.searchParams.get('dojo') === school && current.hash === url.hash);
  await page.getByRole('button', { name: 'Registrar llegada con QR para este alumno', exact: true }).click();
  await expect(
    page.getByText('Registro recibido. El docente confirmará la asistencia real.', { exact: true }),
  ).toBeVisible();
  await expect(page).not.toHaveURL(/checkin=/);
  const repeated = await request.post(`${api}/class-participation/checkins`, {
    headers: guardian,
    data: { studentId: f.studentId, token },
  });
  expect(repeated.ok()).toBe(true);
  const arrived = await request.get(`${base}/session`, { headers: teacher, params: selection });
  expect(((await arrived.json()) as { checkins: unknown[] }).checkins).toHaveLength(1);
  const attendance = await request.get(`${api}/dojos/${school}/attendance`, { headers: teacher, params: selection });
  expect(((await attendance.json()) as { present: boolean }[]).every((row) => !row.present)).toBe(true);
  expect((await request.post(`${base}/qr`, { headers: teacher, data: selection })).ok()).toBe(true);
  expect(
    (
      await request.post(`${api}/class-participation/checkins`, {
        headers: guardian,
        data: { studentId: f.studentId, token },
      })
    ).status(),
  ).toBe(409);
});
test('theory answers survive an offline reload and are submitted only after explicit online action', async ({
  page,
  context,
  request,
}) => {
  const f = fixture(),
    school = f.schools[2];
  await login(page, f.guardian);
  await page.goto(`/evaluacion?dojo=${school}&alumno=${f.studentId}`);
  await page.getByRole('button', { name: 'Comenzar evaluación', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Saludar', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Preparar evaluación sin conexión', exact: true }).click();
  await expect(page.getByText(/Evaluación preparada\./)).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.getByRole('radio', { name: 'Saludar', exact: true }).check();
  await page.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
  await expect(
    page.getByText('Borrador guardado en este dispositivo; aún no está enviado al servidor.', { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Saludar', exact: true })).toBeChecked();
  await expect(page.getByRole('button', { name: 'Entregar y corregir', exact: true })).toBeDisabled();
  const headers = { Authorization: `Bearer ${await accessToken(request, f.guardian)}` };
  const read = () => request.get(`${api}/dojos/${school}/exam-theory/students/${f.studentId}`, { headers });
  type Theory = {
    calls: Array<{ id: string; attempts: Array<{ answers: Record<string, number>; submittedAt: string | null }> }>;
  };
  expect(
    ((await (await read()).json()) as Theory).calls.find((c) => c.id === f.theoryExamId)?.attempts[0],
  ).toMatchObject({ answers: {}, submittedAt: null });
  await context.setOffline(false);
  await expect(page.getByRole('button', { name: 'Entregar y corregir', exact: true })).toBeEnabled();
  expect(
    ((await (await read()).json()) as Theory).calls.find((c) => c.id === f.theoryExamId)?.attempts[0].submittedAt,
  ).toBeNull();
  await page.getByRole('button', { name: 'Entregar y corregir', exact: true }).click();
  await expect(
    page.getByText('Teoría aprobada. El profesor puede continuar con el resultado práctico.', { exact: true }),
  ).toBeVisible();
  expect(
    ((await (await read()).json()) as Theory).calls.find((c) => c.id === f.theoryExamId)?.attempts[0].submittedAt,
  ).toBeTruthy();
});

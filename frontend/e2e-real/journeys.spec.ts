import { readFileSync } from 'node:fs';
import {
  expect,
  test,
  type Page,
  type APIRequestContext,
} from '@playwright/test';
type Fixture = {
  teacher: string;
  student: string;
  outsider: string;
  studentId: string;
  schools: string[];
  password: string;
  slugs: string[];
  gradeId: string;
  dueId: string;
};
const fixture = (): Fixture =>
  JSON.parse(readFileSync('.tmp/browser-fixture.json', 'utf8')) as Fixture;
const api = 'http://127.0.0.1:3309';
async function login(page: Page, email = fixture().teacher) {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Entendido', exact: true }).click();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(fixture().password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(/\/(professor|student)$/);
}
const apiTokens = new Map<string, string>();
async function accessToken(request: APIRequestContext, email: string) {
  const cached = apiTokens.get(email);
  if (cached) return cached;
  const response = await request.post(`${api}/auth/login`, {
    data: { email, password: fixture().password },
  });
  expect(response.ok()).toBe(true);
  const token = ((await response.json()) as { access_token: string }).access_token;
  apiTokens.set(email, token);
  return token;
}
async function serverAttendance(
  request: APIRequestContext,
  school: string,
  date: string,
  token: string,
) {
  const response = await request.get(`${api}/dojos/${school}/attendance`, {
    params: { date },
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(response.ok()).toBe(true);
  return (await response.json()) as Array<{
    userId: string;
    present: boolean;
    version: number;
  }>;
}
test('login and attendance persist in PostgreSQL across a fresh browser session', async ({
  page,
  request,
  browser,
}) => {
  const school = fixture().schools[0];
  await login(page);
  await page.goto(`/dojos/${school}/attendance`);
  await page.getByRole('button', { name: /Alumno QA\s*Ausente/ }).click();
  await page
    .getByRole('button', { name: 'Guardar asistencia', exact: true })
    .click();
  await expect(page.getByText('Lista guardada correctamente')).toBeVisible();
  const date = await page.getByLabel('Fecha', { exact: true }).inputValue();
  const token = await accessToken(request, fixture().teacher);
  await expect
    .poll(
      async () =>
        (await serverAttendance(request, school, date, token))[0]?.present,
    )
    .toBe(true);
  const clean = await browser.newContext({ timezoneId: 'America/Santiago' });
  try {
    const fresh = await clean.newPage();
    await login(fresh);
    await fresh.goto(`/dojos/${school}/attendance`);
    await expect(
      fresh.getByRole('button', { name: /Alumno QA\s*Presente/ }),
    ).toBeVisible();
  } finally {
    await clean.close();
  }
});
test('an offline draft survives reload and reaches the real API on reconnect', async ({
  page,
  context,
  request,
}) => {
  const school = fixture().schools[1];
  await login(page);
  await page.goto(`/dojos/${school}/attendance`);
  await expect(
    page.getByRole('button', { name: /Alumno QA\s*Ausente/ }),
  ).toBeVisible();
  const date = await page.getByLabel('Fecha', { exact: true }).inputValue();
  await context.setOffline(true);
  await page.getByRole('button', { name: /Alumno QA\s*Ausente/ }).click();
  await page
    .getByRole('button', { name: 'Guardar borrador offline', exact: true })
    .click();
  await expect(page.getByText('Asistencias pendientes (1)')).toBeVisible();
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => false,
    }),
  );
  await page.evaluate(() =>
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => false,
    }),
  );
  await context.setOffline(false);
  await page.reload();
  await expect(
    page.getByRole('button', { name: /Alumno QA\s*Presente/ }),
  ).toBeVisible();
  const token = await accessToken(request, fixture().teacher);
  expect(
    (await serverAttendance(request, school, date, token))[0].present,
  ).toBe(false);
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => true,
    });
    window.dispatchEvent(new Event('online'));
  });
  await expect(page.getByText('Asistencias pendientes (1)')).toHaveCount(0);
  await expect
    .poll(
      async () =>
        (await serverAttendance(request, school, date, token))[0].present,
    )
    .toBe(true);
});
test('the API rejects anonymous users, students and unrelated professors', async ({
  request,
  page,
}) => {
  const school = fixture().schools[0],
    endpoint = `${api}/dojos/${school}/attendance`;
  expect((await request.get(endpoint)).status()).toBe(401);
  for (const email of [fixture().student, fixture().outsider]) {
    const token = await accessToken(request, email);
    expect(
      (
        await request.get(endpoint, {
          headers: { Authorization: `Bearer ${token}` },
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await request.post(endpoint, {
          headers: { Authorization: `Bearer ${token}` },
          data: [{ userId: fixture().studentId, present: false }],
        })
      ).status(),
    ).toBe(403);
  }
  await login(page, fixture().student);
  await page.goto(`/dojos/${school}/attendance`);
  await expect(page).toHaveURL(/\/unauthorized$/);
});

test('public enrollment, local email verification and professor approval create one enrollment', async ({ page, request, browser }) => {
  const school = fixture().schools[0];
  await page.goto(`/e/${fixture().slugs[0]}/inscripcion`);
  await page.getByRole('button', { name: 'Entendido', exact: true }).click();
  const submit = page.getByRole('button', { name: 'Enviar solicitud de inscripción', exact: true });
  await expect(submit).toBeDisabled();
  await page.getByRole('radiogroup', { name: 'Participación en el dojo' }).getByText('Acepto', { exact: true }).click();
  await page.getByRole('radiogroup', { name: 'Lesiones y riesgos de la práctica' }).getByText('Acepto', { exact: true }).click();
  await page.getByRole('radiogroup', { name: 'Fotografía y uso de imagen' }).getByText('No acepto', { exact: true }).click();
  await page.getByLabel('Nombre completo del alumno', { exact: true }).fill('Nuevo alumno navegador');
  await page.getByLabel('RUT del alumno', { exact: true }).fill('11.111.111-1');
  await page.getByLabel('Fecha de nacimiento del alumno', { exact: true }).fill('2016-01-01');
  await page.getByLabel('Relación con el alumno', { exact: true }).fill('Madre');
  await page.getByLabel('Nombre del apoderado responsable', { exact: true }).fill('Responsable navegador');
  await page.getByLabel('Correo del apoderado', { exact: true }).fill('guardian-browser@example.test');
  await page.getByLabel('Teléfono del responsable', { exact: true }).fill('912345678');
  const emergency = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Contacto de emergencia', exact: true }) });
  await emergency.getByLabel('Nombre', { exact: true }).fill('Emergencia navegador');
  await emergency.getByLabel('Teléfono', { exact: true }).fill('987654321');
  await page.getByLabel('Soy mayor de edad', { exact: false }).check();
  await page.getByLabel('Acepto los Términos', { exact: false }).check();
  await submit.click();
  await expect(page.getByRole('heading', { name: 'Revisa tu correo', exact: true })).toBeVisible();
  const messages = JSON.parse(readFileSync('.tmp/browser-mailbox.json', 'utf8')) as Array<{ to: string; text: string }>;
  const confirmation = messages.find(message => message.to === 'guardian-browser@example.test')!;
  expect(confirmation).toBeDefined();
  const link = confirmation.text.match(/http:\/\/127\.0\.0\.1:4174\/inscripcion\/verificar\?token=[\w-]+/)![0];
  await page.goto(link);
  await page.getByRole('button', { name: 'Confirmar correo y solicitud', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Correo confirmado', exact: true })).toBeVisible();
  await expect(page).not.toHaveURL(/token=/);

  const teacherContext = await browser.newContext({ timezoneId: 'America/Santiago' });
  try {
    const teacherPage = await teacherContext.newPage();
    await login(teacherPage);
    await teacherPage.goto(`/dojos/${school}/inscripciones`);
    const card = teacherPage.getByRole('article').filter({ has: teacherPage.getByRole('heading', { name: 'Nuevo alumno navegador', exact: true }) });
    await expect(card).toBeVisible();
    await expect(card.getByRole('button', { name: 'Aprobar matrícula', exact: true })).toBeDisabled();
    await card.getByLabel(/^Etapa/).selectOption('READY');
    await card.getByRole('button', { name: 'Guardar etapa', exact: true }).click();
    await expect(card.getByText('Etapa guardada.', { exact: true })).toBeVisible();
    await card.getByLabel(/^Grado de ingreso/).selectOption(fixture().gradeId);
    const approval = teacherPage.waitForResponse(response =>
      response.request().method() === 'PATCH' && /\/enrollments\/[^/]+$/.test(new URL(response.url()).pathname),
    );
    await card.getByRole('button', { name: 'Aprobar matrícula', exact: true }).click();
    const approved = await approval;
    expect(approved.ok(), `Enrollment approval response: ${await approved.text()}`).toBe(true);
    await expect(card.getByRole('link', { name: 'Abrir ficha del alumno', exact: true })).toBeVisible();
    const token = await accessToken(request, fixture().teacher);
    const headers = { Authorization: `Bearer ${token}` };
    const list = await request.get(`${api}/dojos/${school}/enrollments`, { headers });
    expect(list.ok()).toBe(true);
    const rows = await list.json() as Array<{ id: string; studentName: string; studentId: string; status: string; tokenHash?: string }>;
    const row = rows.find(candidate => candidate.studentName === 'Nuevo alumno navegador')!;
    expect(row.status).toBe('APPROVED');
    expect(row).not.toHaveProperty('tokenHash');
    const retries = await Promise.all([1, 2].map(() => request.patch(`${api}/dojos/${school}/enrollments/${row.id}`, { headers, data: { status: 'APPROVED', gradeId: fixture().gradeId } })));
    for (const retry of retries) {
      expect(retry.ok()).toBe(true);
      expect(await retry.json()).toMatchObject({ studentId: row.studentId, invitation: null });
    }
    await teacherPage.reload();
    await expect(teacherPage.getByRole('heading', { name: 'Nuevo alumno navegador', exact: true })).toHaveCount(1);
    expect((await request.post(`${api}/public/enrollments/verify`, { data: { token: new URL(link).searchParams.get('token') } })).status()).toBe(400);
  } finally {
    await teacherContext.close();
  }
});

test('a student starts checkout and the simulated provider confirmation persists in the real database', async ({ page, request }) => {
  await login(page, fixture().student);
  await page.goto('/student/gestiones');
  await page.getByRole('button', { name: 'Pagar con Mercado Pago', exact: true }).click();
  await expect(page).toHaveURL(/\/pago-mensualidad\?pago=/);
  await expect(page.getByRole('heading', { name: '¡Pago recibido!', exact: true })).toBeVisible();
  const token = await accessToken(request, fixture().student);
  const response = await request.get(`${api}/students/me/fees`, { headers: { Authorization: `Bearer ${token}` } });
  expect(response.ok()).toBe(true);
  const fees = await response.json() as Array<{ dues: Array<{ id: string; status: string }> }>;
  expect(fees.flatMap(fee => fee.dues).find(due => due.id === fixture().dueId)?.status).toBe('PAID');
  await page.reload();
  await expect(page.getByRole('heading', { name: '¡Pago recibido!', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Volver a pagos', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pagar con Mercado Pago', exact: true })).toHaveCount(0);
});

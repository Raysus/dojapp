import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { api, fixture, login, accessToken, serverAttendance, restrictToLocalNetwork } from './helpers';
test.beforeEach(async ({ context }) => restrictToLocalNetwork(context));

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
    await login(fresh, fixture().teacher, true);
    await fresh.goto(`/dojos/${school}/attendance`);
    await expect(
      fresh.getByRole('button', { name: /Alumno QA\s*Presente/ }),
    ).toBeVisible();
  } finally {
    await clean.close();
  }
});
test('a prepared shell and draft survive a real offline reload and closing the page', async ({
  page, context, request,
}) => {
  const school = fixture().schools[1];
  await login(page);
  await page.goto(`/dojos/${school}/attendance`);
  await page.getByRole('button', { name: 'Preparar jornada sin conexión', exact: true }).click();
  await expect(page.getByText(/Disponible sin conexión/)).toBeVisible();
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  // The prior authenticated navigation can finish while the first worker activates.
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  const date = await page.getByLabel('Fecha', { exact: true }).inputValue();
  await context.setOffline(true);
  await page.getByRole('button', { name: /Alumno QA\s*Ausente/ }).click();
  await page.getByRole('button', { name: 'Guardar borrador offline', exact: true }).click();
  await expect(page.getByText('Asistencias pendientes (1)')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: /Alumno QA\s*Presente/ })).toBeVisible();
  await page.close();
  const reopened = await context.newPage();
  await reopened.goto(`/dojos/${school}/attendance?tatami=0`);
  await expect(reopened.getByRole('button', { name: /Alumno QA\s*Presente/ })).toBeVisible();
  const token = await accessToken(request, fixture().teacher);
  expect((await serverAttendance(request, school, date, token))[0].present).toBe(false);
  const keys = await reopened.evaluate(async () => {
    const names = (await caches.keys()).filter(name => name.startsWith('dojirapp-static-'));
    const requests = await Promise.all(names.map(async name => (await caches.open(name)).keys()));
    return requests.flat().map(request => request.url);
  });
  expect(keys.some(url => url.endsWith(`/dojos/${school}/attendance`))).toBe(true);
  expect(keys.some(url => url.includes(':3309') || url.includes('/api/') || url.includes('token='))).toBe(false);
  await context.setOffline(false);
  await expect(reopened.getByText('Asistencias pendientes (1)')).toHaveCount(0);
  await expect.poll(async () => (await serverAttendance(request, school, date, token))[0].present).toBe(true);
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
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Correo confirmado', exact: true })).toBeVisible();
  await expect(page.getByText('Documentos de la inscripción', { exact: true })).toBeVisible();
  await expect(page.getByText('Reservar o cambiar mi clase de prueba', { exact: true })).toBeVisible();
  await expect(page.getByText(/recibirás una invitación/)).toBeVisible();

  const teacherContext = await browser.newContext({ timezoneId: 'America/Santiago' });
  try {
    const teacherPage = await teacherContext.newPage();
    const notifications = JSON.parse(readFileSync('.tmp/browser-mailbox.json', 'utf8')) as Array<{ to: string; text: string }>;
    const reviewPath = `/dojos/${school}/inscripciones`;
    const reviewLink = `http://127.0.0.1:4174${reviewPath}`;
    expect(notifications.some(message => message.to === fixture().teacher && message.text.includes(reviewLink))).toBe(true);
    await teacherPage.goto(reviewLink);
    await expect(teacherPage).toHaveURL(/\/login$/);
    await teacherPage.getByRole('button', { name: 'Entendido', exact: true }).click();
    await teacherPage.getByLabel('Email', { exact: true }).fill(fixture().teacher);
    await teacherPage.getByLabel('Contraseña', { exact: true }).fill(fixture().password);
    await teacherPage.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(teacherPage).toHaveURL(reviewLink);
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

test('a guardian uploads a private document, the school reviews it, and unrelated users cannot download it', async ({ page, request, browser }) => {
  const f = fixture(), school = f.schools[0];
  await login(page, f.guardian);
  await page.goto(`/familia?hijo=${f.studentId}&dojo=${school}&ver=documentos`);
  await page.getByRole('combobox', { name: 'Documento que deseas renovar', exact: true }).selectOption(f.requirementId);
  const content = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
  await page.getByLabel('Archivo PDF, JPG o PNG', { exact: false }).setInputFiles({ name: 'certificado-qa.png', mimeType: 'image/png', buffer: content });
  await page.getByLabel('Fecha de vencimiento', { exact: false }).fill('2099-12-31');
  await page.getByRole('button', { name: 'Adjuntar para revisión', exact: true }).click();
  await expect(page.getByText('Guardado correctamente.', { exact: true })).toBeVisible();
  await page.getByText(/^Archivos y revisiones/).click();
  await expect(page.getByText('certificado-qa.png · Pendiente de revisión', { exact: true })).toBeVisible();
  const guardianToken = await accessToken(request, f.guardian);
  const base = `${api}/student-operations/${school}/${f.studentId}/documents`;
  const listed = await request.get(base, { headers: { Authorization: `Bearer ${guardianToken}` } });
  const { files } = await listed.json() as { files: Array<{ id: string; name: string; bytes?: unknown }> };
  expect(files).toHaveLength(1);
  expect(files[0]).not.toHaveProperty('bytes');
  const url = `${base}/${files[0].id}/download`;
  expect((await request.get(url)).status()).toBe(401);
  const outsider = await accessToken(request, f.outsider);
  expect((await request.get(url, { headers: { Authorization: `Bearer ${outsider}` } })).status()).toBe(403);
  const download = await request.get(url, { headers: { Authorization: `Bearer ${guardianToken}` } });
  expect(download.ok()).toBe(true);
  expect(download.headers()['cache-control']).toContain('no-store');
  expect(await download.body()).toEqual(content);
  const staff = await browser.newContext();
  try {
    const review = await staff.newPage();
    await login(review);
    await review.goto(`/dojos/${school}/gestion/documentos`);
    await review.getByRole('combobox', { name: 'Alumno', exact: true }).selectOption(f.studentId);
    await review.getByText(/^Archivos y revisiones/).click();
    await review.getByLabel('Observación', { exact: true }).fill('Certificado revisado en QA');
    const reviewResponse = review.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname.endsWith('/review'));
    await review.getByRole('button', { name: 'Guardar revisión', exact: true }).click();
    expect((await reviewResponse).ok()).toBe(true);
    // Reopen from the persisted state; the board refresh replaces the review panel.
    await review.reload();
    await review.getByRole('combobox', { name: 'Alumno', exact: true }).selectOption(f.studentId);
    await review.getByText(/^Archivos y revisiones/).click();
    await expect(review.getByText('certificado-qa.png · Aceptado', { exact: true })).toBeVisible();
  } finally { await staff.close(); }
  await page.reload();
  await page.getByText(/^Archivos y revisiones/).click();
  await expect(page.getByText('certificado-qa.png · Aceptado', { exact: true })).toBeVisible();
  await expect(page.getByText('Observación de la escuela: Certificado revisado en QA', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Autorizaciones', exact: true }).click();
  await page.getByRole('button', { name: 'Autorizaciones de Alumno', exact: true }).click();
  await expect(page.getByRole('radiogroup', { name: 'Participación en el dojo' })).toBeVisible();
});

test('exam notes survive offline reload and only an explicit online confirmation promotes the student', async ({ page, context, request }) => {
  const f = fixture(), school = f.schools[0];
  await login(page);
  await page.goto(`/dojos/${school}/exams`);
  await page.getByRole('button', { name: 'Preparar lista y pautas', exact: true }).click();
  await expect(page.getByText('Lista y pautas descargadas. Los borradores existentes se conservaron.', { exact: true })).toBeVisible();
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await page.getByRole('button', { name: 'Pauta', exact: true }).click();
  await page.getByLabel('Kihon', { exact: true }).fill('6');
  await page.getByLabel('Kata', { exact: true }).fill('6');
  await page.getByLabel('Kumite', { exact: true }).fill('6');
  await page.getByLabel('Actitud', { exact: true }).fill('6');
  await page.getByLabel('Comentario para el alumno', { exact: true }).fill('Buen trabajo QA');
  await expect(page.getByText('Borrador guardado en este dispositivo.', { exact: true })).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText('Alumno QA', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Pauta', exact: true }).click();
  await expect(page.getByLabel('Kata', { exact: true })).toHaveValue('6');
  await expect(page.getByLabel('Comentario para el alumno', { exact: true })).toHaveValue('Buen trabajo QA');
  await page.getByRole('button', { name: 'Guardar: Aprobó', exact: true }).click();
  await expect(page.getByText(/Resultado guardado como borrador/)).toBeVisible();
  const token = await accessToken(request, f.teacher), headers = { Authorization: `Bearer ${token}` };
  const board = () => request.get(`${api}/dojos/${school}/exam-board`, { headers });
  expect((await (await board()).json() as { pending: Array<{ id: string }> }).pending.some(row => row.id === f.examId)).toBe(true);
  await context.setOffline(false);
  await expect(page.getByRole('button', { name: 'Aprobó', exact: true })).toBeEnabled();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Aprobó', exact: true }).click();
  await expect(page.getByText('Resultado recibido por la escuela.', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ver diploma', exact: true })).toBeVisible();
  expect((await (await board()).json() as { pending: Array<{ id: string }> }).pending.some(row => row.id === f.examId)).toBe(false);
  await page.reload();
  await expect(page.getByText('Nadie convocado', { exact: true })).toBeVisible();
});

test('vacation periods persist, are visible to families and preserve independent suspensions after withdrawal', async ({ page, request }) => {
  const f = fixture(), school = f.schools[0];
  const endpoint = `${api}/dojos/${school}/operations/calendar/vacations`;
  expect((await request.get(endpoint)).status()).toBe(401);
  const addDays = (days: number) => new Date(Date.parse(f.classDate) + days * 86400000).toISOString().slice(0, 10);
  const data = { startDate: addDays(21), endDate: addDays(28), note: 'Vacaciones de prueba QA' };
  for (const email of [f.student, f.guardian, f.outsider]) {
    const token = await accessToken(request, email);
    const forbidden = await request.post(endpoint, { headers: { Authorization: `Bearer ${token}` }, data });
    expect(forbidden.status()).toBe(403);
  }
  await login(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/dojos/${school}/horario`);
  await page.getByRole('button', { name: 'Agregar vacaciones o receso', exact: true }).click();
  await page.getByLabel('Inicio del receso', { exact: true }).fill(data.startDate);
  await page.getByLabel('Término del receso', { exact: true }).fill(data.endDate);
  await page.getByLabel('Motivo visible para las familias', { exact: true }).fill(data.note);
  await page.getByRole('button', { name: 'Guardar período', exact: true }).click();
  await expect(page.getByText(/^Período guardado/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(data.note, { exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const teacher = await accessToken(request, f.teacher), headers = { Authorization: `Bearer ${teacher}` };
  const periods = await request.get(endpoint, { headers });
  const period = (await periods.json() as Array<{ id: string; version: string; note: string }>).find(row => row.note === data.note)!;
  expect(period).toBeDefined();
  for (const email of [f.student, f.guardian]) {
    const token = await accessToken(request, email);
    const visible = await request.get(endpoint, { headers: { Authorization: `Bearer ${token}` } });
    expect(visible.ok()).toBe(true);
    expect((await visible.json() as Array<{ id: string }>).some(row => row.id === period.id)).toBe(true);
  }
  const outsider = await accessToken(request, f.outsider);
  expect((await request.get(endpoint, { headers: { Authorization: `Bearer ${outsider}` } })).status()).toBe(403);

  const manual = await request.post(`${api}/dojos/${school}/operations/calendar`, { headers, data: { date: data.startDate, status: 'CANCELLED', note: 'Suspensión independiente QA' } });
  expect(manual.ok()).toBe(true);
  await page.getByRole('button', { name: 'Editar período', exact: true }).click();
  await page.getByLabel('Término del receso', { exact: true }).fill(addDays(30));
  await page.getByRole('button', { name: 'Guardar período', exact: true }).click();
  await expect(page.getByText(/^Período guardado/)).toBeVisible();
  const conflict = await request.patch(`${endpoint}/${period.id}`, { headers, data: { ...data, expectedVersion: period.version } });
  expect(conflict.status()).toBe(409);
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Retirar período', exact: true }).click();
  await expect(page.getByText(/^Período retirado desde hoy/)).toBeVisible();
  await expect(page.getByText(data.note, { exact: true })).toHaveCount(0);
  const calendar = await request.get(`${api}/dojos/${school}/operations/calendar`, { headers });
  const changes = await calendar.json() as Array<{ note: string; vacationId?: string }>;
  expect(changes.some(row => row.vacationId === period.id)).toBe(false);
  expect(changes.some(row => row.note === 'Suspensión independiente QA')).toBe(true);
});

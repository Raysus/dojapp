import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { accessToken, api, fixture, login, restrictToLocalNetwork } from './helpers';

test.beforeEach(async ({ context }) => restrictToLocalNetwork(context));

test('delegated admission checks school scope, permissions and snapshot before saving', async ({ request, page }) => {
  const { admin, approvingAdmin, enrollmentReviewer, operations, schools } = fixture();
  const headersFor = async (email: string) => ({ Authorization: `Bearer ${await accessToken(request, email)}` });
  const adminHeaders = await headersFor(admin);
  const approver = await headersFor(approvingAdmin);
  const reviewer = await headersFor(enrollmentReviewer);
  const professor = await headersFor(operations.teacher);
  const profile = await request.get(`${api}/users/me`, { headers: reviewer });
  expect(profile.ok()).toBe(true);
  const { id: userId } = await profile.json();
  const grants = `${api}/admin/access/grants`;
  const enrollments = (school: string) => `${api}/authorization/dojos/${school}/management/enrollments`;
  const list = enrollments(operations.school);
  const stage = `${list}/${operations.enrollment}/stage`;
  const professorUrl = `${api}/dojos/${operations.school}/enrollments/${operations.enrollment}`;
  const read = ['dojo.directory.read', 'enrollments.read'];
  async function grant(permissions: string[]) {
    const created = await request.post(grants, { headers: adminHeaders, data: {
      userId, profile: 'ENROLLMENTS', dojoId: operations.school, permissions, reason: 'Revisión de inscripciones QA',
    } });
    expect(created.ok(), await created.text()).toBe(true);
    const { id, approvalStatus } = await created.json();
    expect(approvalStatus).toBe('PENDING');
    return id as string;
  }
  async function approve(id: string) {
    const result = await request.post(`${grants}/${id}/approve`, { headers: approver, data: { reason: 'Revisado en QA' } });
    expect(result.ok(), await result.text()).toBe(true);
  }
  async function revoke(id: string) {
    const result = await request.patch(`${grants}/${id}/revoke`, { headers: adminHeaders });
    expect(result.ok(), await result.text()).toBe(true);
  }

  const viewGrant = await grant(read);
  expect((await request.get(list, { headers: reviewer })).status()).toBe(403);
  await approve(viewGrant);
  expect((await request.get(enrollments(schools[0]), { headers: reviewer })).status()).toBe(403);
  const visible = await request.get(list, { headers: reviewer });
  expect(visible.ok()).toBe(true);
  const { items } = await visible.json();
  const row = items.find((item: { id: string }) => item.id === operations.enrollment);
  expect(Object.keys(row).sort()).toEqual(['id', 'name', 'reviewStage', 'stageUpdatedAt', 'trialDate', 'trialReserved', 'verifiedAt']);
  const change = { stage: 'DOCUMENTS', expectedStageUpdatedAt: row.stageUpdatedAt };
  expect((await request.patch(stage, { headers: reviewer, data: change })).status()).toBe(403);
  await revoke(viewGrant);

  const editGrant = await grant([...read, 'enrollments.stage.write']);
  await approve(editGrant);
  expect((await request.patch(`${enrollments(schools[0])}/${operations.enrollment}/stage`, { headers: reviewer, data: change })).status()).toBe(403);
  expect((await request.patch(professorUrl, { headers: reviewer, data: { status: 'REJECTED' } })).status()).toBe(403);
  expect((await request.patch(stage, { headers: reviewer, data: { stage: 'DOCUMENTS' } })).status()).toBe(400);
  const updated = await request.patch(stage, { headers: reviewer, data: change });
  expect(updated.ok(), await updated.text()).toBe(true);
  expect((await request.patch(stage, { headers: reviewer, data: change })).status()).toBe(409);

  await login(page, enrollmentReviewer);
  await page.goto('/gestion-delegada');
  await page.getByRole('combobox', { name: 'Escuela', exact: true }).selectOption(operations.school);
  await page.getByRole('combobox', { name: 'Módulo', exact: true }).selectOption('enrollments');
  const card = page.getByRole('heading', { name: 'Postulante jornada QA', exact: true }).locator('..');
  await expect(card.locator('p').filter({ hasText: /^Documentación pendiente$/ })).toBeVisible();
  await card.getByRole('combobox', { name: 'Cambiar etapa' }).selectOption('READY');
  await card.getByRole('button', { name: 'Guardar etapa' }).click();
  await expect(card.locator('p').filter({ hasText: /^Lista para matricular$/ })).toBeVisible();
  expect(await (await request.get(`${api}/dojos/${operations.school}/enrollments?id=${operations.enrollment}`, { headers: professor })).json()).toMatchObject([
    { id: operations.enrollment, status: 'PENDING_REVIEW', reviewStage: 'READY' },
  ]);
  await revoke(editGrant);
  expect((await request.get(list, { headers: reviewer })).status()).toBe(403);
});

function offsetDay(day: string, offset: number) {
  const date = new Date(day);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

test('pass batches show affected students, reject stale previews and apply a retry only once', async ({ request, page }) => {
  const { operations, classDate, outsider } = fixture();
  const { school, teacher, students: [first, second] } = operations;
  const headers = { Authorization: `Bearer ${await accessToken(request, teacher)}` };
  const outsiderHeaders = { Authorization: `Bearer ${await accessToken(request, outsider)}` };
  const base = `${api}/dojos/${school}`;
  const batch = `${base}/class-pass-batches`;
  const startsOn = offsetDay(classDate, 14);
  const endsOn = offsetDay(classDate, 28);
  const data = { action: 'ISSUE', ids: [first.id, second.id], sessions: 4, startsOn, endsOn };
  expect((await request.post(`${batch}/preview`, { headers: outsiderHeaders, data })).status()).toBe(403);
  const stale = await request.post(`${batch}/preview`, { headers, data });
  expect(stale.ok(), await stale.text()).toBe(true);
  const { preview } = await stale.json() as { preview: string };
  const issue = await request.post(`${base}/class-passes`, { headers, data: {
    requestId: randomUUID(), studentId: first.id, sessions: 4, startsOn, endsOn,
  } });
  expect(issue.ok(), await issue.text()).toBe(true);
  const { id } = await issue.json() as { id: string };
  expect((await request.post(batch, { headers, data: { ...data, preview, requestId: randomUUID() } })).status()).toBe(409);
  expect((await request.patch(`${base}/class-passes/${id}/revoke`, { headers })).ok()).toBe(true);

  await login(page, teacher);
  await page.goto(`/dojos/${school}/pases`);
  await page.getByRole('button', { name: 'Preparar un lote' }).click();
  await page.getByLabel('Inicio del lote').fill(startsOn);
  await page.getByLabel('Vencimiento del lote').fill(endsOn);
  await page.getByRole('checkbox', { name: 'Alumno de pase QA' }).check();
  await page.getByRole('checkbox', { name: 'Alumno en espera QA' }).check();
  await page.getByRole('button', { name: 'Ver vista previa' }).click();
  const review = page.getByRole('heading', { name: 'Vista previa del lote' }).locator('..');
  await expect(review.getByText('Alumno en espera QA', { exact: true })).toBeVisible();
  await review.getByRole('button', { name: 'Confirmar lote' }).click();
  await expect(page.getByText('2 pases actualizados.', { exact: true })).toBeVisible();

  const passes = await request.get(`${base}/class-passes?staff=1`, { headers });
  const rows = await passes.json() as Array<{ id: string; startsOn: string; revokedAt: string | null }>;
  const ids = rows.filter(pass => pass.startsOn === startsOn && !pass.revokedAt).map(pass => pass.id);
  expect(ids).toHaveLength(2);
  const revoke = { action: 'REVOKE', ids };
  const revokePreview = await request.post(`${batch}/preview`, { headers, data: revoke });
  expect(revokePreview.ok(), await revokePreview.text()).toBe(true);
  const confirmation = { ...revoke, preview: (await revokePreview.json()).preview, requestId: randomUUID() };
  const results = await Promise.all([1, 2].map(() => request.post(batch, { headers, data: confirmation })));
  for (const result of results) {
    expect(result.ok(), await result.text()).toBe(true);
    expect(await result.json()).toEqual({ count: 2 });
  }
});

test('scheduled school reports preserve one snapshot and allow independent cadences', async ({ page, request }) => {
  const { operations, outsider } = fixture();
  const { school, teacher } = operations;
  const headers = { Authorization: `Bearer ${await accessToken(request, teacher)}` };
  const unrelated = { Authorization: `Bearer ${await accessToken(request, outsider)}` };
  const base = `${api}/dojos/${school}/scheduled-reports`;
  expect((await request.get(base, { headers: unrelated })).status()).toBe(403);
  const response = await request.get(base, { headers });
  expect(response.ok(), await response.text()).toBe(true);
  expect(await response.json()).toMatchObject({
    schedules: [{ cadence: 'WEEKLY' }], reports: [{ cadence: 'WEEKLY', present: 1, absent: 0 }],
  });
  await login(page, teacher);
  await page.goto(`/dojos/${school}/informes-programados`);
  await expect(page.getByRole('checkbox', { name: 'Informe semanal' })).toBeChecked();
  await page.getByRole('checkbox', { name: 'Informe mensual' }).click();
  await expect(page.getByRole('checkbox', { name: 'Informe mensual' })).toBeChecked();
  await page.getByRole('checkbox', { name: 'Informe semanal' }).click();
  await expect(page.getByRole('checkbox', { name: 'Informe semanal' })).not.toBeChecked();
  await page.locator('summary').filter({ hasText: 'Semanal' }).click();
  await expect(page.getByText('Presencias registradas, incluidos atrasos')).toBeVisible();
});

test('class incidents restrict access and retain the closure without leaking it into the school journal', async ({ page, request }) => {
  const { operations, outsider, classDate } = fixture();
  const { school, teacher, guardian } = operations;
  const headers = { Authorization: `Bearer ${await accessToken(request, teacher)}` };
  const base = `${api}/dojos/${school}/class-incidents`;
  for (const account of [outsider, guardian]) {
    const unrelated = { Authorization: `Bearer ${await accessToken(request, account)}` };
    expect((await request.get(base, { headers: unrelated })).status()).toBe(403);
  }
  expect(await (await request.get(`${base}?closed=1`, { headers })).json()).toEqual({ rows: [], more: false });
  await login(page, teacher);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/dojos/${school}/incidentes-clase`);
  await page.getByRole('button', { name: 'Registrar incidente', exact: true }).click();
  await page.getByLabel('Fecha del incidente').fill(classDate);
  const facts = 'Se detectó una superficie húmeda al comienzo de la clase.';
  await page.getByLabel('Qué ocurrió').fill(facts);
  await page.getByLabel('Medida tomada').fill('Se delimitó el sector y se secó la superficie.');
  await page.getByRole('button', { name: 'Guardar incidente' }).click();
  await expect(page.getByText(facts)).toBeVisible();
  await page.getByRole('button', { name: 'Registrar seguimiento' }).click();
  await page.getByLabel('Seguimiento o resolución').fill('La inspección comprobó que el sector quedó seco.');
  await page.getByLabel('Cerrar este incidente').check();
  await page.getByRole('button', { name: 'Confirmar cierre' }).click();
  await expect(page.getByText('Incidente cerrado.')).toBeVisible();
  await page.getByRole('button', { name: 'Cerrados', exact: true }).click();
  await expect(page.getByText('La inspección comprobó que el sector quedó seco.')).toBeVisible();
  const closed = await request.get(`${base}?closed=1`, { headers });
  const { rows } = await closed.json() as { rows: Array<{ id: string }> };
  expect(rows).toHaveLength(1);
  expect((await request.patch(`${base}/${rows[0].id}`, { headers, data: { version: 1, close: true, followUp: 'Otro cierre QA' } })).status()).toBe(409);
  const journal = await request.get(`${api}/dojos/${school}/activity`, { headers });
  expect(journal.ok(), await journal.text()).toBe(true);
  expect(await journal.text()).not.toContain(facts);
});

test('renewal: an authorized guardian responds on mobile and the teacher retains the closed season', async ({ request, page, browser }) => {
  const { operations, classDate, tomorrow, outsider } = fixture();
  const { school, teacher, guardian, students: [student, other] } = operations;
  const headers = { Authorization: `Bearer ${await accessToken(request, teacher)}` };
  const familyHeaders = { Authorization: `Bearer ${await accessToken(request, guardian)}` };
  const outsiderHeaders = { Authorization: `Bearer ${await accessToken(request, outsider)}` };
  const base = `${api}/dojos/${school}`;
  const seasons = `${base}/renewal-seasons`;
  const current = `${base}/students/${student.id}/renewal`;
  expect((await request.get(seasons, { headers: familyHeaders })).status()).toBe(403);
  expect((await request.get(seasons, { headers: outsiderHeaders })).status()).toBe(403);
  expect((await request.get(`${base}/students/${other.id}/renewal`, { headers: familyHeaders })).status()).toBe(403);

  await login(page, teacher);
  await page.goto(`/dojos/${school}/inscripciones/renovacion`);
  await page.getByRole('button', { name: 'Nueva temporada' }).click();
  await page.getByLabel('Nombre de la temporada').fill('Temporada de renovación QA');
  await page.getByLabel('Primer día para responder').fill(classDate);
  await page.getByLabel('Último día para responder').fill(tomorrow);
  await page.getByRole('button', { name: 'Guardar temporada' }).click();
  await expect(page.getByText('Temporada guardada.')).toBeVisible();
  await expect(page.getByText('Continuidad confirmada: 0 · No continuará: 0 · Sin respuesta: 2')).toBeVisible();
  const overlapping = await request.post(seasons, { headers, data: { title: 'Duplicada', startsOn: classDate, endsOn: tomorrow } });
  expect(overlapping.status()).toBe(409);
  const pending = await request.get(current, { headers: familyHeaders });
  const { id } = await pending.json() as { id: string };
  expect((await request.patch(`${current}/${id}`, { headers: familyHeaders, data: { decision: 'CONTINUE', reviewedDetails: false } })).status()).toBe(400);
  const requirements = `${base}/management/requirements`;
  const createdRequirement = await request.post(requirements, { headers, data: {
    title: 'Certificado de renovación QA', required: true, expiryRequired: true, forStudents: true,
  } });
  expect(createdRequirement.ok(), await createdRequirement.text()).toBe(true);
  expect(await (await request.get(current, { headers: familyHeaders })).json()).toMatchObject({ missingDocuments: ['Certificado de renovación QA'] });
  expect((await request.patch(`${current}/${id}`, { headers: familyHeaders, data: { decision: 'CONTINUE', reviewedDetails: true } })).status()).toBe(409);
  const requirement = await createdRequirement.json() as { id: string };
  expect((await request.post(`${requirements}/${requirement.id}/archive`, { headers })).ok()).toBe(true);

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  try {
    await restrictToLocalNetwork(mobile);
    const family = await mobile.newPage();
    await login(family, guardian);
    const card = family.getByRole('heading', { name: 'Renovación de matrícula · Escuela de jornada QA' }).locator('..');
    await card.getByLabel('¿Continuará la próxima temporada?').selectOption('CONTINUE');
    await expect(card.getByRole('button', { name: 'Guardar respuesta' })).toBeDisabled();
    await card.getByRole('checkbox', { name: 'Revisé que mis datos de contacto estén al día.' }).check();
    await card.getByRole('button', { name: 'Guardar respuesta' }).click();
    await expect(card.getByRole('status')).toHaveText('Respuesta registrada: Continuidad confirmada.');
    await family.reload();
    await expect(card.getByRole('status')).toHaveText('Respuesta registrada: Continuidad confirmada.');
    expect(await family.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  } finally {
    await mobile.close();
  }
  await page.reload();
  await expect(page.getByText('Continuidad confirmada: 1 · No continuará: 0 · Sin respuesta: 1')).toBeVisible();
  const adultContext = await browser.newContext();
  try {
    await restrictToLocalNetwork(adultContext);
    const adult = await adultContext.newPage();
    await login(adult, other.email);
    const card = adult.getByRole('heading', { name: 'Renovación de matrícula · Escuela de jornada QA' }).locator('..');
    await card.getByLabel('¿Continuará la próxima temporada?').selectOption('DECLINE');
    await card.getByRole('button', { name: 'Guardar respuesta' }).click();
    await expect(card.getByRole('status')).toHaveText('Respuesta registrada: No continuará.');
  } finally {
    await adultContext.close();
  }
  await page.reload();
  await expect(page.getByText('Continuidad confirmada: 1 · No continuará: 1 · Sin respuesta: 0')).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Cerrar plazo' }).click();
  await expect(page.getByText('Temporada cerrada.')).toBeVisible();
  await expect(page.getByText('Continuidad confirmada', { exact: true })).toBeVisible();
  expect((await request.patch(`${current}/${id}`, { headers: familyHeaders, data: { decision: 'DECLINE', reviewedDetails: false } })).status()).toBe(409);
});

test('cash forecast: groups upcoming balances, overdue and undated entries without counting settled movements', async ({ request, page }) => {
  const { operations, classDate, outsider } = fixture();
  const { school, teacher } = operations;
  const headers = { Authorization: `Bearer ${await accessToken(request, teacher)}` };
  const outsiderHeaders = { Authorization: `Bearer ${await accessToken(request, outsider)}` };
  const url = `${api}/dojos/${school}/finance`;
  const makeEntry = async (title: string, kind: 'INCOME' | 'EXPENSE', amountCents: number, dueOn?: string, paid = false) => {
    const response = await request.post(`${url}/entries`, { headers, data: {
      title, kind, category: kind === 'INCOME' ? 'otro_ingreso' : 'arriendo', amountCents, occurredOn: classDate, dueOn, paid,
    } });
    expect(response.ok(), await response.text()).toBe(true);
  };
  await makeEntry('Por cobrar QA', 'INCOME', 50000, classDate);
  await makeEntry('Por pagar QA', 'EXPENSE', 20000, offsetDay(classDate, 29));
  await makeEntry('Vencido QA', 'INCOME', 18000, offsetDay(classDate, -1));
  await makeEntry('Sin fecha QA', 'EXPENSE', 9000);
  await makeEntry('Fuera de plazo QA', 'INCOME', 7000, offsetDay(classDate, 30));
  await makeEntry('Ya pagado QA', 'INCOME', 10000, classDate, true);

  const forecast = await request.get(`${url}/forecast`, { headers });
  expect(forecast.ok(), await forecast.text()).toBe(true);
  expect(await forecast.json()).toMatchObject({
    from: classDate, until: offsetDay(classDate, 29),
    scheduled: { incomeCents: 50000, expenseCents: 20000, netCents: 30000 },
    overdue: { incomeCents: 18000, expenseCents: 0 },
    undated: { incomeCents: 0, expenseCents: 9000 },
    days: [{ date: classDate }, { date: offsetDay(classDate, 29) }],
  });
  expect((await request.get(`${url}/forecast`, { headers: outsiderHeaders })).status()).toBe(403);
  await login(page, teacher);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/dojos/${school}/finance`);
  const panel = page.getByRole('region', { name: 'Proyección de caja a 30 días' });
  await expect(panel.getByText(/30.000/)).toBeVisible();
  await panel.getByText('Ver vencimientos por día').click();
  await expect(panel.locator('time')).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('school day: conversion distinguishes a reservation, attendance and pending follow-up', async ({ request, page }) => {
  const { operations, classDate, tomorrow } = fixture();
  const { school, enrollment, nextSlot, teacher } = operations;
  const headers = { Authorization: `Bearer ${await accessToken(request, teacher)}` };
  const review = `${api}/dojos/${school}/enrollments/${enrollment}`;
  const report = `${api}/dojos/${school}/enrollment-conversion`;
  const initial = await request.get(report, { headers, params: { from: classDate, until: classDate } });
  expect(await initial.json()).toMatchObject({ received: 1, verified: 1, booked: 0, attended: 0, enrolled: 0 });

  await login(page, teacher);
  await page.goto(`/dojos/${school}/inscripciones/conversion`);
  const card = page.getByRole('article').filter({ hasText: 'Postulante jornada QA' });
  await card.getByLabel('Asistencia a la prueba').selectOption('ATTENDED');
  await expect(card.getByLabel('Asistencia a la prueba')).toHaveValue('ATTENDED');
  await card.getByRole('link', { name: 'Abrir solicitud' }).click();
  await expect(page.getByRole('heading', { name: 'Postulante jornada QA' })).toBeVisible();

  const reserve = await request.post(review + '/trial', { headers, data: { date: tomorrow, slotId: nextSlot } });
  expect(reserve.ok(), await reserve.text()).toBe(true);
  const cancel = await request.post(review + '/trial/cancel', { headers });
  expect(cancel.ok(), await cancel.text()).toBe(true);
  const final = await request.get(report, { headers, params: { from: classDate, until: classDate } });
  expect(await final.json()).toMatchObject({ received: 1, booked: 1, attended: 1, enrolled: 0 });
  const family = { Authorization: `Bearer ${await accessToken(request, operations.guardian)}` };
  expect((await request.get(report, { headers: family, params: { from: classDate, until: classDate } })).status()).toBe(403);
});

test('school day: saved attendance consumes a pass once and a correction restores it', async ({ request, page }) => {
  const { operations, classDate, tomorrow } = fixture();
  const { school, currentSlot, teacher, guardian, students: [student, other] } = operations;
  const headers = { Authorization: `Bearer ${await accessToken(request, teacher)}` };
  const familyHeaders = { Authorization: `Bearer ${await accessToken(request, guardian)}` };
  const passes = `${api}/dojos/${school}/class-passes`;
  const pass = { requestId: randomUUID(), studentId: student.id, sessions: 4, startsOn: classDate, endsOn: tomorrow };
  for (let i = 0; i < 2; i++) {
    const created = await request.post(passes, { headers, data: pass });
    expect(created.ok(), await created.text()).toBe(true);
  }
  expect((await request.get(passes, { headers: familyHeaders, params: { studentId: other.id } })).status()).toBe(403);
  await login(page, teacher);
  await page.goto(`/dojos/${school}/cierre-jornada`);
  const todayClass = page.getByRole('article').filter({ hasText: 'Clase de jornada QA' });
  await expect(todayClass.getByText('1 por registrar', { exact: false })).toBeVisible();
  await expect(page.getByText('Falta asignar un plan de clase.')).toBeVisible();
  await todayClass.getByRole('link', { name: 'Abrir asistencia y cierre' }).click();
  await expect(page).toHaveURL(new RegExp(`date=${classDate}&slot=${currentSlot}`));

  const attendance = `${api}/dojos/${school}/attendance`;
  const mark = async (present: boolean) => {
    const response = await request.post(attendance, {
      headers, data: [{ userId: student.id, date: classDate, slotId: currentSlot, present }],
    });
    expect(response.ok(), await response.text()).toBe(true);
  };
  const familyBalance = async () => {
    const response = await request.get(passes, { headers: familyHeaders, params: { studentId: student.id } });
    expect(response.ok(), await response.text()).toBe(true);
    const rows = await response.json() as Array<{ id: string; used: number; remaining: number }>;
    return rows.filter(row => row.id === pass.requestId);
  };
  await mark(true);
  await mark(true);
  expect(await familyBalance()).toMatchObject([{ used: 1, remaining: 3 }]);
  await page.goto(`/dojos/${school}/cierre-jornada`);
  await expect(todayClass.getByText('Lista completa', { exact: false })).toBeVisible();
  await mark(false);
  expect(await familyBalance()).toMatchObject([{ used: 0, remaining: 4 }]);
});

test('school day: event seats waitlist and promotion are atomic and export to budo once', async ({ request, page }) => {
  const { operations, classDate } = fixture();
  const { school, teacher, students } = operations;
  const headers = { Authorization: `Bearer ${await accessToken(request, teacher)}` };
  const create = await request.post(`${api}/dojos/${school}/events`, {
    headers, data: { title: 'Seminario de jornada QA', date: classDate },
  });
  expect(create.ok(), await create.text()).toBe(true);
  const event = await create.json() as { id: string };
  const admin = `${api}/dojos/${school}/events/${event.id}/registrations`;
  expect((await request.get(`${api}/public/events/${event.id}/registration`)).status()).toBe(404);
  const enable = await request.put(admin, { headers, data: { capacity: 1, open: true } });
  expect(enable.ok(), await enable.text()).toBe(true);
  await page.goto(`/eventos/${event.id}/inscripcion`);
  await expect(page.getByRole('heading', { name: 'Seminario de jornada QA' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Iniciar sesión para inscribirme' })).toBeVisible();

  const identities = await Promise.all(students.map(async student => ({
    studentId: student.id,
    headers: { Authorization: `Bearer ${await accessToken(request, student.email)}` },
  })));
  const url = `${api}/event-registrations/${event.id}/mine`;
  const results = await Promise.all(identities.map(async identity => {
    const response = await request.post(url, { headers: identity.headers, data: { studentId: identity.studentId } });
    expect(response.ok(), await response.text()).toBe(true);
    return { ...identity, ...(await response.json() as { status: string }) };
  }));
  expect(results.map(result => result.status).sort()).toEqual(['CONFIRMED', 'WAITLISTED']);
  const first = results.find(result => result.status === 'CONFIRMED')!;
  const next = results.find(result => result.status === 'WAITLISTED')!;
  expect((await request.delete(`${url}/${first.studentId}`, { headers: first.headers })).ok()).toBe(true);
  const own = await request.get(url, { headers: next.headers });
  expect(await own.json()).toMatchObject([{ studentId: next.studentId, status: 'CONFIRMED' }]);

  expect((await request.put(admin, { headers, data: { capacity: 1, open: false } })).ok()).toBe(true);
  const list = await request.get(admin, { headers });
  const { registrations } = await list.json() as { registrations: Array<{ id: string }> };
  expect(registrations).toHaveLength(1);
  const record = async () => request.post(admin + '/attendance', { headers, data: { registrationIds: [registrations[0].id] } });
  expect(await (await record()).json()).toEqual({ recorded: 1 });
  expect(await (await record()).json()).toEqual({ recorded: 0 });
  const book = await request.get(`${api}/dojos/${school}/budo-records`, { headers });
  expect(await book.text()).toContain('Seminario de jornada QA');
});

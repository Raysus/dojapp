import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { accessToken, api, fixture, login, restrictToLocalNetwork } from './helpers';

test.beforeEach(async ({ context }) => restrictToLocalNetwork(context));

function offsetDay(day: string, offset: number) {
  const date = new Date(day);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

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
    return await response.json();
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

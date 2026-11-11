import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { accessToken, api, fixture, login, restrictToLocalNetwork } from './helpers';

test.beforeEach(async ({ context }) => restrictToLocalNetwork(context));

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

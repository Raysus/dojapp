import { expect, test, type Page } from '@playwright/test';
const dojo = '10000000-0000-4000-8000-000000000001';
const student = '10000000-0000-4000-8000-000000000002';
const call = '10000000-0000-4000-8000-000000000003';
const calledAt = '2026-10-01T12:00:00.000Z';
const secondSchool = '10000000-0000-4000-8000-000000000004';
async function fixture(page: Page, write = false, agreement = true, limited = false, director = false) {
  const state = { agreement, pending: true, writes: 0 };
  const token = `e30.${Buffer.from(JSON.stringify({ sub: 'academic-test', email: 'academic@example.test', role: 'GUARDIAN', type: 'access', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.test`;
  await page.addInitScript(t => localStorage.setItem('token', t), token);
  await page.route('http://127.0.0.1:4173/api/**', async route => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api/, '');
    let json: unknown;
    if (path === '/users/me') json = { id: 'academic-test', role: 'GUARDIAN', email: 'academic@example.test', name: 'Examinador invitado', mustChangePassword: false, emailVerified: true, processorAgreementVersion: state.agreement ? '2026-09-30' : null, processorAgreementAcceptedAt: state.agreement ? calledAt : null };
    else if (path === '/school-functions/mine') json = { assignments: [], academicAssignments: 1, requiresAgreement: !state.agreement };
    else if (path === '/users/me/processor-agreement' && route.request().method() === 'POST') { state.agreement = true; json = { ok: true, processorAgreementAcceptedAt: calledAt, processorAgreementVersion: '2026-09-30' }; }
    else if (path === '/authorization/directory') json = state.agreement ? [
      { id: dojo, name: 'Escuela autorizada de artes marciales', organization: { name: 'Organización A' }, style: { name: 'Shotokan' } },
      ...(director ? [{ id: secondSchool, name: 'Segunda escuela autorizada', organization: { name: 'Organización A' }, style: { name: 'Shotokan' } }] : []),
    ] : [];
    else if (path.endsWith('/checks')) json = { permissions: { 'dojo.directory.read': true, 'exam.board.read': true, 'exam.result.write': write && !limited } };
    else if (path.endsWith('/exam-board')) json = { pending: state.pending ? [{ id: call, canResolve: write, studentId: student, name: 'Alumno autorizado para examen académico', updatedAt: calledAt, calledAt, rubric: null, currentGrade: null, targetGrade: { id: 'grade', name: 'Primer grado', order: 1 } }] : [] };
    else if (path.endsWith('/exam-result') && write) {
      const body = route.request().postDataJSON();
      expect(body).toMatchObject({ result: 'DEFERRED', callId: call, expectedUpdatedAt: calledAt });
      expect(body.requestId).toMatch(/^[a-f0-9-]{36}$/);
      state.pending = false; state.writes++; json = { id: call, status: 'DEFERRED' };
    } else { await route.fulfill({ status: 404, json: { message: 'Optional fixture unavailable' } }); return; }
    await route.fulfill({ json });
  });
  return state;
}
async function openBoard(page: Page) {
  await page.goto('/academico');
  await expect(page.locator('.mobileTopBar-title')).toHaveText('Espacio académico');
  await page.getByRole('combobox').selectOption(dojo);
  await expect(page.getByRole('heading', { name: 'Alumno autorizado para examen académico' })).toBeVisible();
}
test.use({ viewport: { width: 390, height: 844 } });
test('observer opens an authorized board without submission controls', async ({ page }) => {
  const state = await fixture(page); await openBoard(page);
  await expect(page.getByText('Acceso de observación.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Aprobar', exact: true })).toHaveCount(0);
  expect(state.writes).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});
test('examiner submits and refreshes the board on mobile', async ({ page }) => {
  const state = await fixture(page, true); await openBoard(page);
  const consent = page.getByRole('button', { name: 'Entendido', exact: true });
  if (await consent.isVisible()) await consent.click();
  page.on('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Aplazar', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'registrado correctamente' })).toBeVisible();
  await expect(page.getByText('No hay convocatorias pendientes en esta escuela.')).toBeVisible();
  expect(state.writes).toBe(1);
});
test('academic-only guardian can accept the agreement from My functions', async ({ page }) => {
  const state = await fixture(page, false, false); await page.goto('/funciones');
  const consent = page.getByRole('button', { name: 'Entendido', exact: true });
  if (await consent.isVisible()) await consent.click();
  await page.getByRole('link', { name: 'Revisar acuerdo', exact: true }).click();
  await expect(page.getByRole('button', { name: /aceptar/i })).toBeVisible();
  const checkbox = page.getByRole('checkbox'); await checkbox.check();
  await page.getByRole('button', { name: /aceptar/i }).click();
  await expect(page).toHaveURL(/\/funciones$/);
  expect(state.agreement).toBe(true);
  await page.getByRole('link', { name: 'Abrir espacio académico', exact: true }).click();
  await page.getByRole('combobox').selectOption(dojo);
  await expect(page.getByRole('heading', { name: 'Alumno autorizado para examen académico' })).toBeVisible();
});

test('examiner with a call-specific grant can evaluate its row without a school-wide result grant',async({page})=>{const state=await fixture(page,true,true,true);await openBoard(page);const consent=page.getByRole('button',{name:'Entendido',exact:true});if(await consent.isVisible())await consent.click();page.on('dialog',d=>d.accept());await page.getByRole('button',{name:'Aplazar',exact:true}).click();await expect(page.getByText('No hay convocatorias pendientes en esta escuela.')).toBeVisible();expect(state.writes).toBe(1)});

test('organization director switches between authorized schools and resolves a call', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const state = await fixture(page, true, true, false, true);
  await page.goto('/academico');
  const schools = page.getByRole('combobox');
  await expect(schools.getByRole('option', { name: /autorizada/ })).toHaveCount(2);
  await schools.selectOption(secondSchool);
  await expect(page.getByRole('heading', { name: 'Alumno autorizado para examen académico' })).toBeVisible();
  const consent = page.getByRole('button', { name: 'Entendido', exact: true });
  if (await consent.isVisible()) await consent.click();
  page.on('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Aplazar', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'registrado correctamente' })).toBeVisible();
  expect(state.writes).toBe(1);
});

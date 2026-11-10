import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { unzipSync, strFromU8 } from 'fflate';
import { expect, test, type Page } from '@playwright/test';
import { api, fixture, login, accessToken, restrictToLocalNetwork } from './helpers';

test.beforeEach(async ({ context }) => restrictToLocalNetwork(context));

async function assertResponsive(page: Page, width: number) {
  await expect.poll(() => page.evaluate(() => Math.max(document.body.scrollWidth, document.documentElement.scrollWidth))).toBeLessThanOrEqual(width + 1);
  if (width < 769) expect(await page.locator('.dataTable td:not([data-label])').count(), 'Every stacked mobile table cell has a visible label').toBe(0);
}
async function downloadBytes(page: Page, name: string) {
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name, exact: true }).click();
  const download = await pending;
  expect(await download.failure()).toBeNull();
  const path = await download.path();
  expect(path).toBeTruthy();
  return { name: download.suggestedFilename(), bytes: await readFile(path!) };
}

for (const width of [390, 1280]) {
  test('school expansion persists records, exports readable workbooks and fits ' + width + 'px', async ({ page, request }, testInfo) => {
    test.setTimeout(180_000);
    const f = fixture(), school = f.schools[2];
    await page.setViewportSize({ width, height: 900 });
    await login(page);
    const headers = { Authorization: 'Bearer ' + await accessToken(request, f.teacher) };
    const attendanceDate = new Date(Date.parse(f.classDate) - 86400000).toISOString().slice(0, 10);
    const selection = { date: attendanceDate, slotId: f.qrSlotId };
    const current = await request.get(api + '/dojos/' + school + '/attendance', { headers, params: selection });
    expect(current.ok()).toBe(true);
    const rows = await current.json() as Array<{ userId: string; version: number | null }>;
    const saved = await request.post(api + '/dojos/' + school + '/attendance', {
      headers, data: [{ userId: f.studentId, present: true, late: true, expectedVersion: rows.find(row => row.userId === f.studentId)?.version ?? null, ...selection }],
    });
    expect(saved.ok(), await saved.text()).toBe(true);

    await page.goto('/dojos/' + school + '/reportes');
    await expect(page.getByRole('heading', { name: 'Reportes y continuidad', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Alumno QA', exact: true })).toBeVisible();
    await page.getByLabel('Desde', { exact: true }).fill(attendanceDate.slice(0, 7) + '-01');
    await page.getByLabel('Hasta', { exact: true }).fill(attendanceDate);
    await page.getByRole('combobox', { name: 'Alumno', exact: true }).selectOption(f.studentId);
    await page.getByRole('combobox', { name: 'Grupo', exact: true }).selectOption(f.qrSlotId);
    const filtered = page.waitForResponse(response => response.url().includes('/records/report?') && response.url().includes('slotId=') && response.request().method() === 'GET');
    await page.getByRole('button', { name: 'Consultar informe', exact: true }).click();
    expect((await filtered).ok()).toBe(true);
    const student = page.getByRole('row').filter({ has: page.getByRole('button', { name: 'Alumno QA', exact: true }) });
    await expect(student).toContainText('100%');
    await assertResponsive(page, width);
    const csv = await downloadBytes(page, 'Descargar resumen CSV');
    expect(csv.name).toMatch(/\.csv$/);
    expect(csv.bytes.toString('utf8')).toContain('"Alumno"');
    expect(csv.bytes.toString('utf8')).toContain('"Alumno QA"');
    expect(csv.bytes.toString('utf8').charCodeAt(0)).toBe(0xFEFF);
    expect(csv.bytes.toString('utf8').split('\r\n')).toHaveLength(3);
    const xlsx = await downloadBytes(page, 'Descargar Excel');
    expect(xlsx.name).toMatch(/\.xlsx$/);
    const workbook = unzipSync(xlsx.bytes);
    expect(strFromU8(workbook['xl/workbook.xml'])).toContain('name="Asistencia"');
    expect(strFromU8(workbook['xl/workbook.xml'])).toContain('name="Listas"');
    expect(strFromU8(workbook['xl/worksheets/sheet1.xml'])).toContain('Alumno QA');
    expect(strFromU8(workbook['xl/worksheets/sheet2.xml'])).toContain(attendanceDate);
    await page.getByRole('button', { name: 'Alumno QA', exact: true }).click();
    await expect(page.getByRole('heading', { name: /Continuidad de Alumno QA/ })).toBeVisible();
    await assertResponsive(page, width);
    await testInfo.attach('reports-' + width, { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });

    await page.goto('/professor/dojos/' + school);
    await expect(page.getByRole('button', { name: 'Registro rápido', exact: true })).toHaveCount(1);
    await page.getByRole('button', { name: 'Registro rápido', exact: true }).click();
    await page.getByRole('combobox', { name: 'Alumno', exact: true }).selectOption(f.studentId);
    const note = 'Observación administrativa QA ' + randomUUID();
    await page.getByLabel('Observación', { exact: true }).fill(note);
    await page.getByRole('button', { name: 'Guardar registro', exact: true }).click();
    await expect(page.getByText('Observación registrada para el equipo docente.', { exact: true })).toBeVisible();
    await assertResponsive(page, width);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Registro rápido', exact: true })).toHaveCount(1);
    await page.getByRole('button', { name: 'Registro rápido', exact: true }).click();
    await page.getByRole('combobox', { name: 'Alumno', exact: true }).selectOption(f.studentId);
    await page.getByText('Historial de observaciones y justificaciones', { exact: true }).click();
    await expect(page.getByText(note, { exact: true })).toBeVisible();
    await assertResponsive(page, width);
    const persisted = await request.get(api + '/dojos/' + school + '/quick-records', { headers, params: { studentId: f.studentId } });
    expect(persisted.ok()).toBe(true);
    expect(await persisted.json()).toEqual(expect.arrayContaining([expect.objectContaining({ studentId: f.studentId, note, kind: 'OBSERVATION' })]));

    const tournamentTitle = 'Mesa de arbitraje QA ' + width;
    const createdTournament = await request.post(api + '/dojos/' + school + '/tournaments', { headers, data: { title: tournamentTitle, date: f.classDate, hosted: true } });
    expect(createdTournament.ok(), await createdTournament.text()).toBe(true);
    const tournament = await createdTournament.json() as { id: string };
    const screens = [
      { path: '/funciones', title: 'Mis funciones', action: 'Actualizar funciones', ready: 'Responsable de escuela' },
      { path: '/dojos/' + school + '/funciones', title: 'Asignación de funciones', action: 'Actualizar lista', ready: 'Sin funciones adicionales registradas.' },
      { path: '/funciones/escuelas/' + school + '/revision', title: 'Revisión de caja y actividad · Escuela QA participation', action: 'Consultar revisión', ready: 'Movimientos de caja' },
      { path: '/funciones/escuelas/' + school + '/calendario', title: 'Calendario y equipo · Escuela QA participation', action: 'Actualizar calendario', ready: 'Horario habitual' },
      { path: '/dojos/' + school + '/historial/importar', title: 'Importar historial', action: 'Actualizar lotes', ready: 'No hay importaciones confirmadas.' },
      { path: '/funciones/escuelas/' + school + '/torneos/' + tournament.id, title: tournamentTitle, action: 'Actualizar mesa', ready: 'Sin combates dentro del alcance asignado.' },
      { path: '/dojos/' + school + '/conciliacion-bancaria', title: 'Conciliación bancaria', action: 'Descargar plantilla de cartola', ready: '1. Cargar abonos bancarios' },
    ];
    for (const screen of screens) {
      await page.goto(screen.path);
      await expect(page.getByRole('heading', { name: screen.title, exact: true })).toBeVisible();
      await expect(page.getByText(screen.ready, { exact: true }).first()).toBeVisible();
      if (!screen.action.startsWith('Descargar')) await page.getByRole('button', { name: screen.action, exact: true }).click();
      await expect(page.getByRole('alert')).toHaveCount(0);
      await assertResponsive(page, width);
      if (screen.title === 'Asignación de funciones') {
        await expect(page.getByText(/cuenta adulta independiente, fecha de nacimiento registrada y correo verificado/)).toBeVisible();
        await page.getByRole('combobox', { name: 'Función', exact: true }).selectOption('AUDITOR');
        await expect(page.getByText(/Acceso de consulta a informes/)).toBeVisible();
        await expect(page.getByRole('button', { name: 'Guardar asignación', exact: true })).toBeEnabled();
      }
      if (screen.title === 'Importar historial') {
        expect((await downloadBytes(page, 'Descargar plantilla CSV')).name).toBe('plantilla-asistencias.csv');
        await expect(page.getByRole('button', { name: 'Comprobar archivo sin guardar', exact: true })).toBeDisabled();
      }
      if (screen.title === 'Conciliación bancaria') {
        expect((await downloadBytes(page, 'Descargar plantilla de cartola')).name).toBe('plantilla-cartola-abonos.csv');
        await expect(page.getByRole('button', { name: 'Comprobar cartola sin guardar', exact: true })).toBeDisabled();
      }
      await testInfo.attach(screen.title + '-' + width, { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
    }
  });
}

test('new reports, records and delegated workspaces reject accounts without school assignments', async ({ request, page }) => {
  const f = fixture(), school = f.schools[2];
  const from = f.classDate.slice(0, 7) + '-01';
  for (const email of [f.student, f.outsider]) {
    const headers = { Authorization: 'Bearer ' + await accessToken(request, email) };
    for (const path of [
      '/dojos/' + school + '/records/report?from=' + from + '&until=' + f.classDate,
      '/dojos/' + school + '/quick-records',
      '/school-functions/dojos/' + school + '/calendar',
      '/school-functions/dojos/' + school + '/audit?from=' + from + '&until=' + f.classDate,
      '/dojos/' + school + '/functions',
    ]) expect((await request.get(api + path, { headers })).status(), path).toBe(403);
    expect((await request.put(api + '/dojos/' + school + '/functions', {
      headers, data: { email: f.guardian, kind: 'AUDITOR', startDate: f.classDate },
    })).status()).toBe(403);
  }
  await login(page, f.student);
  await page.goto('/dojos/' + school + '/reportes');
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Descargar Excel', exact: true })).toHaveCount(0);
  await page.goto('/funciones');
  await expect(page.getByText(/No tienes funciones de coordinación, auditoría o arbitraje asignadas/)).toBeVisible();
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/encuestas?dojo=' + school);
    await expect(page.getByRole('heading', { name: 'Encuestas de tu escuela', exact: true })).toBeVisible();
    await expect(page.getByText('No hay encuestas disponibles por ahora.', { exact: true })).toBeVisible();
    await assertResponsive(page, width);
    await page.getByRole('link', { name: 'Volver al inicio', exact: true }).click();
  }
});

for (const width of [390,1280]) {
 test('daily search, favorites and resource reservations persist at '+width+'px',async({page,request},testInfo)=>{
  test.setTimeout(120000);
  const f=fixture(),school=f.schools[1];await page.setViewportSize({width,height:900});await login(page);
  await page.goto('/buscar');await page.getByRole('searchbox').fill('Alumno QA');await page.getByRole('button',{name:'Buscar',exact:true}).click();await expect(page.getByRole('link',{name:'Alumno QA',exact:true}).first()).toBeVisible();await assertResponsive(page,width);
  await page.goto('/professor/dojos/'+school);await page.getByRole('button',{name:'Elegir favoritos',exact:true}).click();const favorites=page.getByRole('heading',{name:'Mis accesos rápidos'}).locator('..');await favorites.getByLabel('Horario y grupos',{exact:true}).check();await favorites.getByRole('button',{name:'Guardar accesos',exact:true}).click();await expect(favorites.getByRole('link',{name:'Horario y grupos',exact:true})).toBeVisible();await page.reload();await expect(page.getByRole('heading',{name:'Mis accesos rápidos'}).locator('..').getByRole('link',{name:'Horario y grupos',exact:true})).toBeVisible();
  await page.goto('/dojos/'+school+'/espacios');await expect(page.getByRole('heading',{name:'Espacios y reemplazos',exact:true})).toBeVisible();await page.getByText('Salas y tatamis',{exact:true}).click();const room='Tatami navegador '+width;await page.getByLabel('Nombre del espacio',{exact:true}).fill(room);await page.getByLabel('Capacidad (opcional)',{exact:true}).fill('15');await page.getByRole('button',{name:'Guardar espacio',exact:true}).click();await expect(page.getByText('Espacio guardado.',{exact:true})).toBeVisible();
  const title='Reserva navegador '+width;
  const fill=async(name:string)=>{await page.getByLabel('Nombre de la actividad',{exact:true}).fill(name);await page.getByLabel('Desde',{exact:true}).fill(f.tomorrow);await page.getByLabel('Inicio',{exact:true}).fill(width===390?'13:00':'15:00');await page.getByLabel('Término',{exact:true}).fill(width===390?'14:00':'16:00');await page.getByRole('combobox',{name:'Espacio',exact:true}).selectOption({label:room});await page.getByLabel('Descripción pública para la clase',{exact:true}).fill('Reserva pública para práctica programada')};
  await fill(title);await page.getByRole('button',{name:'Guardar asignación',exact:true}).click();await expect(page.getByText('Asignación guardada. Los conflictos se comprobaron antes de confirmar.',{exact:true})).toBeVisible();await page.reload();await expect(page.getByRole('button',{name:'Editar asignación '+title,exact:true})).toBeVisible();await assertResponsive(page,width);
  await fill('Reserva superpuesta '+width);await page.getByRole('button',{name:'Guardar asignación',exact:true}).click();await expect(page.getByRole('alert')).toContainText('Coinciden');await assertResponsive(page,width);await testInfo.attach('resources-'+width,{body:await page.screenshot({fullPage:true}),contentType:'image/png'});
  const anonymous=await request.get(api+'/dojos/'+school+'/resources');expect(anonymous.status()).toBe(401);const studentHeaders={Authorization:'Bearer '+await accessToken(request,f.student)};expect((await request.get(api+'/dojos/'+school+'/resources',{headers:studentHeaders})).status()).toBe(403);
 });
}

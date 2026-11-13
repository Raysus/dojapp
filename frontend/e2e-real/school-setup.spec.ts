import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import {
  accessToken,
  api,
  fixture,
  login,
  restrictToLocalNetwork,
} from "./helpers";

test("a new teacher creates a free school and opens the setup on mobile", async ({ page, context }) => {
  await restrictToLocalNetwork(context);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const cookieNotice = page.getByRole("button", { name: "Entendido", exact: true });
  if (await cookieNotice.isVisible()) await cookieNotice.click();
  await page.getByRole("link", { name: "Crear mi escuela", exact: true }).click();
  await page.getByLabel("Tu nombre").fill("Profesor que crea una escuela QA");
  await page.getByLabel("Correo", { exact: true }).fill(`alta-${randomUUID()}@example.test`);
  await page.getByLabel(/Contraseña/).fill(fixture().password);
  await page.getByLabel("Nombre de la escuela").fill("Escuela creada desde el sitio QA");
  await page.getByRole("combobox", { name: /Arte marcial/ }).selectOption("Karate");
  const style = page.getByRole("combobox", { name: "Estilo", exact: true });
  if (await style.isVisible()) await style.selectOption({ index: 1 });
  const create = page.getByRole("button", { name: "Crear escuela", exact: true });
  await expect(create).toBeDisabled();
  await page.getByRole("checkbox", { name: /Acepto los Términos/ }).check();
  await create.click();
  await expect(page).toHaveURL(/\/dojos\/[^/]+\/configuracion$/);
  await expect(page.getByLabel("Comuna o ciudad")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test("the platform admin assigns a user to a school and can read the global audit", async ({ page, context, request }) => {
  await restrictToLocalNetwork(context);
  const { admin, outsider, schools } = fixture();
  const adminHeaders = { Authorization: `Bearer ${await accessToken(request, admin)}` };
  const professorHeaders = { Authorization: `Bearer ${await accessToken(request, outsider)}` };
  const user = await request.get(`${api}/users/me`, { headers: professorHeaders });
  expect(user.ok()).toBe(true);
  const { id } = await user.json() as { id: string };
  await login(page, admin);
  await page.goto('/admin?tab=users');
  const assignment = page.locator('.card').filter({ has: page.getByRole('heading', { name: 'Asignar usuario a una escuela' }) });
  await assignment.getByRole('combobox', { name: 'Usuario', exact: true }).selectOption(id);
  await assignment.getByRole('combobox', { name: 'Dojo', exact: true }).selectOption(schools[1]);
  await assignment.getByLabel('Rol en la escuela').selectOption('INSTRUCTOR');
  await assignment.getByRole('button', { name: 'Asignar', exact: true }).click();
  await expect(page.getByText('Usuario asignado a la escuela.')).toBeVisible();
  const list = await request.get(`${api}/admin/users`, { headers: adminHeaders });
  expect(await list.json()).toEqual(expect.arrayContaining([expect.objectContaining({
    id, dojoMemberships: expect.arrayContaining([expect.objectContaining({ role: 'INSTRUCTOR', dojoId: schools[1] })]),
  })]));
  const audit = `${api}/admin/access/audit`;
  expect((await request.get(audit, { headers: professorHeaders })).status()).toBe(403);
  const log = await request.get(audit, { headers: adminHeaders });
  expect(log.ok(), await log.text()).toBe(true);
  expect(await log.json()).toMatchObject({ items: expect.any(Array) });
  const remove = await request.delete(`${api}/admin/users/${id}/dojos/${schools[1]}`, { headers: adminHeaders });
  expect(remove.ok(), await remove.text()).toBe(true);
});

test("guides an empty school through setup, saves between sessions and works at narrow widths", async ({
  page,
  context,
  browser,
}) => {
  await restrictToLocalNetwork(context);
  await login(page);
  const dojoId = fixture().wizardSchools[0];
  await page.goto(`/dojos/${dojoId}/configuracion`);
  await page.getByLabel("Comuna o ciudad").fill("Ñuñoa QA");
  await page
    .getByRole("button", { name: "Guardar y continuar", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Grupos y horarios", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Grupos y horarios", exact: true }),
  ).toBeVisible();
  const otherDevice = await browser.newContext({
    storageState: await context.storageState(),
    viewport: { width: 768, height: 900 },
  });
  await restrictToLocalNetwork(otherDevice);
  const resumed = await otherDevice.newPage();
  await resumed.goto(`/dojos/${dojoId}/configuracion`);
  await expect(
    resumed.getByRole("heading", { name: "Grupos y horarios", exact: true }),
  ).toBeVisible();
  await otherDevice.close();
  await page
    .getByLabel("Nombre y destinatarios")
    .fill("Infantil de prueba, 6 a 12 años");
  await page.getByLabel("Cupos (opcional)").fill("15");
  await page
    .getByRole("button", { name: "Guardar grupo", exact: true })
    .click();
  await expect(
    page.getByText("Infantil de prueba, 6 a 12 años", { exact: true }),
  ).toBeVisible();
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(() =>
        page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      )
      .toBe(true);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("button", { name: "Continuar con modalidad de cobro" })
    .click();
  await page
    .getByRole("combobox", { name: "Modalidad", exact: true })
    .selectOption("FREE");
  await page
    .getByRole("button", { name: "Guardar modalidad y continuar" })
    .click();
  await page
    .getByRole("combobox", { name: "Incorporación de alumnos", exact: true })
    .selectOption("LATER");
  await page
    .getByRole("button", { name: "Guardar elección y revisar" })
    .click();
  await expect(
    page.getByText(
      "Aún no hay alumnos. Puedes preparar la escuela y agregarlos después.",
    ),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Finalizar configuración inicial" })
    .click();
  await expect(
    page.getByText(/La configuración inicial está finalizada/),
  ).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    )
    .toBe(true);
  await page.screenshot({
    path: "test-results-real/setup-review-390.png",
    fullPage: true,
  });
  await page.reload();
  await expect(
    page.getByText(/La configuración inicial está finalizada/),
  ).toBeVisible();
  await page
    .getByRole("button", { name: /^1\s*Escuela y responsable$/ })
    .click();
  await expect(page.getByLabel("Comuna o ciudad")).toHaveValue("Ñuñoa QA");
  await page.setViewportSize({ width: 320, height: 900 });
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    )
    .toBe(true);
  await page.screenshot({
    path: "test-results-real/setup-details-320.png",
    fullPage: true,
  });
});

test("protects school setup and serializes retries without duplicate groups or changes to existing tuition", async ({
  request,
}) => {
  const f = fixture();
  const root = `${api}/dojos/${f.wizardSchools[1]}/setup/wizard`;
  const headers = {
    Authorization: `Bearer ${await accessToken(request, f.teacher)}`,
  };
  const outsider = {
    Authorization: `Bearer ${await accessToken(request, f.outsider)}`,
  };
  const student = {
    Authorization: `Bearer ${await accessToken(request, f.student)}`,
  };
  expect((await request.get(root)).status()).toBe(401);
  expect((await request.get(root, { headers: outsider })).status()).toBe(403);
  expect((await request.get(root, { headers: student })).status()).toBe(403);
  expect(
    (
      await request.put(`${root}/details`, {
        headers: outsider,
        data: { version: 0 },
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.put(`${root}/complete`, { headers, data: { version: 0 } })
    ).status(),
  ).toBe(400);
  expect(
    (
      await request.put(`${root}/class`, {
        headers,
        data: { version: 0, name: "Invalid", weekday: 9, startTime: "18:00" },
      })
    ).status(),
  ).toBe(400);
  const payload = {
    version: 0,
    name: "Clase única",
    weekday: 1,
    startTime: "18:00",
    endTime: "19:00",
    capacity: 10,
  };
  const results = await Promise.all([
    request.put(`${root}/class`, { headers, data: payload }),
    request.put(`${root}/class`, { headers, data: payload }),
  ]);
  expect(results.map((r) => r.status()).sort()).toEqual([200, 409]);
  const state = (await (await request.get(root, { headers })).json()) as {
    version: number;
    classes: unknown[];
  };
  expect(state.classes).toHaveLength(1);
  expect(state.version).toBe(1);
  expect(
    (await request.put(`${root}/class`, { headers, data: payload })).status(),
  ).toBe(409);
  expect(
    (
      await request.put(`${root}/fees`, {
        headers,
        data: { version: 1, amountCents: 32000, dueDay: 5 },
      })
    ).status(),
  ).toBe(200);
  expect(
    (
      await request.put(`${root}/fees`, {
        headers,
        data: { version: 2, amountCents: 0, dueDay: 5 },
      })
    ).status(),
  ).toBe(409);
  const fees = (await (
    await request.get(`${api}/dojos/${f.wizardSchools[1]}/fees`, { headers })
  ).json()) as {
    plans: { amountCents: number }[];
    settings: { autoDues: boolean };
    students: unknown[];
  };
  expect(fees.plans).toHaveLength(1);
  expect(fees.plans[0].amountCents).toBe(32000);
  expect(fees.settings.autoDues).toBe(false);
  expect(fees.students).toHaveLength(0);
});

test("keeps one general fee when setup and the existing fee editor save concurrently", async ({
  request,
}) => {
  const f = fixture();
  const dojoId = f.wizardSchools[2];
  const headers = {
    Authorization: `Bearer ${await accessToken(request, f.teacher)}`,
  };
  const responses = await Promise.all([
    request.put(`${api}/dojos/${dojoId}/setup/wizard/fees`, {
      headers,
      data: { version: 0, amountCents: 32000, dueDay: 5 },
    }),
    request.post(`${api}/dojos/${dojoId}/fees/plans`, {
      headers,
      data: { name: "Mensualidad desde editor", amountCents: 35000 },
    }),
  ]);
  expect([200, 409]).toContain(responses[0].status());
  expect(responses[1].status()).toBe(201);
  const overview = (await (
    await request.get(`${api}/dojos/${dojoId}/fees`, { headers })
  ).json()) as { plans: { isDefault: boolean }[] };
  expect(overview.plans.filter((plan) => plan.isDefault)).toHaveLength(1);
});

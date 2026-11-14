import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { expect, type Page, type APIRequestContext, type BrowserContext } from '@playwright/test';
export type Fixture = {
  wizardSchools: string[];
  admin: string;
  approvingAdmin: string;
  enrollmentReviewer: string;
  teacher: string;
  student: string;
  outsider: string;
  guardian: string;
  requirementId: string;
  examId: string;
  studentId: string;
  schools: string[];
  password: string;
  slugs: string[];
  gradeId: string;
  dueId: string;
  participationSlotId:string; qrSlotId:string; classDate:string; tomorrow:string; theoryExamId:string;
  operations: {
    teacher: string; guardian: string; school: string; currentSlot: string; nextSlot: string; enrollment: string;
    students: Array<{ id: string; email: string }>;
  };
};
export const fixture = (): Fixture =>
  JSON.parse(readFileSync('.tmp/browser-fixture.json', 'utf8')) as Fixture;
export const api = 'http://127.0.0.1:3309';
const savedSessions = new Map<string, Record<string, string>>();
const sessionPath = (email: string) => `.tmp/browser-session-${createHash('sha256').update(email).digest('hex')}.json`;
function savedSession(email: string): Record<string, string> | undefined {
  const existing = savedSessions.get(email);
  if (existing) return existing;
  try { return JSON.parse(readFileSync(sessionPath(email), 'utf8')) as Record<string, string>; }
  catch { return undefined; }
}
export async function login(page: Page, email = fixture().teacher, fresh = false) {
  await page.goto('/login');
  const session = savedSession(email);
  if (session && !fresh) {
    await page.evaluate(values => { for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value); }, session);
    await page.reload();
    await expect(page).toHaveURL(/\/(professor|student|familia|admin)$/);
    return;
  }
  await page.getByRole('button', { name: 'Entendido', exact: true }).click();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(fixture().password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(/\/(professor|student|familia|admin)$/);
  const saved = await page.evaluate(() => ({ ...localStorage }));
  savedSessions.set(email, saved);
  // Real login state survives Playwright worker restarts without repeating password requests.
  writeFileSync(sessionPath(email), JSON.stringify(saved), { mode: 0o600 });
}
const apiTokens = new Map<string, string>();
export async function accessToken(request: APIRequestContext, email: string) {
  const cached = apiTokens.get(email) ?? savedSession(email)?.token;
  if (cached) return cached;
  const fixtureTokens = JSON.parse(readFileSync('.tmp/browser-api-tokens.json', 'utf8')) as Record<string, string>;
  const seededToken = fixtureTokens[email];
  if (seededToken) return seededToken;
  const response = await request.post(`${api}/auth/login`, {
    data: { email, password: fixture().password },
  });
  expect(response.ok(), `Login de cuenta ficticia HTTP ${response.status()}`).toBe(true);
  const token = ((await response.json()) as { access_token: string }).access_token;
  apiTokens.set(email, token);
  return token;
}
export async function serverAttendance(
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

/** A browser QA misconfiguration must never contact an operational API or site. */
export async function restrictToLocalNetwork(context: BrowserContext) {
  await context.route(url => !['127.0.0.1', 'localhost'].includes(url.hostname), route => route.abort('blockedbyclient'));
}

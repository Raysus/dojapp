import { api } from '../api/axios';

export type AdminUser = {
  id: string;
  email: string;
  name: string;
  role: 'ADMIN' | 'PROFESSOR' | 'STUDENT' | 'GUARDIAN';
  createdAt: string;
  dojoMemberships?: { dojoId: string; role: 'STUDENT' | 'INSTRUCTOR' | 'PROFESSOR'; dojo?: { name: string } }[];
  studentGrades?: { dojoId: string; gradeId: string; grade?: { name: string; order: number } }[];
};

export type AdminStats = {
  users: number;
  dojos: number;
  contents: number;
  memberships: number;
  studentContents: number;
  completedStudentContents: number;
  attendances: number;
};

export type AdminStyle = {
  id: string;
  name: string;
  description?: string | null;
  createdAt?: string;
  _count?: { dojos: number; grades: number };
};

export type AdminDojo = {
  id: string;
  name: string;
  styleId: string;
  style?: { id: string; name: string };
  _count?: { memberships: number };
};

export type AdminGrade = { id: string; name: string; order: number; styleId?: string };

export async function getHealth() {
  const res = await api.get('/admin/health');
  return res.data as { ok: boolean; timestamp: string; uptimeSeconds: number };
}

export type AppError = {
  id: string;
  source: 'web' | 'api';
  message: string;
  stack: string | null;
  path: string | null;
  release: string | null;
  userAgent: string | null;
  count: number;
  firstSeenAt: string;
  lastSeenAt: string;
  resolvedAt: string | null;
};

export async function listAppErrors(includeResolved: boolean) {
  const res = await api.get('/errors', { params: includeResolved ? { all: '1' } : undefined });
  return res.data as AppError[];
}

export async function resolveAppError(id: string) {
  await api.post(`/errors/${id}/resolve`);
}

export async function getStats() {
  const res = await api.get('/admin/stats');
  return res.data as AdminStats;
}

export async function listUsers() {
  const res = await api.get('/admin/users');
  return res.data as AdminUser[];
}

export async function createUser(body: {
  email: string;
  password: string;
  name: string;
  role: 'ADMIN' | 'PROFESSOR' | 'STUDENT';
  dojoId?: string;
  dojoRole?: 'STUDENT' | 'INSTRUCTOR' | 'PROFESSOR';
  gradeId?: string;
}) {
  const res = await api.post('/admin/users', body);
  return res.data as AdminUser;
}

export async function assignUserToDojo(userId: string, body: {
  dojoId: string;
  dojoRole: 'STUDENT' | 'INSTRUCTOR' | 'PROFESSOR';
  gradeId?: string;
}) {
  const res = await api.post(`/admin/users/${userId}/assign`, body);
  return res.data as { ok: true };
}

export async function listStyles() {
  const res = await api.get('/admin/styles');
  return res.data as AdminStyle[];
}

export async function createStyle(body: { name: string; description?: string }) {
  const res = await api.post('/admin/styles', body);
  return res.data as AdminStyle;
}

export async function listDojos() {
  const res = await api.get('/admin/dojos');
  return res.data as AdminDojo[];
}

export async function createDojo(body: { name: string; styleId: string }) {
  const res = await api.post('/admin/dojos', body);
  return res.data as AdminDojo;
}

export async function listGrades(dojoId: string) {
  const res = await api.get(`/admin/dojos/${dojoId}/grades`);
  return res.data as AdminGrade[];
}

export async function listGradesByStyle(styleId: string) {
  const res = await api.get(`/admin/styles/${styleId}/grades`);
  return res.data as AdminGrade[];
}

export async function createGrade(body: { styleId: string; name: string; order: number }) {
  const res = await api.post('/admin/grades', body);
  return res.data as AdminGrade;
}

export async function updateGrade(gradeId: string, body: { name: string }) {
  const res = await api.patch(`/admin/grades/${gradeId}`, body);
  return res.data as AdminGrade;
}

export async function createContent(
  dojoId: string,
  body: {
    title: string;
    type: 'PDF' | 'VIDEO' | 'TEXT' | 'LINK';
    url?: string;
    body?: string;
    gradeId?: string;
    staffOnly?: boolean;
  },
) {
  const res = await api.post(`/admin/dojos/${dojoId}/contents`, body);
  return res.data;
}

export type AdminOrganization = {
  id: string;
  slug: string;
  name: string;
  fullName: string | null;
  _count: { dojos: number };
  representatives: Array<{ user: { id: string; name: string; email: string } }>;
};

export async function listOrganizations() {
  const res = await api.get<AdminOrganization[]>('/admin/organizations');
  return res.data;
}

export async function addOrganizationRepresentative(organizationId: string, userId: string) {
  await api.post(`/admin/organizations/${organizationId}/representatives`, { userId });
}

export async function removeOrganizationRepresentative(organizationId: string, userId: string) {
  await api.delete(`/admin/organizations/${organizationId}/representatives/${userId}`);
}

import { MANTENEDOR } from './config.js'

const TOKEN_KEY = 'mantenedor.access'
const REFRESH_KEY = 'mantenedor.refresh'
const API_BASE = `${MANTENEDOR.apiOrigin.replace(/\/$/, '')}/api`

export function getToken() {
  return sessionStorage.getItem(TOKEN_KEY)
}

export function setTokens(tokens) {
  sessionStorage.setItem(TOKEN_KEY, tokens.access_token)
  if (tokens.refresh_token) sessionStorage.setItem(REFRESH_KEY, tokens.refresh_token)
}

export function clearTokens() {
  sessionStorage.removeItem(TOKEN_KEY)
  sessionStorage.removeItem(REFRESH_KEY)
}

export function readSession() {
  const token = getToken()
  if (!token) return null
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    if (payload.exp && payload.exp * 1000 < Date.now()) {
      clearTokens()
      return null
    }
    return payload
  } catch {
    clearTokens()
    return null
  }
}

async function parseError(response) {
  try {
    const data = await response.json()
    if (Array.isArray(data.message)) return data.message.join(' ')
    return data.message || data.error || 'Error de servidor'
  } catch {
    return 'Error de servidor'
  }
}

export async function api(path, init = {}) {
  const headers = { ...(init.headers || {}) }
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  if (init.body && !(init.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json'
  }

  const response = await fetch(`${API_BASE}${path}`, { ...init, headers })
  if (response.status === 204) return null
  if (!response.ok) throw new Error(await parseError(response))
  const text = await response.text()
  return text ? JSON.parse(text) : null
}

export function login(email, password) {
  return api('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  }).then((tokens) => {
    setTokens(tokens)
    const session = readSession()
    if (session?.role !== 'ADMIN') {
      clearTokens()
      throw new Error('Esta consola es solo para admin de Dojirapp')
    }
    return session
  })
}

export const ops = {
  meta: () => api('/admin/meta'),
  stats: () => api('/admin/stats'),
  users: () => api('/admin/users'),
  createUser: (body) => api('/admin/users', { method: 'POST', body: JSON.stringify(body) }),
  updateUser: (id, body) => api(`/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteUser: (id) => api(`/admin/users/${id}`, { method: 'DELETE' }),
  assign: (id, body) => api(`/admin/users/${id}/assign`, { method: 'POST', body: JSON.stringify(body) }),
  unassign: (id, dojoId) => api(`/admin/users/${id}/dojos/${dojoId}`, { method: 'DELETE' }),
  styles: () => api('/admin/styles'),
  createStyle: (body) => api('/admin/styles', { method: 'POST', body: JSON.stringify(body) }),
  updateStyle: (id, body) => api(`/admin/styles/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteStyle: (id) => api(`/admin/styles/${id}`, { method: 'DELETE' }),
  grades: (styleId) => api(`/admin/styles/${styleId}/grades`),
  createGrade: (body) => api('/admin/grades', { method: 'POST', body: JSON.stringify(body) }),
  updateGrade: (id, body) => api(`/admin/grades/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteGrade: (id) => api(`/admin/grades/${id}`, { method: 'DELETE' }),
  organizations: () => api('/admin/organizations'),
  createOrganization: (body) => api('/admin/organizations', { method: 'POST', body: JSON.stringify(body) }),
  updateOrganization: (id, body) => api(`/admin/organizations/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  dojos: () => api('/admin/dojos'),
  createDojo: (body) => api('/admin/dojos', { method: 'POST', body: JSON.stringify(body) }),
  updateDojo: (id, body) => api(`/admin/dojos/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  contents: () => api('/admin/contents'),
  createContent: (dojoId, body) =>
    api(`/admin/dojos/${dojoId}/contents`, { method: 'POST', body: JSON.stringify(body) }),
  plans: () => api('/admin/billing/plans'),
  billingDojos: () => api('/admin/billing/dojos'),
  inquiries: () => api('/admin/billing/inquiries'),
  assignPlan: (dojoId, planId) =>
    api(`/admin/billing/dojos/${dojoId}`, { method: 'PATCH', body: JSON.stringify({ planId }) }),
  privacyRequests: () => api('/privacy/requests'),
  resolvePrivacy: (id) => api(`/privacy/requests/${id}/resolve`, { method: 'PATCH' }),
}

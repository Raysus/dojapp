let viewSignal
export function setViewSignal(signal) { viewSignal = signal }
let session = null

export function readSession() { return session }
export function clearTokens() { session = null }

export async function api(path, init = {}) {
  const headers = { ...(init.headers || {}) }
  if (init.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json'
  const signal = !path.startsWith('/session') && (!init.method || init.method === 'GET') ? viewSignal : undefined
  const response = await fetch(path.startsWith('/session') ? path : `/api${path}`, { ...init, headers, credentials: 'same-origin', signal: init.signal || signal })
  if (response.status === 204) return null
  const data = await response.json().catch(error => { if (signal?.aborted) throw error; return {} })
  signal?.throwIfAborted()
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/session')) {
      session = null
      window.location.replace('/')
    }
    throw new Error(Array.isArray(data.message) ? data.message.join(' ') : data.error || data.message || 'No se pudo completar la solicitud')
  }
  return data
}

export async function loadSession() {
  try { session = await api('/session'); return session } catch { session = null; return null }
}
export function login(email, password) {
  return api('/session/login', { method: 'POST', body: JSON.stringify({ email, password }) })
}
export function loginMfa(mfa_token, code) {
  return api('/session/mfa', { method: 'POST', body: JSON.stringify({ mfa_token, code }) })
}
export async function logout() {
  try { await api('/session/logout', { method: 'POST', body: '{}' }) }
  finally { session = null; window.location.replace('/') }
}

export const ops = {
  decideAccessGrant: (id,decision,reason) => api(`/admin/access/grants/${id}/${decision}`, {method:'POST',body:JSON.stringify({reason})}),
  accessAlerts: () => api('/admin/access/alerts'),
  acknowledgeAccessAlert: id => api(`/admin/access/alerts/${id}/acknowledge`, {method:'POST',body:'{}'}),
  accessExamCalls: id => api(`/admin/access/exam-calls/${id}`),
  accessCatalog: () => api('/admin/access/catalog'),
  accessGrants: ({ pending = false } = {}) => api('/admin/access/grants' + (pending ? '?pending=1' : '')),
  createAccessGrant: body => api('/admin/access/grants', { method: 'POST', body: JSON.stringify(body) }),
  revokeAccessGrant: id => api(`/admin/access/grants/${id}/revoke`, { method: 'PATCH', body: '{}' }),
  accessCheck: (userId, dojoId) => api(`/admin/access/check/${userId}/${dojoId}`),
  accessAudit: (params = {}) => api('/admin/access/audit?' + new URLSearchParams(params)),
  registryUsers: (params = {}) => api('/admin/registry/users?' + new URLSearchParams(params)),
  registryUser: id => api('/admin/registry/users/' + encodeURIComponent(id)),
  registrySummary: () => api('/admin/registry/summary'),
  monitor: () => api('/admin/operations/monitor'),
  operationSummary: () => api('/admin/operations/summary'),
  telemetry: () => api('/admin/operations/telemetry'),
  tickets: (params = {}) => api('/admin/operations/tickets?' + new URLSearchParams(params)),
  ticket: id => api('/admin/operations/tickets/' + encodeURIComponent(id)),
  createTicket: body => api('/admin/operations/tickets', { method: 'POST', body: JSON.stringify(body) }),
  updateTicket: (id, body) => api('/admin/operations/tickets/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify(body) }),
  annotations: () => api('/admin/operations/annotations'),
  annotate: (resource, body) => api('/admin/operations/annotations/' + resource, { method: 'PATCH', body: JSON.stringify(body) }),
  sessions: () => api('/admin/operations/sessions'),
  revokeSession: id => api('/admin/operations/sessions/' + encodeURIComponent(id) + '/revoke', { method: 'POST', body: '{}' }),
  recordExport: (kind, rows) => api('/admin/operations/exports', { method: 'POST', body: JSON.stringify({ kind, rows }) }),
  errors: (all = false) => api('/errors' + (all ? '?all=1' : '')),
  resolveError: id => api('/errors/' + encodeURIComponent(id) + '/resolve', { method: 'POST', body: '{}' }),
  finance: month => api('/admin/payment-commissions?month=' + encodeURIComponent(month)),
  refreshPayment: id => api('/admin/payment-commissions/' + encodeURIComponent(id) + '/refresh', { method: 'POST', body: '{}' }),
  history: (params = {}) => api('/admin/history?' + new URLSearchParams(params)),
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
  updatePlanPrice: (slug, priceCents) => api(`/admin/billing/plans/${encodeURIComponent(slug)}/price`, {
    method: 'PATCH', body: JSON.stringify({ priceCents }),
  }),
  paymentFee: () => api('/admin/billing/payment-fee'),
  updatePaymentFee: (feeBasisPoints) => api('/admin/billing/payment-fee', {
    method: 'PATCH', body: JSON.stringify({ feeBasisPoints }),
  }),
  billingDojos: () => api('/admin/billing/dojos'),
  inquiries: () => api('/admin/billing/inquiries'),
  assignPlan: (dojoId, planId) =>
    api(`/admin/billing/dojos/${dojoId}`, { method: 'PATCH', body: JSON.stringify({ planId }) }),
  privacyRequests: () => api('/privacy/requests'),
  resolvePrivacy: (id) => api(`/privacy/requests/${id}/resolve`, { method: 'PATCH' }),
  oikkaAffiliations: (status = '') => api('/admin/oikka-affiliations' + (status ? '?status=' + encodeURIComponent(status) : '')),
  oikkaAffiliationSummary: () => api('/admin/oikka-affiliations/summary'),
  forwardOikkaAffiliation: (id, recipient) => api(`/admin/oikka-affiliations/${encodeURIComponent(id)}/forward`, { method: 'POST', body: JSON.stringify({ recipient }) }),
  updateOikkaAffiliation: (id, status) => api(`/admin/oikka-affiliations/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
}

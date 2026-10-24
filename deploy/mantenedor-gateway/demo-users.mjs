/** Reserved sample identities only; never match an ordinary user's name. */
export function isDemoUser(user) {
  const email = String(user?.email || '').trim().toLowerCase()
  return email.endsWith('@demo.dojirapp.cl')
    || /^demo\.[a-z0-9._-]+@dojirapp\.cl$/.test(email)
    || ['alumno@dojo.cl', 'sensei@dojo.cl', 'admin@dojo.cl'].includes(email)
}
export function maintainerUsers(users) { return users.filter(user => !isDemoUser(user)) }

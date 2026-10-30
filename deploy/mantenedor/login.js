import { login, loginMfa, loadSession } from './api.js?v=9'
const form = document.querySelector('#entry-form')
const button = document.querySelector('#entry-submit')
const error = document.querySelector('#entry-error')
const mfa = document.querySelector('#entry-mfa')
const back = document.querySelector('#entry-back')
const next = new URLSearchParams(location.search).get('next')
const destination = ['oikka', 'isshin'].includes(next) ? '/sso/' + next : '/app'
let challenge = null
// Remove browser tokens from the previous implementation; sessions now use an HttpOnly cookie.
try {
  sessionStorage.removeItem('mantenedor.access')
  sessionStorage.removeItem('mantenedor.refresh')
} catch { /* Storage may be disabled; authentication uses an HttpOnly cookie. */ }
form.addEventListener('submit', async event => {
  event.preventDefault()
  if (button.disabled) return
  error.hidden = true
  button.disabled = true
  button.textContent = 'Verificando…'
  try {
    const data = new FormData(form)
    const result = challenge ? await loginMfa(challenge, data.get('code')) : await login(data.get('email'), data.get('password'))
    if (result.mfa_required) {
      challenge = result.mfa_token
      mfa.hidden = false
      back.hidden = false
      form.elements.code.required = true
      form.elements.email.readOnly = true
      form.elements.password.value = ''
      form.elements.password.required = false
      form.elements.password.closest('label').hidden = true
      form.elements.code.focus()
    } else { form.reset(); location.replace(destination) }
  } catch (e) { error.textContent = e.message; error.hidden = false }
  finally { button.disabled = false; button.textContent = challenge ? 'Verificar y entrar' : 'Iniciar sesión →' }
})
back.addEventListener('click', () => location.reload())

button.disabled = false
if (await loadSession()) location.replace(destination)

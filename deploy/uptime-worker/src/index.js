const TARGETS = [
  { name: 'Dojirapp (web)', url: 'https://dojirapp.cl/', expect: '<html' },
  { name: 'Dojirapp (API)', url: 'https://dojirapp.cl/api/health', expect: '"ok"' },
  { name: 'Isshin Ryu Temuco', url: 'https://isshinryutemuco.cl/api/news', expect: '[' },
  { name: 'OIKKA Chile', url: 'https://oikkaisshinryuchile.com/api/news', expect: '[' },
]

const TIMEOUT_MS = 10_000
const RETRY_DELAY_MS = 5_000
const REMINDER_MS = 60 * 60 * 1000
const STATE_KEY = 'state'

async function probe(target) {
  try {
    const res = await fetch(target.url, {
      headers: { 'User-Agent': 'dojirapp-uptime/1.0' },
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    const body = await res.text()
    if (res.status !== 200) return `HTTP ${res.status}`
    if (!body.includes(target.expect)) return 'respuesta inesperada'
    return null
  } catch (err) {
    return err?.name === 'TimeoutError' ? `sin respuesta en ${TIMEOUT_MS / 1000} s` : String(err?.message ?? err)
  }
}

async function check(target) {
  const first = await probe(target)
  if (!first) return null
  await new Promise((r) => setTimeout(r, RETRY_DELAY_MS))
  return probe(target)
}

async function sendMail(env, subject, text) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.MAIL_FROM, to: [env.ALERT_TO], subject, text }),
  })
  if (!res.ok) console.error('Resend', res.status, await res.text())
}

function fmt(iso) {
  return new Date(iso).toLocaleString('es-CL', { timeZone: 'America/Santiago' })
}

async function run(env) {
  const now = new Date().toISOString()
  const prev = (await env.STATE.get(STATE_KEY, 'json')) ?? { down: {}, lastAlert: null }
  const results = await Promise.all(TARGETS.map(async (t) => ({ t, error: await check(t) })))

  const down = {}
  const newlyDown = []
  const recovered = []
  for (const { t, error } of results) {
    if (error) {
      down[t.name] = { since: prev.down[t.name]?.since ?? now, error, url: t.url }
      if (!prev.down[t.name]) newlyDown.push(t.name)
    } else if (prev.down[t.name]) {
      recovered.push(t.name)
    }
  }

  const stillDown = Object.keys(down)
  const reminderDue =
    stillDown.length > 0 && !newlyDown.length && prev.lastAlert && Date.parse(now) - Date.parse(prev.lastAlert) >= REMINDER_MS
  let lastAlert = stillDown.length ? prev.lastAlert : null

  if (newlyDown.length || reminderDue) {
    const lines = stillDown.map((n) => `- ${n}: ${down[n].error} (desde ${fmt(down[n].since)})\n  ${down[n].url}`)
    const subject = reminderDue
      ? `Sigue caído: ${stillDown.join(', ')}`
      : `Caído: ${newlyDown.join(', ')}`
    await sendMail(env, subject, `Sitios sin responder:\n\n${lines.join('\n')}\n\nRevisión cada 5 minutos desde Cloudflare.`)
    lastAlert = now
  }
  if (recovered.length) {
    const rest = stillDown.length ? `\n\nAún caídos: ${stillDown.join(', ')}` : ''
    await sendMail(env, `Restablecido: ${recovered.join(', ')}`, `Volvieron a responder: ${recovered.join(', ')} (${fmt(now)}).${rest}`)
  }

  const changed = JSON.stringify(Object.keys(prev.down).sort()) !== JSON.stringify(stillDown.sort()) || lastAlert !== prev.lastAlert
  if (changed) await env.STATE.put(STATE_KEY, JSON.stringify({ down, lastAlert }))
}

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(run(env))
  },
}

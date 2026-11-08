const TARGETS = [
  { name: 'Dojirapp (web)', url: 'https://dojirapp.cl/', kind: 'html' },
  { name: 'Dojirapp (API)', url: 'https://dojirapp.cl/api/health', kind: 'health' },
  { name: 'Isshin Ryu Temuco', url: 'https://isshinryutemuco.cl/api/news', kind: 'news' },
  { name: 'OIKKA Chile', url: 'https://oikkaisshinryuchile.com/api/news', kind: 'news' },
]

// Cron runs from whichever Cloudflare colo is idle (often far from Chile), so a single slow
// cycle is common; only alert after consecutive failed cycles.
const TIMEOUT_MS = 20_000
const RETRY_DELAY_MS = 5_000
const FAILS_TO_ALERT = 2
const REMINDER_MS = 60 * 60 * 1000
const STATE_KEY = 'state'

export async function probe(target, request = fetch) {
  try {
    const res = await request(target.url, {
      headers: { 'User-Agent': 'dojirapp-uptime/1.0' },
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'manual',
    })
    const body = await res.text()
    if (res.status !== 200) return `HTTP ${res.status}`
    if (target.kind === 'html') {
      if (!/<html(?:\s|>)/i.test(body) || !/id=["']root["']/.test(body)) return 'respuesta inesperada'
    } else {
      let value
      try { value = JSON.parse(body) } catch { return 'respuesta inesperada' }
      if (target.kind === 'health' ? value?.status !== 'ok' : !Array.isArray(value)) return 'respuesta inesperada'
    }
    return null
  } catch (err) {
    // Provider/network exceptions can contain credentials or response fragments.
    return err?.name === 'TimeoutError' ? `sin respuesta en ${TIMEOUT_MS / 1000} s` : 'error de conexión'
  }
}

async function check(target, request, pause) {
  const first = await probe(target, request)
  if (!first) return null
  await pause(RETRY_DELAY_MS)
  return probe(target, request)
}

async function sendMail(env, subject, text, request) {
  const res = await request('https://api.resend.com/emails', {
    method: 'POST',
    redirect: 'manual',
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.MAIL_FROM, to: [env.ALERT_TO], subject, text }),
  })
  if (!res.ok) throw new Error(`No se pudo entregar la alerta: HTTP ${res.status}`)
}

function fmt(iso) {
  return new Date(iso).toLocaleString('es-CL', { timeZone: 'America/Santiago' })
}

export async function run(env, { clock = Date.now, request = fetch, pause = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  const now = new Date(clock()).toISOString()
  const prev = (await env.STATE.get(STATE_KEY, 'json')) ?? { down: {}, lastAlert: null }
  const prevFails = prev.fails ?? {}
  const results = await Promise.all(TARGETS.map(async (t) => ({ t, error: await check(t, request, pause) })))

  const down = {}
  const fails = {}
  const newlyDown = []
  const recovered = []
  for (const { t, error } of results) {
    if (error) {
      const since = prev.down[t.name]?.since ?? prevFails[t.name]?.since ?? now
      const count = Math.min((prevFails[t.name]?.count ?? 0) + 1, FAILS_TO_ALERT)
      fails[t.name] = { count, since }
      if (prev.down[t.name] || count >= FAILS_TO_ALERT) {
        down[t.name] = { since, error, url: t.url }
        if (!prev.down[t.name]) newlyDown.push(t.name)
      }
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
    await sendMail(env, subject, `Sitios sin responder:\n\n${lines.join('\n')}\n\nRevisión cada 5 minutos desde Cloudflare.`, request)
    lastAlert = now
  }
  if (recovered.length) {
    const rest = stillDown.length ? `\n\nAún caídos: ${stillDown.join(', ')}` : ''
    await sendMail(env, `Restablecido: ${recovered.join(', ')}`, `Volvieron a responder: ${recovered.join(', ')} (${fmt(now)}).${rest}`, request)
  }

  // 288 writes/day. This heartbeat also proves that the independent cron is running.
  // Commit alert state only after delivery succeeds, so a failed delivery is retried.
  await env.STATE.put(STATE_KEY, JSON.stringify({ down, fails, lastAlert, lastRunAt: now }))
}

const BACKUP_ALERT_KEY = 'backupAlert'
const backupCalendar = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
})

/** Hourly: the server uploads one backup a day; warn once a day while none is recent. */
export async function checkBackups(env, { clock = Date.now, request = fetch } = {}) {
  const now = clock()
  if (!env.BACKUPS || new Date(now).getUTCMinutes() >= 5) return
  const { year, month, day, hour } = Object.fromEntries(backupCalendar.formatToParts(now).map(({ type, value }) => [type, value]))
  const today = `${year}-${month}-${day}`
  const yesterday = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day) - 1)).toISOString().slice(0, 10)
  // Allow the previous day's 03:30 capture until 09:30 in Chile. The hourly
  // check first enforces today's capture at 10:00 local time.
  const required = Number(hour) < 10 ? yesterday : today
  let cursor, newest = null
  const seen = new Set()
  do {
    const page = await env.BACKUPS.list({ prefix: 'dojirapp-', ...(cursor ? { cursor } : {}) })
    for (const key of page.keys) {
      const capture = /^dojirapp-(\d{4}-\d{2}-\d{2})\.sql\.gz\.gpg$/.exec(key.name)?.[1]
      if (!capture || capture > today || (newest && capture <= newest)) continue
      const at = Date.parse(capture)
      if (Number.isFinite(at) && new Date(at).toISOString().slice(0, 10) === capture) newest = capture
    }
    if (page.list_complete !== false) break
    if (!page.cursor || seen.has(page.cursor)) throw new Error('Paginación de respaldos inválida')
    cursor = page.cursor
    seen.add(cursor)
  } while (cursor)
  if (newest && newest >= required) return

  const lastAlert = await env.STATE.get(BACKUP_ALERT_KEY)
  if (lastAlert && now - Date.parse(lastAlert) < 24 * 60 * 60 * 1000) return
  const since = newest ? `La última copia se capturó el ${newest}.` : 'No hay ninguno guardado.'
  await sendMail(
    env,
    'Respaldo de Dojirapp atrasado',
    `No llegó el respaldo diario de la base de datos a la copia externa. ${since}\n\nRevisa el servidor: journalctl -t dojirapp-db-backup`, request,
  )
  await env.STATE.put(BACKUP_ALERT_KEY, new Date(now).toISOString())
}

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(Promise.all([run(env), checkBackups(env)]))
  },
}

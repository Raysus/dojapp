import { useEffect, useMemo, useState, type FormEvent } from 'react'
import axios from 'axios'
import { Link, useParams } from 'react-router-dom'
import { APP_NAME } from '../brand'
import PublicShell from '../components/PublicShell'
import LoadingCard from '../components/ui/LoadingCard'
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus'
import { slotTimeLabel, weekdayLabel } from '../platform/schedule'
import { getPublicSchool, requestTrial, type PublicSchool } from '../services/schoolPage.service'
import { apiErrorMessage } from '../utils/apiError'

type TrialForm = {
  name: string
  email: string
  phone: string
  forChild: boolean
  age: string
  slotId: string
  message: string
  consent: boolean
  website: string
}

const EMPTY_FORM: TrialForm = {
  name: '',
  email: '',
  phone: '',
  forChild: false,
  age: '',
  slotId: '',
  message: '',
  consent: false,
  website: '',
}

function trialError(error: unknown) {
  if (axios.isAxiosError(error) && error.response?.status === 429) {
    return 'Llegaron varias solicitudes seguidas desde aquí. Espera un minuto y vuelve a intentarlo.'
  }
  return getNetworkErrorMessage(error) ?? apiErrorMessage(error) ?? 'No se pudo enviar. Inténtalo de nuevo.'
}

export default function SchoolPublicPage() {
  const { slug = '' } = useParams()
  const [school, setSchool] = useState<PublicSchool | null>(null)
  const [missing, setMissing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [form, setForm] = useState<TrialForm>(EMPTY_FORM)
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    getPublicSchool(slug)
      .then(data => {
        if (alive) setSchool(data)
      })
      .catch(e => {
        if (!alive) return
        if (axios.isAxiosError(e) && e.response?.status === 404) setMissing(true)
        else setLoadError(getNetworkErrorMessage(e) ?? 'No se pudo cargar la página. Inténtalo de nuevo.')
      })
    return () => {
      alive = false
    }
  }, [slug])

  useEffect(() => {
    document.title = school ? `${school.name} · ${APP_NAME}` : APP_NAME
  }, [school])

  const days = useMemo(() => {
    if (!school) return []
    const byDay = new Map<number, PublicSchool['slots']>()
    for (const slot of school.slots) byDay.set(slot.weekday, [...(byDay.get(slot.weekday) ?? []), slot])
    return [...byDay.entries()].map(([weekday, slots]) => ({ weekday, slots }))
  }, [school])

  const set = <K extends keyof TrialForm>(key: K, value: TrialForm[K]) =>
    setForm(prev => ({ ...prev, [key]: value }))

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!school) return
    if (!form.email.trim() && !form.phone.trim()) {
      setError('Deja un correo o un teléfono para que la escuela te responda.')
      return
    }
    setSending(true)
    setError(null)
    try {
      await requestTrial(school.slug, {
        name: form.name.trim(),
        email: form.email.trim() || null,
        phone: form.phone.trim() || null,
        forChild: form.forChild,
        age: form.age ? Number(form.age) : null,
        slotId: form.slotId || null,
        message: form.message.trim() || null,
        consent: form.consent,
        website: form.website,
      })
      setSent(true)
    } catch (err) {
      setError(trialError(err))
    } finally {
      setSending(false)
    }
  }

  if (missing) {
    return (
      <PublicShell>
        <section className="publicHero">
          <p className="kicker">Escuela</p>
          <h1 className="schoolHero-title">No encontramos esta página</h1>
          <p>Puede que la escuela la haya ocultado o que el enlace esté incompleto.</p>
        </section>
        <Link className="button" to="/">
          Conocer {APP_NAME}
        </Link>
      </PublicShell>
    )
  }

  if (!school) {
    return (
      <PublicShell>
        {loadError ? (
          <div className="alert error">{loadError}</div>
        ) : (
          <LoadingCard message="Cargando la escuela…" />
        )}
      </PublicShell>
    )
  }

  const place = [school.address, school.city].filter(Boolean).join(', ')
  const mapUrl = place ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}` : null
  const waUrl = school.whatsapp
    ? `https://wa.me/${school.whatsapp}?text=${encodeURIComponent(
        `Hola, vi la página de ${school.name} y quiero saber más.`,
      )}`
    : null
  const hasContact = Boolean(waUrl || school.email || school.instagram || place)

  return (
    <PublicShell>
      <section className="publicHero schoolHero">
        <p className="kicker">
          {school.style}
          {school.organization ? ` · ${school.organization}` : ''}
          {school.city ? ` · ${school.city}` : ''}
        </p>
        <h1 className="schoolHero-title">{school.name}</h1>
        {school.enrollmentOpen ? (
          <Link className="button" to={`/e/${school.slug}/inscripcion`}>
            Inscribirme / Inscribir a mi hijo
          </Link>
        ) : null}
        {school.trialOpen ? (
          <p>
            Ven a probar una clase. Déjanos tus datos y la escuela te escribe.
          </p>
        ) : null}
        {school.trialOpen ? (
          <a className="button" href="#clase-de-prueba">
            Pedir clase de prueba
          </a>
        ) : null}
      </section>

      {school.demo ? (
        <div className="alert warning">
          Esta es una escuela de ejemplo para conocer {APP_NAME}. Puedes mirar todo, pero la solicitud no se
          envía.
        </div>
      ) : null}

      <div className="schoolPage">
        <div className="schoolInfo">
          {school.about ? (
            <article className="card stack">
              <h3>La escuela</h3>
              {school.about.split(/\n{2,}/).map((para, i) => (
                <p key={i} className="schoolAbout">
                  {para}
                </p>
              ))}
            </article>
          ) : null}

          {days.length ? (
            <article className="card stack">
              <h3>Horario</h3>
              <dl className="schoolSchedule">
                {days.map(day => (
                  <div key={day.weekday} className="schoolSchedule-day">
                    <dt>{weekdayLabel(day.weekday)}</dt>
                    <dd>
                      {day.slots.map(slot => (
                        <span key={slot.id}>
                          {slotTimeLabel(slot)} · {slot.name}
                        </span>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </article>
          ) : null}

          {hasContact ? (
            <article className="card stack">
              <h3>Contacto</h3>
              <ul className="schoolContact">
                {place ? (
                  <li>
                    {mapUrl ? (
                      <a href={mapUrl} target="_blank" rel="noreferrer">
                        {place}
                      </a>
                    ) : (
                      place
                    )}
                  </li>
                ) : null}
                {waUrl ? (
                  <li>
                    <a href={waUrl} target="_blank" rel="noreferrer">
                      Escribir por WhatsApp
                    </a>
                  </li>
                ) : null}
                {school.email ? (
                  <li>
                    <a href={`mailto:${school.email}`}>{school.email}</a>
                  </li>
                ) : null}
                {school.instagram ? (
                  <li>
                    <a href={`https://instagram.com/${school.instagram}`} target="_blank" rel="noreferrer">
                      @{school.instagram}
                    </a>
                  </li>
                ) : null}
              </ul>
            </article>
          ) : null}
        </div>

        {school.trialOpen ? (
          <article className="card stack" id="clase-de-prueba">
            <h3>Clase de prueba</h3>
            {sent ? (
              <div className="alert success">
                Solicitud enviada a {school.name}. La escuela se pondrá en contacto contigo para coordinar la clase.
              </div>
            ) : (
              <form className="stack" onSubmit={onSubmit}>
                <div className="schoolWho" role="radiogroup" aria-label="¿Para quién es la clase?">
                  <label className={!form.forChild ? 'is-selected' : undefined}>
                    <input
                      type="radio"
                      name="forChild"
                      checked={!form.forChild}
                      onChange={() => set('forChild', false)}
                    />
                    Para mí
                  </label>
                  <label className={form.forChild ? 'is-selected' : undefined}>
                    <input
                      type="radio"
                      name="forChild"
                      checked={form.forChild}
                      onChange={() => set('forChild', true)}
                    />
                    Para mi hijo o hija
                  </label>
                </div>
                <div className="formGrid">
                  <label className="fieldLabel">
                    {form.forChild ? 'Tu nombre' : 'Nombre'}
                    <input
                      className="input"
                      required
                      minLength={2}
                      maxLength={80}
                      autoComplete="name"
                      value={form.name}
                      onChange={e => set('name', e.target.value)}
                    />
                  </label>
                  <label className="fieldLabel">
                    {form.forChild ? 'Edad de tu hijo o hija' : 'Edad'}
                    <input
                      className="input"
                      type="number"
                      inputMode="numeric"
                      min={3}
                      max={99}
                      value={form.age}
                      onChange={e => set('age', e.target.value)}
                    />
                  </label>
                  <label className="fieldLabel">
                    Teléfono o WhatsApp
                    <input
                      className="input"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      value={form.phone}
                      onChange={e => set('phone', e.target.value)}
                      placeholder="+56 9 1234 5678"
                    />
                  </label>
                  <label className="fieldLabel">
                    Correo
                    <input
                      className="input"
                      type="email"
                      autoComplete="email"
                      maxLength={120}
                      value={form.email}
                      onChange={e => set('email', e.target.value)}
                    />
                  </label>
                  {school.slots.length ? (
                    <label className="fieldLabel">
                      Horario que te acomoda
                      <select
                        className="input"
                        value={form.slotId}
                        onChange={e => set('slotId', e.target.value)}
                      >
                        <option value="">Cualquiera</option>
                        {school.slots.map(slot => (
                          <option key={slot.id} value={slot.id}>
                            {slot.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : null}
                </div>
                <label className="fieldLabel">
                  Algo que la escuela deba saber (opcional)
                  <textarea
                    className="input"
                    rows={3}
                    maxLength={500}
                    value={form.message}
                    onChange={e => set('message', e.target.value)}
                    placeholder="Experiencia previa, lesiones, dudas."
                  />
                </label>
                <label className="schoolHoneypot" aria-hidden="true">
                  Sitio web
                  <input
                    tabIndex={-1}
                    autoComplete="off"
                    value={form.website}
                    onChange={e => set('website', e.target.value)}
                  />
                </label>
                <label className="fieldLabel consentGuardian">
                  <input
                    type="checkbox"
                    required
                    checked={form.consent}
                    onChange={e => set('consent', e.target.checked)}
                  />
                  <span>
                    Acepto que {school.name} use estos datos solo para responder esta solicitud. No se
                    publican ni se comparten, y se borran a los 6 meses. Más en la{' '}
                    <Link to="/privacidad">política de privacidad</Link>.
                  </span>
                </label>
                {error ? <div className="alert error">{error}</div> : null}
                <button className="button" type="submit" disabled={sending || school.demo}>
                  {sending ? 'Enviando…' : 'Pedir clase de prueba'}
                </button>
              </form>
            )}
          </article>
        ) : null}
      </div>

      <p className="muted schoolPowered">
        Página hecha con <Link to="/">{APP_NAME}</Link>, la app para escuelas de artes marciales.
      </p>
    </PublicShell>
  )
}

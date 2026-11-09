import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { APP_NAME, formatPlanPrice, formatSeatCap, planCta, planHref } from '../brand'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus'
import {
  listPublicPlans,
  submitBillingInquiry,
  type PublicBillingPlan,
} from '../services/billing.service'
import PublicShell from '../components/PublicShell'
import PublicPaymentFee from '../components/PublicPaymentFee'
import LoadingCard from '../components/ui/LoadingCard'
import { LEGAL } from '../legal/constants'

const emptyForm = {
  name: '',
  dojoName: '',
  email: '',
  style: '',
  planSlug: 'escuela',
  message: '',
}

export default function PlansPage() {
  useDocumentTitle()
  const [searchParams] = useSearchParams()
  const requestedPlan = searchParams.get('plan')
  const [plans, setPlans] = useState<PublicBillingPlan[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [consent, setConsent] = useState(false)
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)

  useEffect(() => {
    listPublicPlans()
      .then(data => {
        setPlans(data)
        const fromQuery = data.find(p => p.slug === requestedPlan)
        const highlighted = data.find(p => p.highlighted)
        const next = fromQuery ?? highlighted
        if (next) setForm(prev => ({ ...prev, planSlug: next.slug }))
      })
      .catch(e => setError(getNetworkErrorMessage(e) ?? 'No se pudieron cargar los planes.'))
      .finally(() => setLoading(false))
  }, [requestedPlan])

  useEffect(() => {
    if (loading) return
    if (window.location.hash !== '#plan-lead') return
    document.getElementById('plan-lead')?.scrollIntoView({ behavior: 'smooth' })
  }, [loading])

  const planOptions = useMemo(() => plans.map(p => ({ slug: p.slug, name: p.name })), [plans])

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!consent) {
      setError('Para enviar, acepta la política de privacidad.')
      return
    }
    setSending(true)
    setError(null)
    try {
      await submitBillingInquiry({
        name: form.name.trim(),
        dojoName: form.dojoName.trim(),
        email: form.email.trim(),
        style: form.style.trim() || undefined,
        planSlug: form.planSlug,
        message: form.message.trim() || undefined,
      })
      setSent(true)
      setForm(emptyForm)
      setConsent(false)
    } catch (err) {
      setError(getNetworkErrorMessage(err) ?? 'No se pudo enviar la solicitud.')
    } finally {
      setSending(false)
    }
  }

  return (
    <PublicShell current="planes">
      <section className="publicHero">
        <p className="kicker">Planes</p>
        <h1>{APP_NAME}</h1>
          <p>
          Lista, asistencia, examen, familias y mensualidades vienen en todos los planes. Eliges según
          cuántos alumnos tienes, y Hajime es gratis para probar. Valores mensuales.
        </p>
      </section>

      <section className="card stack" aria-labelledby="school-plan-workflow">
        <h2 id="school-plan-workflow">De tu planilla a la primera clase</h2>
        <ol className="plan-features">
          <li><strong>Importa tu escuela.</strong> Carga la lista de alumnos y el historial de asistencia y pagos desde Excel o CSV. Revisa los datos antes de confirmar.</li>
          <li><strong>Pasa lista en clase.</strong> Registra asistencia aunque se corte la señal y sincroniza cuando vuelva la conexión.</li>
          <li><strong>Da acceso a las familias.</strong> Cada apoderado puede consultar la información de sus hijos y reunir sus cobros en un solo pago si la escuela conecta Mercado Pago.</li>
        </ol>
        <PublicPaymentFee />
        <div><Link className="button" to="/crear-escuela">Crear mi escuela gratis</Link></div>
      </section>

      {error ? (
        <div className="alert error" role="alert">
          {error}
        </div>
      ) : null}

      {loading ? (
        <LoadingCard message="Cargando planes…" />
      ) : (
        <div className="plan-grid">
          {plans.map(plan => (
            <article
              key={plan.slug}
              className={`card plan-card${plan.highlighted ? ' highlighted' : ''}`}
            >
              {plan.highlighted ? <div className="pill pill-exam">Recomendado</div> : null}
              <h2>{plan.name}</h2>
              <p className="plan-price">{formatPlanPrice(plan.priceCents, plan.requiresQuote)}</p>
              <p className="muted">{formatSeatCap(plan.maxActiveStudents)}</p>
              <p style={{ marginTop: 10 }}>{plan.description}</p>
              <ul className="plan-features">
                {(plan.features ?? []).map(feature => (
                  <li key={feature}>{feature}</li>
                ))}
              </ul>
              {plan.requiresQuote ? (
                <button
                  className="button"
                  type="button"
                  onClick={() => {
                    setForm(prev => ({ ...prev, planSlug: plan.slug }))
                    document.getElementById('plan-lead')?.scrollIntoView({ behavior: 'smooth' })
                  }}
                >
                  {planCta(plan)}
                </button>
              ) : (
                <Link className="button" to={planHref(plan)}>
                  {planCta(plan)}
                </Link>
              )}
            </article>
          ))}
        </div>
      )}

      <div className="card" id="plan-lead" style={{ marginTop: 24 }}>
        <h3>¿Varias sedes o tienes dudas?</h3>
        <p className="muted" style={{ marginTop: 6 }}>
          Cuéntanos de tu escuela y te respondemos por correo. Si quieres partir de inmediato,{' '}
          <Link to="/crear-escuela">crea tu escuela aquí</Link>. También puedes escribir a{' '}
          <a href={`mailto:${LEGAL.contactEmail}`}>{LEGAL.contactEmail}</a>.
        </p>
        {sent ? (
          <p className="pill pill-ready" style={{ marginTop: 14 }} role="status">
            Recibimos tu mensaje. Te escribimos pronto.
          </p>
        ) : (
          <form className="form" onSubmit={e => void onSubmit(e)} style={{ marginTop: 14 }}>
            <div className="formGrid">
              <label className="fieldLabel">
                Nombre
                <input
                  className="input"
                  value={form.name}
                  onChange={e => setForm({ ...form, name: e.target.value })}
                  required
                />
              </label>
              <label className="fieldLabel">
                Escuela u organización
                <input
                  className="input"
                  value={form.dojoName}
                  onChange={e => setForm({ ...form, dojoName: e.target.value })}
                  required
                />
              </label>
              <label className="fieldLabel">
                Correo
                <input
                  className="input"
                  type="email"
                  value={form.email}
                  onChange={e => setForm({ ...form, email: e.target.value })}
                  required
                />
              </label>
              <label className="fieldLabel">
                Arte marcial
                <input
                  className="input"
                  value={form.style}
                  onChange={e => setForm({ ...form, style: e.target.value })}
                />
              </label>
              <label className="fieldLabel">
                Plan que te interesa
                <select
                  className="input"
                  value={form.planSlug}
                  onChange={e => setForm({ ...form, planSlug: e.target.value })}
                >
                  {planOptions.map(p => (
                    <option key={p.slug} value={p.slug}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="fieldLabel" style={{ gridColumn: '1 / -1' }}>
                Mensaje (opcional)
                <textarea
                  className="input"
                  rows={3}
                  value={form.message}
                  onChange={e => setForm({ ...form, message: e.target.value })}
                />
              </label>
            </div>
            <label className="consentRow">
              <input
                type="checkbox"
                checked={consent}
                onChange={e => setConsent(e.target.checked)}
                required
              />
              <span>
                Acepto la{' '}
                <a href="/privacy" target="_blank" rel="noreferrer">
                  Política de privacidad
                </a>{' '}
                y que usen mis datos para responder esta solicitud.
              </span>
            </label>
            <button className="button" type="submit" disabled={sending || !consent} style={{ marginTop: 12 }}>
              {sending ? 'Enviando…' : 'Enviar'}
            </button>
          </form>
        )}
      </div>
    </PublicShell>
  )
}

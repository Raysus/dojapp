import { useSelectionReset } from '../hooks/useSelectionReset';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { formatClp, formatPlanPrice, formatSeatCap } from '../brand'
import LoadingCard from '../components/ui/LoadingCard'
import PageHeader from '../components/ui/PageHeader'
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus'
import { schoolBack } from '../platform/routes'
import {
  cancelPlanSubscription,
  getDojoBilling,
  listPlanCharges,
  listPublicPlans,
  startPlanCheckout,
  syncDojoBilling,
  type BillingUsage,
  type PlanCharge,
  type PublicBillingPlan,
} from '../services/billing.service'
import { apiErrorMessage } from '../utils/apiError'

const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' })

function chargeLabel(charge: PlanCharge) {
  if (charge.paymentStatus === 'approved') return { text: 'Pagado', className: 'pill pill-ready' }
  if (charge.paymentStatus === 'rejected') return { text: 'Rechazado', className: 'pill pill-exam' }
  return { text: 'En proceso', className: 'pill' }
}

export default function DojoPlanPage() {
  const { dojoId } = useParams()
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const returning = params.get('pago') === 'listo'
  const picked = params.get('elegir')

  const [usage, setUsage] = useState<BillingUsage | null>(null)
  const [plans, setPlans] = useState<PublicBillingPlan[]>([])
  const [charges, setCharges] = useState<PlanCharge[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [choosing, setChoosing] = useState<string | null>(picked)
  const [payerEmail, setPayerEmail] = useState(user?.email ?? '')
  const [busy, setBusy] = useState(false)
  const polls = useRef(0)

  const load = useCallback(async () => {
    if (!dojoId) return
    try {
      const [current, list, history] = await Promise.all([
        returning ? syncDojoBilling(dojoId) : getDojoBilling(dojoId),
        listPublicPlans(),
        listPlanCharges(dojoId),
      ])
      setUsage(!returning && current.provider === 'MERCADOPAGO' && !current.endsAt
        ? await syncDojoBilling(dojoId).catch(() => current)
        : current)
      setPlans(list)
      setCharges(history)
      setError(null)
    } catch (e) {
      setError(getNetworkErrorMessage(e) ?? apiErrorMessage(e) ?? 'No se pudo cargar el plan de la escuela.')
    } finally {
      setLoading(false)
    }
  }, [dojoId, returning])

  useEffect(() => {
    void Promise.resolve().then(load)
  }, [load])

  const paidOnline = usage?.provider === 'MERCADOPAGO' && !usage.endsAt

  useEffect(() => {
    if (!loading && picked) document.getElementById('plan-checkout')?.scrollIntoView?.({ block: 'center' })
  }, [loading, picked])

  const paidPlan = params.get('plan')
  const confirmed = paidOnline && (!paidPlan || usage?.planSlug === paidPlan)

  useSelectionReset([returning, confirmed, usage?.planName], () => {
    if (returning && confirmed && usage) setNotice(`Plan activado. Tu escuela tiene el plan ${usage.planName}.`);
  });
  useEffect(() => {
    if (!returning || !dojoId || !usage) return
    if (confirmed) {
      setParams({}, { replace: true })
      return
    }
    const timer = window.setTimeout(() => {
    if (polls.current >= 10) {
      setNotice('Mercado Pago todavía no confirma el primer cobro. El plan cambia apenas se apruebe; puedes cerrar esta página.')
      setParams({}, { replace: true })
      return
    }
      polls.current += 1
      syncDojoBilling(dojoId)
        .then(setUsage)
        .catch(() => undefined)
    }, 4000)
    return () => window.clearTimeout(timer)
  }, [returning, dojoId, usage, confirmed, setParams])

  const pay = async (e: FormEvent, plan: PublicBillingPlan) => {
    e.preventDefault()
    if (!dojoId) return
    setBusy(true)
    setError(null)
    try {
      const { url } = await startPlanCheckout(dojoId, plan.slug, payerEmail.trim(), plan.priceCents)
      window.location.assign(url)
    } catch (err) {
      setError(getNetworkErrorMessage(err) ?? apiErrorMessage(err) ?? 'No se pudo abrir Mercado Pago.')
      await listPublicPlans().then(setPlans).catch(() => undefined)
      setBusy(false)
    }
  }

  const choose = (slug: string) => {
    setChoosing(slug)
    window.setTimeout(() => {
      const form = document.getElementById('plan-checkout')
      form?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
      form?.querySelector('input')?.focus({ preventScroll: true })
    }, 0)
  }

  const cancel = async () => {
    if (!dojoId || !usage) return
    const until = usage.nextChargeAt ? ` hasta el ${longDate(usage.nextChargeAt)}` : ''
    const free = plans.find(p => p.priceCents === 0 && !p.requiresQuote)
    const after = free
      ? `, y después pasa al plan ${free.name} (${formatSeatCap(free.maxActiveStudents).toLowerCase()})`
      : ''
    if (!window.confirm(`Tu escuela sigue en el plan ${usage.planName}${until}${after}. ¿Dejar de pagar?`))
      return
    setBusy(true)
    setError(null)
    try {
      { const loadedValue = await cancelPlanSubscription(dojoId); setUsage(loadedValue); }
      setNotice('Renovación cancelada. No se realizará el cobro del próximo mes.')
    } catch (err) {
      setError(getNetworkErrorMessage(err) ?? apiErrorMessage(err) ?? 'No se pudo cancelar el pago.')
    } finally {
      setBusy(false)
    }
  }

  const header = (
    <>
    <PageHeader
      title="Plan de la escuela"
      subtitle="Elige el plan según la cantidad de alumnos de tu escuela. El pago se realiza con Mercado Pago y se renueva automáticamente cada mes."
      back={schoolBack(dojoId)}
    />
      {dojoId ? <Link className="button secondary" to={`/dojos/${dojoId}/configuracion`}>Continuar configuración de la escuela</Link> : null}
    </>
  )

  if (loading) {
    return (
      <div className="stack">
        {header}
        <LoadingCard message="Cargando el plan…" />
      </div>
    )
  }

  if (!usage) {
    return (
      <div className="stack">
        {header}
        <div className="alert error">{error ?? 'No se pudo cargar el plan de la escuela.'}</div>
      </div>
    )
  }

  const free = plans.find(p => p.priceCents === 0 && !p.requiresQuote)
  const pickedPlan = picked ? plans.find(p => p.slug === picked && p.priceCents > 0 && !p.requiresQuote) : undefined
  const checkoutPlan = usage.onlinePayments
    ? plans.find(
        p =>
          p.slug === choosing &&
          p.priceCents > 0 &&
          !p.requiresQuote &&
          !(p.slug === usage.planSlug && paidOnline) &&
          !(p.maxActiveStudents != null && usage.used > p.maxActiveStudents),
      )
    : undefined

  return (
    <div className="stack">
      {header}
      {error ? <div className="alert error">{error}</div> : null}
      {notice ? <div className="alert success">{notice}</div> : null}
      {returning && !confirmed ? <div className="alert">Confirmando el pago con Mercado Pago…</div> : null}
      {pickedPlan && !paidOnline && usage.onlinePayments ? (
        <div className="alert success">
          Tu escuela está creada. Para activar el plan {pickedPlan.name}, completa el pago con Mercado Pago.
          {free ? ` Mientras tanto queda en el plan ${free.name}, y puedes pagar cuando quieras.` : ''}
        </div>
      ) : null}

      <section className="card stack">
        <div className="cashMovesHead">
          <h3>Plan {usage.planName}</h3>
          {usage.status === 'PAST_DUE' ? (
            <span className="pill pill-exam">Pago pendiente</span>
          ) : paidOnline ? (
            <span className="pill pill-ready">Pago automático</span>
          ) : null}
        </div>
        <p>
          {usage.used} {usage.used === 1 ? 'alumno' : 'alumnos'}
          {usage.cap != null ? ` de ${usage.cap}` : ''} en la lista.
        </p>

        {usage.status === 'PAST_DUE' ? (
          <div className="alert error">
            No pudimos cobrar el último mes. Mercado Pago lo volverá a intentar en los próximos días; revisa
            que tu tarjeta tenga cupo. Mientras tanto no puedes agregar alumnos nuevos.
          </div>
        ) : null}

        {paidOnline ? (
          <>
            <p className="muted">
              {usage.agreedAmountCents != null
                ? `Monto mensual pactado ${formatClp(usage.agreedAmountCents)} con Mercado Pago`
                : 'Monto mensual pactado pendiente de confirmar en Mercado Pago'}
              {usage.payerEmail ? ` (cuenta ${usage.payerEmail})` : ''}.
              {usage.nextChargeAt ? ` Próximo cobro: ${longDate(usage.nextChargeAt)}.` : ''}
            </p>
            {usage.agreedAmountCents !== usage.priceCents && (
              <p className="muted">Precio público para nuevas altas de este plan {formatClp(usage.priceCents)} al mes.</p>
            )}
            <div className="formActions">
              <button
                className="button secondary small"
                type="button"
                disabled={busy}
                onClick={() => void cancel()}
              >
                Dejar de pagar
              </button>
            </div>
          </>
        ) : usage.endsAt ? (
          <p className="muted">
            Ya no se cobra. Sigues en el plan {usage.planName} hasta el {longDate(usage.endsAt)}
            {free ? `; después pasas al plan ${free.name}` : ''}.
          </p>
        ) : usage.priceCents > 0 ? (
          <p className="muted">Este plan lo acordaste directamente con nosotros.</p>
        ) : null}
      </section>

      <div className="plan-grid">
        {plans.map(plan => {
          const current = plan.slug === usage.planSlug
          const tooSmall = plan.maxActiveStudents != null && usage.used > plan.maxActiveStudents
          const payable = !plan.requiresQuote && plan.priceCents > 0
          return (
            <article key={plan.slug} className={`card plan-card${current ? ' highlighted' : ''}`}>
              {current ? <div className="pill pill-ready">Tu plan</div> : null}
              <h2>{plan.name}</h2>
              <p className="plan-price">{formatPlanPrice(plan.priceCents, plan.requiresQuote)}</p>
              <p className="muted">{formatSeatCap(plan.maxActiveStudents)}</p>
              {plan.description ? <p style={{ marginTop: 10 }}>{plan.description}</p> : null}

              <div className="plan-card-foot">
                {current && (paidOnline || !payable) ? null : plan.requiresQuote ? (
                  <Link className="button secondary" to="/planes">
                    Conversemos
                  </Link>
                ) : !payable ? (
                  paidOnline ? (
                    <p className="muted">Para volver a este plan, deja de pagar el plan actual.</p>
                  ) : null
                ) : tooSmall ? (
                  <p className="muted">
                    Tienes {usage.used} alumnos y este plan admite hasta {plan.maxActiveStudents}.
                  </p>
                ) : !usage.onlinePayments ? (
                  <Link className="button secondary" to="/planes">
                    Escríbenos para cambiarte
                  </Link>
                ) : choosing === plan.slug ? (
                  <span className="pill pill-ready">Elegido</span>
                ) : (
                  <button className="button" type="button" onClick={() => choose(plan.slug)}>
                    {current
                      ? 'Pagar este plan con Mercado Pago'
                      : paidOnline
                      ? 'Cambiar a este plan'
                      : 'Elegir este plan'}
                  </button>
                )}
              </div>
            </article>
          )
        })}
      </div>

      {checkoutPlan ? (
        <form className="card stack plan-checkout" id="plan-checkout" onSubmit={event => void pay(event, checkoutPlan)}>
          <h3>Pagar el plan {checkoutPlan.name}</h3>
          <label className="fieldLabel">
            Correo de tu cuenta de Mercado Pago
            <input
              className="input"
              type="email"
              required
              autoComplete="email"
              value={payerEmail}
              onChange={e => setPayerEmail(e.target.value)}
            />
          </label>
          <p className="muted" style={{ fontSize: 13 }}>
            Usa el correo con el que entras a Mercado Pago. El monto mensual de esta alta es{' '}
            {formatClp(checkoutPlan.priceCents)}. El plan se activa cuando se confirma el primer cobro.
            {paidOnline ? ' Al activarse el nuevo plan, se solicita la cancelación del cobro anterior.' : ''}
          </p>
          <div className="formActions">
            <button className="button" type="submit" disabled={busy}>
              {busy ? 'Abriendo Mercado Pago…' : 'Ir a Mercado Pago'}
            </button>
            <button className="button secondary" type="button" onClick={() => setChoosing(null)}>
              Elegir otro plan
            </button>
          </div>
        </form>
      ) : null}

      {charges.length ? (
        <section className="card stack">
          <h3>Pagos</h3>
          <ul className="timeline compact">
            {charges.map(charge => {
              const label = chargeLabel(charge)
              return (
                <li key={charge.id} className="cashMovesHead">
                  <span>
                    {longDate(charge.chargedAt ?? charge.createdAt)} · {formatClp(charge.amountCents)}
                  </span>
                  <span className={label.className}>{label.text}</span>
                </li>
              )
            })}
          </ul>
        </section>
      ) : null}
    </div>
  )
}

import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { formatClp } from '../brand'
import LoadingCard from '../components/ui/LoadingCard'
import PageHeader from '../components/ui/PageHeader'
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus'
import { syncFeeCheckout, type FeeCheckoutResult } from '../services/fees.service'

const POLL_EVERY_MS = 4000
const POLL_TIMES = 5

/** Where Mercado Pago sends the family back after paying a monthly fee. */
export default function FeePaymentReturnPage() {
  const [params] = useSearchParams()
  const { user } = useAuth()
  const checkoutId = params.get('pago')
  const [result, setResult] = useState<FeeCheckoutResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!checkoutId) return
    let alive = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const check = async (attempt: number) => {
      try {
        const next = await syncFeeCheckout(checkoutId)
        if (!alive) return
        setResult(next)
        if (next.status === 'PENDING' && attempt < POLL_TIMES) {
          timer = setTimeout(() => void check(attempt + 1), POLL_EVERY_MS)
        }
      } catch (e) {
        if (alive) setError(getNetworkErrorMessage(e) ?? 'No pudimos revisar el pago.')
      }
    }
    void check(1)
    return () => {
      alive = false
      if (timer) clearTimeout(timer)
    }
  }, [checkoutId])

  const home = user?.role === 'GUARDIAN' ? '/familia' : '/'
  const back = (
    <Link className="button" to={home}>
      Volver al inicio
    </Link>
  )
  const header = <PageHeader title="Pago de mensualidad" back={{ to: home, label: 'Inicio' }} />

  if (!checkoutId || error) {
    return (
      <div className="stack">
        {header}
        <div className="alert error">{error ?? 'No encontramos este pago.'}</div>
        {back}
      </div>
    )
  }

  if (!result) {
    return (
      <div className="stack">
        {header}
        <LoadingCard message="Revisando tu pago…" />
      </div>
    )
  }

  const what = `la mensualidad${result.period ? ` de ${result.period}` : ''}`

  return (
    <div className="stack">
      {header}
      <section className="card stack">
        {result.status === 'PAID' ? (
          <>
            <h3>¡Pago recibido!</h3>
            <p>
              Pagaste {what} ({formatClp(result.amountCents)}). La escuela ya la ve pagada.
            </p>
          </>
        ) : result.status === 'PENDING' ? (
          <>
            <h3>Tu pago está en proceso</h3>
            <p>Mercado Pago lo está revisando. Cuando se apruebe, {what} quedará pagada sola.</p>
          </>
        ) : (
          <>
            <h3>El pago no se completó</h3>
            <p>No se cobró nada. Puedes intentarlo de nuevo desde tu mensualidad.</p>
          </>
        )}
        {back}
      </section>
    </div>
  )
}

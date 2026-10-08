import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus'
import { apiErrorMessage } from '../utils/apiError'
import {
  connectPaymentAccount,
  disconnectPaymentAccount,
  getPaymentAccount,
  type PaymentAccount,
} from '../services/fees.service'

const RETURN_NOTICES: Record<string, { tone: 'success' | 'error'; text: string }> = {
  conectado: { tone: 'success', text: 'Listo: Mercado Pago quedó conectado. Las familias ya pueden pagar en línea.' },
  cancelado: { tone: 'error', text: 'No se conectó Mercado Pago. Puedes intentarlo cuando quieras.' },
  error: { tone: 'error', text: 'No pudimos conectar Mercado Pago. Intenta de nuevo en unos minutos.' },
}

function formatPercent(value: number) {
  return value.toLocaleString('es-CL', { maximumFractionDigits: 2 })
}

/** Lets the sensei connect the school's own Mercado Pago account so families pay monthly fees online. */
export default function OnlineFeesCard({ dojoId }: { dojoId: string }) {
  const [params, setParams] = useSearchParams()
  const [state, setState] = useState<PaymentAccount | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const returned = RETURN_NOTICES[params.get('mp') ?? '']

  useEffect(() => {
    let alive = true
    getPaymentAccount(dojoId)
      .then(next => alive && setState(next))
      .catch(() => alive && setState(null))
    return () => {
      alive = false
    }
  }, [dojoId])

  if (!state?.enabled) return null

  const connect = async () => {
    setBusy(true)
    setError(null)
    try {
      const { url } = await connectPaymentAccount(dojoId)
      window.location.assign(url)
    } catch (e) {
      const text = apiErrorMessage(e) ?? getNetworkErrorMessage(e) ?? 'No pudimos abrir Mercado Pago.'
      setError(text)
      setBusy(false)
    }
  }

  const disconnect = async () => {
    if (!window.confirm('¿Desconectar Mercado Pago? Las familias dejarán de ver el botón para pagar.')) return
    setBusy(true)
    setError(null)
    try {
      setState(await disconnectPaymentAccount(dojoId))
      setParams({}, { replace: true })
    } catch (e) {
      setError(getNetworkErrorMessage(e) ?? 'No se pudo desconectar.')
    } finally {
      setBusy(false)
    }
  }

  const percent = formatPercent(state.feePercent)

  return (
    <section className="card stack">
      <h3>Cobro en línea</h3>
      {returned ? <div className={`alert ${returned.tone}`}>{returned.text}</div> : null}
      {error ? <div className="alert error">{error}</div> : null}
      {state.account ? (
        <>
          <p>
            Conectada a Mercado Pago{state.account.nickname ? ` (${state.account.nickname})` : ''}. Los alumnos y
            apoderados ven un botón para pagar cada mensualidad pendiente; el pago llega a tu cuenta y la mensualidad
            queda pagada sola en la Caja.
          </p>
          <p className="muted">
            Mercado Pago descuenta su comisión y el {percent}% de Dojirapp de cada pago.
          </p>
          <button className="button secondary small" type="button" onClick={disconnect} disabled={busy}>
            Desconectar
          </button>
        </>
      ) : (
        <>
          <p>
            Conecta la cuenta de Mercado Pago de la escuela y los alumnos y apoderados podrán pagar la mensualidad
            desde la app, con tarjeta o saldo de Mercado Pago. El dinero llega directo a tu cuenta.
          </p>
          <p className="muted">
            De cada pago, Mercado Pago descuenta su comisión y Dojirapp el {percent}%. Si prefieres seguir cobrando
            por transferencia, no tienes que hacer nada. Para conectar, tu cuenta necesita la{' '}
            <Link className="link" to="/account">
              verificación en dos pasos
            </Link>
            .
          </p>
          <button className="button" type="button" onClick={connect} disabled={busy}>
            {busy ? 'Abriendo Mercado Pago…' : 'Conectar Mercado Pago'}
          </button>
        </>
      )}
    </section>
  )
}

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
import '../styles/payment-settings.css'

const RETURN_NOTICES: Record<string, { tone: 'success' | 'error'; text: string }> = {
  conectado: { tone: 'success', text: 'Cuenta de Mercado Pago conectada. Las familias ya pueden pagar en línea.' },
  cancelado: { tone: 'error', text: 'La conexión con Mercado Pago fue cancelada. Puedes iniciarla nuevamente.' },
  error: { tone: 'error', text: 'No se pudo conectar Mercado Pago. Intenta nuevamente en unos minutos.' },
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
      const text = apiErrorMessage(e) ?? getNetworkErrorMessage(e) ?? 'No se pudo abrir Mercado Pago.'
      setError(text)
      setBusy(false)
    }
  }

  const disconnect = async () => {
    if (!window.confirm('¿Desconectar Mercado Pago? Las familias dejarán de ver esta opción de pago.')) return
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
    <section className="card stack paymentSettings">
      <header className="paymentSettingsHeader">
        <h3>Pagos en línea con Mercado Pago</h3>
        <p>Recibe pagos de mensualidades, inscripciones y exámenes en la cuenta vinculada de tu escuela.</p>
      </header>
      {returned ? <div className={`alert ${returned.tone}`}>{returned.text}</div> : null}
      {error ? <div className="alert error">{error}</div> : null}
      <p className="muted">Mercado Pago aplica su propia tarifa. La comisión de Dojirapp para nuevos cobros en línea es de {percent} %. Puedes mantener los cobros por transferencia sin vincular una cuenta.</p>
      {state.account ? (
        <>
          <p>
            Cuenta vinculada{state.account.nickname ? `: ${state.account.nickname}` : ''}. Los alumnos adultos y
            apoderados responsables pueden pagar sus cobros pendientes. El pago se registra en la Caja cuando Mercado Pago lo confirma.
          </p>
          <button className="button secondary small" type="button" onClick={disconnect} disabled={busy}>
            Desconectar
          </button>
        </>
      ) : (
        <>
          <p>
            Vincula la cuenta de Mercado Pago que recibirá los pagos de la escuela.
          </p>
          <ol className="paymentSetupSteps">
            <li>Pulsa «Conectar Mercado Pago».</li>
            <li>Inicia sesión en Mercado Pago con la cuenta de la escuela o de su titular.</li>
            <li>Autoriza la conexión y regresa a Dojirapp.</li>
          </ol>
          <p className="paymentReportNotice">
            La conexión requiere activar la{' '}
            <Link className="link" to="/account?seccion=seguridad">
              verificación en dos pasos
            </Link>
            .
          </p>
          <button className="button" type="button" onClick={connect} disabled={busy}>
            {busy ? 'Abriendo Mercado Pago…' : 'Conectar Mercado Pago'}
          </button>
        </>
      )}
      <details className="paymentHelp">
        <summary>Comisiones y confirmación de pagos</summary>
        <div className="stack">
          <p>El «Resumen de pagos y comisiones» muestra el monto bruto, las comisiones y el monto neto informado por Mercado Pago. Los montos pendientes de confirmación se identifican en el resumen.</p>
          <p>Mercado Pago confirma la activación del cobro automático. Si el cobro automático falla, las familias pueden pagar manualmente en línea.</p>
        </div>
      </details>
    </section>
  )
}

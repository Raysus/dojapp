import { useEffect, useState } from 'react'
import { getPublicPaymentFee } from '../services/billing.service'

export default function PublicPaymentFee() {
  const [fee, setFee] = useState<number | null>(null)

  useEffect(() => {
    let active = true
    getPublicPaymentFee().then(value => {
      if (active && Number.isFinite(value)) setFee(value)
    }).catch(() => undefined)
    return () => { active = false }
  }, [])

  return (
    <p>
      {fee == null
        ? 'Consulta la comisión de Dojirapp en Mensualidades antes de conectar la cuenta.'
        : `La comisión de Dojirapp para nuevos cobros en línea es de ${fee.toLocaleString('es-CL')} %.`}
      {' '}Mercado Pago aplica su propia tarifa según las condiciones de la cuenta de la escuela.
    </p>
  )
}

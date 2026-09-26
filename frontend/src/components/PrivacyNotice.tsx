import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { LEGAL } from '../legal/constants'

const STORAGE_KEY = 'dojirapp_privacy_notice_v1'

/**
 * Aviso de transparencia (Ley 21.719). No bloquea el uso: solo cookies esenciales.
 * Analítica de terceros no está activa en Dojirapp.
 */
export default function PrivacyNotice() {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    try {
      if (!localStorage.getItem(STORAGE_KEY)) setVisible(true)
    } catch {
      setVisible(true)
    }
  }, [])

  if (!visible) return null

  const dismiss = () => {
    try {
      localStorage.setItem(STORAGE_KEY, new Date().toISOString())
    } catch {
      /* private mode */
    }
    setVisible(false)
  }

  return (
    <div className="privacyNotice" role="dialog" aria-label="Aviso de privacidad">
      <p>
        Usamos datos y almacenamiento esenciales para operar {LEGAL.platformController === 'Operador de Dojirapp' ? 'Dojirapp' : 'el servicio'}.
        Puedes ejercer tus derechos y leer el detalle en{' '}
        <Link to="/privacy">Privacidad</Link> y <Link to="/cookies">Cookies</Link>.
      </p>
      <button type="button" className="button" onClick={dismiss}>
        Entendido
      </button>
    </div>
  )
}

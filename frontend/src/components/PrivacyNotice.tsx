import { useState } from 'react'
import { Link } from 'react-router-dom'

const STORAGE_KEY = 'dojirapp_privacy_notice_v1'

/**
 * Aviso de transparencia (Ley 21.719). No bloquea el uso: solo cookies esenciales.
 * Analítica de terceros no está activa en Dojirapp.
 */
export default function PrivacyNotice() {
  const [visible, setVisible] = useState(() => {
    try {
      return !localStorage.getItem(STORAGE_KEY)
    } catch {
      return true
    }
  })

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
        Solo guardamos lo necesario para que Dojirapp funcione. No usamos cookies de publicidad. Más
        detalle en <Link to="/privacy">Privacidad</Link> y <Link to="/cookies">Cookies</Link>.
      </p>
      <button type="button" className="button" onClick={dismiss}>
        Entendido
      </button>
    </div>
  )
}

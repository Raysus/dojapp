import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { LEGAL } from '../legal/constants'
import { getMyProfile } from '../services/users.service'

/**
 * Blocks professor/admin app use until they accept the current processor agreement version.
 * Skips the agreement page itself and account/logout paths.
 */
export default function ProcessorAgreementGate({
  children,
}: {
  children: React.ReactNode
}) {
  const { user } = useAuth()
  const location = useLocation()
  const [needed, setNeeded] = useState(false)
  const [checking, setChecking] = useState(true)

  const mustCheck =
    !!user && (user.role === 'PROFESSOR' || user.role === 'ADMIN')

  const onAgreementRoute = location.pathname.startsWith('/acuerdo-dojo')

  useEffect(() => {
    if (!mustCheck) {
      setNeeded(false)
      setChecking(false)
      return
    }
    if (onAgreementRoute) {
      setChecking(false)
      return
    }

    let mounted = true
    setChecking(true)
    void getMyProfile()
      .then(me => {
        if (!mounted) return
        const ok =
          me.processorAgreementVersion === LEGAL.processorAgreementVersion &&
          !!me.processorAgreementAcceptedAt
        setNeeded(!ok)
      })
      .catch(() => {
        if (mounted) setNeeded(false)
      })
      .finally(() => {
        if (mounted) setChecking(false)
      })

    return () => {
      mounted = false
    }
  }, [mustCheck, onAgreementRoute, user?.sub, location.pathname])

  if (!mustCheck || onAgreementRoute) return <>{children}</>
  if (checking) return <>{children}</>
  if (!needed) return <>{children}</>

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="processor-agreement-title"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 80,
          background: 'rgba(12, 14, 18, 0.55)',
          display: 'grid',
          placeItems: 'center',
          padding: 16,
        }}
      >
        <div className="card stack" style={{ maxWidth: 440, width: '100%' }}>
          <h2 id="processor-agreement-title" style={{ margin: 0 }}>
            Acuerdo con tu dojo
          </h2>
          <p className="muted" style={{ marginTop: 0 }}>
            Antes de gestionar alumnos debes aceptar el acuerdo dojo (responsable) ↔ {LEGAL.platformController}{' '}
            (encargado), versión {LEGAL.processorAgreementVersion}.
          </p>
          <Link className="button" to="/acuerdo-dojo">
            Leer y firmar
          </Link>
          <Link className="link" to="/account">
            Ir a mi cuenta
          </Link>
        </div>
      </div>
      {children}
    </>
  )
}

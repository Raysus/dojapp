import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { LEGAL } from '../legal/constants'
import { getMyProfile } from '../services/users.service'

/**
 * Blocks professor/admin app use until they accept the current processor agreement version.
 * Skips the agreement page and account page, where users can sign out.
 */
export default function ProcessorAgreementGate({
  children,
}: {
  children: React.ReactNode
}) {
  const { user } = useAuth()
  const location = useLocation()
  const [result, setResult] = useState<{ userId: string; needed: boolean } | null>(null)

  const mustCheck =
    !!user && (user.role === 'PROFESSOR' || user.role === 'ADMIN')
  const userId = user?.sub

  const onExemptRoute =
    location.pathname.startsWith('/acuerdo-dojo') ||
    location.pathname === '/account' || location.pathname === '/account/'

  useEffect(() => {
    if (!mustCheck || onExemptRoute || !userId) return

    let mounted = true
    void getMyProfile()
      .then(me => {
        if (!mounted) return
        const ok =
          me.processorAgreementVersion === LEGAL.processorAgreementVersion &&
          !!me.processorAgreementAcceptedAt
        setResult({ userId, needed: !ok })
      })
      .catch(() => {
        if (mounted) setResult({ userId, needed: false })
      })

    return () => {
      mounted = false
    }
  }, [mustCheck, onExemptRoute, userId, location.pathname])

  const needed = !!result && result.userId === userId && result.needed
  if (!mustCheck || onExemptRoute || !needed) return <>{children}</>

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
            Acuerdo con tu escuela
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

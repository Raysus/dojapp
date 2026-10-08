import { useCallback, useEffect, useState } from 'react'
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus'
import { listAppErrors, resolveAppError, type AppError } from '../services/admin.service'

const formatWhen = (iso: string) =>
  new Date(iso).toLocaleString('es-CL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export default function AdminErrorsPanel() {
  const [errors, setErrors] = useState<AppError[] | null>(null)
  const [showResolved, setShowResolved] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const load = useCallback(
    () =>
      listAppErrors(showResolved)
        .then(list => {
          setErrors(list)
          setNotice(null)
        })
        .catch(e => setNotice(getNetworkErrorMessage(e) ?? 'No se pudieron cargar los errores.')),
    [showResolved],
  )

  useEffect(() => {
    void load()
  }, [load])

  const onResolve = async (id: string) => {
    try {
      await resolveAppError(id)
      await load()
    } catch (e) {
      setNotice(getNetworkErrorMessage(e) ?? 'No se pudo marcar como resuelto.')
    }
  }

  return (
    <div className="card stack">
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <h2>Errores</h2>
        <label className="row" style={{ gap: 8, fontWeight: 500 }}>
          <input type="checkbox" checked={showResolved} onChange={e => setShowResolved(e.target.checked)} />
          Ver resueltos
        </label>
      </div>
      {notice ? <div className="alert error">{notice}</div> : null}
      {errors && !errors.length ? <p className="muted">Sin errores pendientes.</p> : null}
      {errors?.length ? (
        <div className="tableWrap">
          <table className="dataTable">
            <thead>
              <tr>
                <th>Origen</th>
                <th>Error</th>
                <th>Veces</th>
                <th>Último</th>
                <th>Versión</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {errors.map(err => (
                <tr key={err.id}>
                  <td>{err.source === 'api' ? 'API' : 'App'}</td>
                  <td style={{ maxWidth: 520 }}>
                    <button
                      className="link"
                      type="button"
                      style={{ textAlign: 'left', background: 'none', border: 0, padding: 0, cursor: 'pointer' }}
                      onClick={() => setOpenId(openId === err.id ? null : err.id)}
                    >
                      {err.message}
                    </button>
                    {err.path ? <div className="muted" style={{ fontSize: 13 }}>{err.path}</div> : null}
                    {openId === err.id ? (
                      <pre className="codeBlock" style={{ whiteSpace: 'pre-wrap', fontSize: 12 }}>
                        {[err.stack, err.userAgent, `Primera vez: ${formatWhen(err.firstSeenAt)}`]
                          .filter(Boolean)
                          .join('\n\n')}
                      </pre>
                    ) : null}
                  </td>
                  <td>{err.count}</td>
                  <td>{formatWhen(err.lastSeenAt)}</td>
                  <td>{err.release ?? '—'}</td>
                  <td>
                    {err.resolvedAt ? (
                      <span className="muted">Resuelto</span>
                    ) : (
                      <button className="button ghost small" type="button" onClick={() => void onResolve(err.id)}>
                        Resuelto
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  )
}

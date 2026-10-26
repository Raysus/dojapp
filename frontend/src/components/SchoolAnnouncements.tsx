import { useSelectionReset } from '../hooks/useSelectionReset';
import { AnnouncementPreferences, AnnouncementDelivery } from './AnnouncementChannels';
import { useNetworkStatus } from '../hooks/useNetworkStatus'
import { useEffect, useState } from 'react'
import { api } from '../api/axios'
import { apiErrorMessage } from '../utils/apiError'
import {
  readAnnouncements,
  operationsPath,
  type Announcement,
  type ReadReceipt,
} from '../services/schoolOperations.service'
const date = (value: string) =>
  new Date(value).toLocaleString('es-CL', { timeZone: 'America/Santiago' })
export default function SchoolAnnouncements({
  dojoId,
  manage = false,
}: {
  dojoId: string
  manage?: boolean
}) {
  const online = useNetworkStatus()
  const [rows, setRows] = useState<Announcement[] | null>(null),
    [open, setOpen] = useState(false),
    [retry, setRetry] = useState(0)
  const [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false)
  const [title, setTitle] = useState(''),
    [body, setBody] = useState(''),
    [receipts, setReceipts] = useState<Record<string, ReadReceipt[]>>({})
  useSelectionReset([dojoId, retry, online], () => {
    setRows(null);
    setError(online ? '' : 'Sin conexión: vuelve a conectarte para consultar y confirmar comunicados.');
  });
  useEffect(() => {
    let live = true

    if (!online) {
      return () => {
        live = false
      }
    }
    readAnnouncements(dojoId)
      .then((r) => {
        if (live) setRows(r)
      })
      .catch((e) => {
        if (live)
          setError(
            apiErrorMessage(e) ?? 'No se pudieron cargar los comunicados.',
          )
      })
    return () => {
      live = false
    }
  }, [dojoId, retry, online])
  const run = async (action: () => Promise<unknown>, message: string) => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await action()
      setNotice(message)
      setReceipts({})
      setRetry((n) => n + 1)
    } catch (e) {
      setError(apiErrorMessage(e) ?? 'No se pudo completar la acción.')
    } finally {
      setBusy(false)
    }
  }
  const pending = rows?.filter((r) => r.canConfirm && !r.readAt).length ?? 0
  return (
    <section className="card stack" aria-label="Comunicados de la escuela">
      <button
        type="button"
        className="button secondary"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        Comunicados de la escuela{pending ? ` · ${pending} sin confirmar` : ''}
      </button>
      {error && <p role={online ? "alert" : "status"}>{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {open && (
        <>
          <AnnouncementPreferences dojoId={dojoId}/>
          <p>
            Revisa los avisos publicados en Dojirapp y confirma cuando los hayas
            leído. Cada cuenta confirma su propia lectura.
          </p>
          <button
            type="button"
            className="button ghost small"
            disabled={busy || !online}
            onClick={() => setRetry((n) => n + 1)}
          >
            Actualizar comunicados
          </button>
          {!rows && !error ? (
            <p>Cargando comunicados…</p>
          ) : rows?.length === 0 ? (
            <p>No hay comunicados disponibles para tu cuenta.</p>
          ) : null}
          {manage && (
            <details>
              <summary>Publicar un comunicado</summary>
              <form
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault()
                  void run(async () => {
                    const result = await api.post<{ recipients: number }>(
                      `${operationsPath(dojoId)}/announcements`,
                      { title: title.trim(), body: body.trim() },
                    )
                    setTitle('')
                    setBody('')
                    return result
                  }, 'Comunicado publicado en Dojirapp para las cuentas destinatarias actuales.')
                }}
              >
                <p>
                  Lo verán los alumnos y apoderados vinculados actualmente a la
                  escuela. No incluyas información privada de una persona.
                  Después de publicar puedes solicitar avisos por correo o notificación, según las preferencias de cada cuenta.
                </p>
                <label className="fieldLabel">
                  Título
                  <input
                    className="input"
                    required
                    minLength={3}
                    maxLength={120}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </label>
                <label className="fieldLabel">
                  Mensaje
                  <textarea
                    className="input"
                    required
                    minLength={5}
                    maxLength={3000}
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                  />
                </label>
                <details>
                  <summary>Vista previa</summary>
                  <h4>{title || 'Título del comunicado'}</h4>
                  <p style={{ whiteSpace: 'pre-wrap' }}>
                    {body || 'Escribe el mensaje.'}
                  </p>
                </details>
                <button
                  className="button"
                  type="submit"
                  disabled={busy || !online}
                >
                  Publicar comunicado
                </button>
              </form>
            </details>
          )}
          {rows?.map((row) => (
            <article className="stack" key={row.id}>
              <h4>
                {row.title}
                {!row.active ? ' · Retirado' : ''}
              </h4>
              <small>{date(row.publishedAt)}</small>
              <p style={{ whiteSpace: 'pre-wrap' }}>{row.body}</p>
              {row.canConfirm &&
                (row.readAt ? (
                  <p>Lectura confirmada el {date(row.readAt)}.</p>
                ) : (
                  <button
                    type="button"
                    className="button"
                    disabled={busy || !online}
                    onClick={() =>
                      void run(
                        () =>
                          api.post(
                            `${operationsPath(dojoId)}/announcements/${row.id}/read`,
                          ),
                        'Tu lectura quedó confirmada.',
                      )
                    }
                  >
                    Confirmar lectura
                  </button>
                ))}
              {manage && (
                <>
                  <AnnouncementDelivery dojoId={dojoId} id={row.id} active={row.active}/>
                  <div className="actionBar">
                    <button
                      type="button"
                      className="button secondary small"
                      disabled={busy || !online}
                      onClick={async () => {
                        setBusy(true)
                        setError('')
                        try {
                          const result = await api.get<ReadReceipt[]>(
                            `${operationsPath(dojoId)}/announcements/${row.id}/receipts`,
                          )
                          setReceipts((r) => ({ ...r, [row.id]: result.data }))
                        } catch (e) {
                          setError(
                            apiErrorMessage(e) ??
                              'No se pudieron consultar las confirmaciones.',
                          )
                        } finally {
                          setBusy(false)
                        }
                      }}
                    >
                      Ver confirmaciones
                    </button>
                    {row.active && (
                      <button
                        type="button"
                        className="button ghost small"
                        disabled={busy || !online}
                        onClick={() => {
                          if (
                            window.confirm(
                              '¿Retirar este comunicado de la bandeja? Se conservarán sus confirmaciones.',
                            )
                          )
                            void run(
                              () =>
                                api.post(
                                  `${operationsPath(dojoId)}/announcements/${row.id}/withdraw`,
                                ),
                              'Comunicado retirado.',
                            )
                        }}
                      >
                        Retirar comunicado
                      </button>
                    )}
                  </div>
                  {receipts[row.id] && (
                    <div>
                      <p>
                        {receipts[row.id].filter((r) => r.readAt).length} de{' '}
                        {receipts[row.id].length} cuentas confirmaron.
                        Apoderados:{' '}
                        {
                          receipts[row.id].filter(
                            (r) => r.audienceRole === 'GUARDIAN' && r.readAt,
                          ).length
                        }{' '}
                        de{' '}
                        {
                          receipts[row.id].filter(
                            (r) => r.audienceRole === 'GUARDIAN',
                          ).length
                        }
                        . El grupo de destinatarios corresponde al momento de
                        publicación.
                      </p>
                      <ul>
                        {receipts[row.id].map((r) => (
                          <li key={r.userId}>
                            {r.user.name} ·{' '}
                            {r.audienceRole === 'GUARDIAN'
                              ? 'Apoderado/a'
                              : 'Alumno/a'}{' '}
                            · {r.readAt ? date(r.readAt) : 'Sin confirmación'}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <p className="muted">
                    El texto publicado no se edita para conservar qué mensaje
                    confirmó cada persona. Para corregirlo, retíralo y publica
                    uno nuevo.
                  </p>
                </>
              )}
            </article>
          ))}
        </>
      )}
    </section>
  )
}

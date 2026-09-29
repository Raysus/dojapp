import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import ConsentChoiceList from '../components/consents/ConsentChoiceList'
import LoadingCard from '../components/ui/LoadingCard'
import PageHeader from '../components/ui/PageHeader'
import StatCard from '../components/ui/StatCard'
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus'
import {
  CONSENT_BY_KIND,
  CONSENT_CATALOG,
  CONSENT_STATE_LABEL,
} from '../legal/consents'
import { professorDojoPath } from '../platform/routes'
import {
  getDojoConsents,
  getStudentConsents,
  recordStudentConsents,
  type ConsentState,
  type DojoConsentOverview,
  type DojoConsentStudent,
  type StudentConsentHistory,
} from '../services/consents.service'
import {
  changedDecisions,
  formatDecisionDate,
  initialSelection,
  type ConsentSelection,
} from '../utils/consents'

type Filter = 'all' | 'pending' | 'denied' | 'noPublic'

const CELL_SYMBOL: Record<ConsentState, string> = {
  GRANTED: '✓',
  DENIED: '✕',
  PENDING: '?',
  STALE: '↻',
}

function csvEscape(value: string) {
  return /[",;\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

function downloadCsv(overview: DojoConsentOverview) {
  const header = ['Alumno', 'Correo', ...CONSENT_CATALOG.map(c => c.title), 'Última respuesta']
  const rows = overview.students.map(s => [
    s.name,
    s.email,
    ...CONSENT_CATALOG.map(c => CONSENT_STATE_LABEL[s.consents[c.kind].state]),
    s.lastDecisionAt ? new Date(s.lastDecisionAt).toLocaleDateString('es-CL') : '',
  ])
  const csv = [header, ...rows].map(r => r.map(csvEscape).join(';')).join('\n')
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `autorizaciones-${new Date().toISOString().slice(0, 10)}.csv`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

function matchesFilter(s: DojoConsentStudent, filter: Filter) {
  if (filter === 'pending') return s.pendingCount > 0
  if (filter === 'denied') return s.deniedCount > 0
  if (filter === 'noPublic') return !s.canPublishImage
  return true
}

export default function DojoConsents() {
  const { dojoId } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const selectedId = searchParams.get('student')

  const [overview, setOverview] = useState<DojoConsentOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')

  const [history, setHistory] = useState<StudentConsentHistory | null>(null)
  const [selection, setSelection] = useState<ConsentSelection>({})
  const [signerName, setSignerName] = useState('')
  const [asGuardian, setAsGuardian] = useState(true)
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [editorError, setEditorError] = useState<string | null>(null)
  const [editorSuccess, setEditorSuccess] = useState<string | null>(null)
  const editorRef = useRef<HTMLDivElement>(null)

  const loadOverview = useCallback(async () => {
    if (!dojoId) return
    try {
      setError(null)
      setOverview(await getDojoConsents(dojoId))
    } catch (err) {
      setError(getNetworkErrorMessage(err) ?? 'No se pudieron cargar las autorizaciones.')
    } finally {
      setLoading(false)
    }
  }, [dojoId])

  useEffect(() => {
    void loadOverview()
  }, [loadOverview])

  useEffect(() => {
    if (!dojoId || !selectedId) {
      setHistory(null)
      return
    }
    let mounted = true
    setEditorError(null)
    setEditorSuccess(null)
    getStudentConsents(dojoId, selectedId)
      .then(h => {
        if (!mounted) return
        setHistory(h)
        setSelection(initialSelection(h.current))
        setSignerName('')
        setAsGuardian(true)
        setNote('')
        window.setTimeout(
          () => editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
          50,
        )
      })
      .catch(err => {
        if (mounted) setEditorError(getNetworkErrorMessage(err) ?? 'No se pudo cargar el alumno.')
      })
    return () => {
      mounted = false
    }
  }, [dojoId, selectedId])

  const visibleStudents = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (overview?.students ?? []).filter(
      s =>
        matchesFilter(s, filter) &&
        (!q || s.name.toLowerCase().includes(q) || s.email.toLowerCase().includes(q)),
    )
  }, [overview, query, filter])

  const noPublish = useMemo(
    () => (overview?.students ?? []).filter(s => !s.canPublishImage),
    [overview],
  )

  const selectStudent = (userId: string | null) => {
    const next = new URLSearchParams(searchParams)
    if (userId) next.set('student', userId)
    else next.delete('student')
    setSearchParams(next, { replace: true })
  }

  const onRecord = async (e: FormEvent) => {
    e.preventDefault()
    if (!dojoId || !selectedId || !history) return
    const decisions = changedDecisions(history.current, selection)
    if (!decisions.length) {
      setEditorSuccess('No hay cambios que registrar.')
      return
    }
    if (asGuardian && !signerName.trim()) {
      setEditorError('Indica el nombre del tutor/a que entregó la autorización.')
      return
    }
    setSaving(true)
    setEditorError(null)
    setEditorSuccess(null)
    try {
      const updated = await recordStudentConsents(dojoId, selectedId, {
        decisions,
        signerName: signerName.trim() || undefined,
        signerIsGuardian: asGuardian,
        note: note.trim() || undefined,
      })
      setHistory(updated)
      setSelection(initialSelection(updated.current))
      setNote('')
      setEditorSuccess('Autorización registrada.')
      void loadOverview()
    } catch (err) {
      setEditorError(getNetworkErrorMessage(err) ?? 'No se pudo registrar la autorización.')
    } finally {
      setSaving(false)
    }
  }

  const back = (
    <Link className="link" to={dojoId ? professorDojoPath(dojoId) : '/professor'}>
      ← Volver
    </Link>
  )

  if (loading) {
    return (
      <div className="stack">
        <PageHeader title="Autorizaciones" subtitle="Uso de imagen y otras autorizaciones." />
        <LoadingCard message="Cargando autorizaciones…" />
      </div>
    )
  }

  if (error || !overview) {
    return (
      <div className="stack">
        <PageHeader title="Autorizaciones" action={back} />
        <div className="alert error">{error ?? 'Sin datos.'}</div>
      </div>
    )
  }

  const { kpis, byKind } = overview

  return (
    <div className="stack">
      <PageHeader
        title="Autorizaciones"
        subtitle="Uso de imagen, avisos, torneos y declaraciones de tus alumnos. Se guarda tanto el sí como el no."
        action={
          <div className="actionBar">
            <button
              className="button secondary"
              type="button"
              onClick={() => downloadCsv(overview)}
              disabled={!overview.students.length}
            >
              Exportar CSV
            </button>
            {back}
          </div>
        }
      />

      <div className="stat-grid">
        <StatCard
          label="Respuestas completas"
          value={`${kpis.completionRate}%`}
          hint={`${kpis.completeStudents} de ${kpis.totalStudents} alumnos`}
          accent="success"
        />
        <StatCard
          label="Alumnos con pendientes"
          value={kpis.pendingStudents}
          hint={`${kpis.answerRate}% de todas las respuestas`}
          accent={kpis.pendingStudents ? 'warning' : 'default'}
        />
        <StatCard
          label="No publicar en redes"
          value={kpis.noPublicImage}
          hint="Sin autorización vigente de imagen pública"
          accent={kpis.noPublicImage ? 'warning' : 'default'}
        />
        <StatCard
          label="Autorizan redes / web"
          value={`${byKind.IMAGE_PUBLIC.grantedRate}%`}
          hint={`${byKind.IMAGE_PUBLIC.granted} alumnos`}
        />
        <StatCard
          label="Con alguna negativa"
          value={kpis.studentsWithDenials}
          hint="Respetar en fotos, avisos o salidas"
        />
        <StatCard
          label="Última respuesta"
          value={formatDecisionDate(kpis.lastActivityAt)}
          hint={
            kpis.staleDecisions
              ? `${kpis.staleDecisions} desactualizadas por cambio de texto`
              : 'Textos al día'
          }
        />
      </div>

      <div className="card stack">
        <div className="dojo-cardHeader">
          <div>
            <h3 style={{ margin: 0 }}>Antes de publicar fotos o videos</h3>
            <p className="muted" style={{ margin: '4px 0 0' }}>
              Estos alumnos no deben aparecer en redes ni en el sitio web de la escuela.
            </p>
          </div>
        </div>
        {noPublish.length ? (
          <div className="student-pills">
            {noPublish.map(s => {
              const state = s.consents.IMAGE_PUBLIC.state
              return (
                <button
                  key={s.userId}
                  type="button"
                  className={`pill pill-consent-${state}`}
                  onClick={() => selectStudent(s.userId)}
                  title={CONSENT_STATE_LABEL[state]}
                >
                  {s.name}
                  {state === 'DENIED' ? ' · no acepta' : ' · sin respuesta'}
                </button>
              )
            })}
          </div>
        ) : (
          <p className="alert success" style={{ margin: 0 }}>
            {kpis.totalStudents
              ? 'Todos los alumnos autorizan la publicación de su imagen.'
              : 'Aún no hay alumnos en esta escuela.'}
          </p>
        )}
      </div>

      <div className="card stack">
        <h3 style={{ margin: 0 }}>Por autorización</h3>
        <div className="consentLegend muted">
          <span>
            <i className="consentDot consentDot--granted" /> Acepta
          </span>
          <span>
            <i className="consentDot consentDot--denied" /> No acepta
          </span>
          <span>
            <i className="consentDot consentDot--pending" /> Sin respuesta / desactualizada
          </span>
        </div>
        <ul className="consentBars">
          {CONSENT_CATALOG.map(def => {
            const k = byKind[def.kind]
            const total = kpis.totalStudents || 1
            const open = k.pending + k.stale
            return (
              <li key={def.kind}>
                <div className="consentBars-label">
                  <span>{def.title}</span>
                  <span className="muted">
                    {k.granted} sí · {k.denied} no · {open} pendientes
                  </span>
                </div>
                <div className="consentBar" aria-hidden="true">
                  <span
                    className="consentBar-granted"
                    style={{ width: `${(k.granted / total) * 100}%` }}
                  />
                  <span
                    className="consentBar-denied"
                    style={{ width: `${(k.denied / total) * 100}%` }}
                  />
                  <span
                    className="consentBar-pending"
                    style={{ width: `${(open / total) * 100}%` }}
                  />
                </div>
              </li>
            )
          })}
        </ul>
      </div>

      {selectedId ? (
        <div className="card stack" ref={editorRef}>
          <div className="dojo-cardHeader">
            <div>
              <h3 style={{ margin: 0 }}>{history?.student.name ?? 'Alumno'}</h3>
              <p className="muted" style={{ margin: '4px 0 0' }}>
                Registra lo que entregó el alumno o su tutor/a (por ejemplo, un formulario en papel).
              </p>
            </div>
            <button className="button ghost" type="button" onClick={() => selectStudent(null)}>
              Cerrar
            </button>
          </div>

          {!history && !editorError ? <LoadingCard message="Cargando alumno…" /> : null}

          {history ? (
            <form className="stack" onSubmit={e => void onRecord(e)}>
              <ConsentChoiceList
                idPrefix={`staff-${history.student.id}`}
                current={history.current}
                selection={selection}
                onChange={(kind, granted) => {
                  setSelection(prev => ({ ...prev, [kind]: granted }))
                  setEditorSuccess(null)
                }}
                disabled={saving}
              />
              <label className="fieldLabel consentGuardian">
                <input
                  type="checkbox"
                  checked={asGuardian}
                  onChange={e => setAsGuardian(e.target.checked)}
                  disabled={saving}
                />
                <span>La entregó el padre, madre o tutor/a</span>
              </label>
              <div className="formGrid">
                <label className="fieldLabel">
                  {asGuardian ? 'Nombre del tutor/a' : 'Nombre de quien firma (opcional)'}
                  <input
                    className="input"
                    value={signerName}
                    onChange={e => setSignerName(e.target.value)}
                    maxLength={120}
                    required={asGuardian}
                  />
                </label>
                <label className="fieldLabel">
                  Nota (opcional)
                  <input
                    className="input"
                    value={note}
                    onChange={e => setNote(e.target.value)}
                    maxLength={500}
                    placeholder="Ej.: formulario firmado el 28/09"
                  />
                </label>
              </div>
              {editorError ? <div className="alert error">{editorError}</div> : null}
              {editorSuccess ? <div className="alert success">{editorSuccess}</div> : null}
              <div>
                <button className="button" type="submit" disabled={saving}>
                  {saving ? 'Guardando…' : 'Registrar autorización'}
                </button>
              </div>
            </form>
          ) : editorError ? (
            <div className="alert error">{editorError}</div>
          ) : null}

          {history?.history.length ? (
            <details>
              <summary>Historial ({history.history.length})</summary>
              <ul className="timeline compact">
                {history.history.map(h => (
                  <li key={h.id}>
                    <span className="timeline-title">
                      {CONSENT_BY_KIND[h.kind]?.title ?? h.kind}:{' '}
                      {h.granted ? 'acepta' : 'no acepta'}
                    </span>
                    <span className="muted">
                      {' '}
                      · {new Date(h.createdAt).toLocaleString('es-CL')}
                      {h.source === 'STAFF'
                        ? ` · registrado por ${h.recordedBy ?? 'staff'}`
                        : h.source === 'GUARDIAN'
                          ? ' · desde la app del apoderado'
                          : ' · desde la app'}
                      {h.signerName
                        ? ` · ${h.signerIsGuardian ? 'tutor/a' : 'firma'}: ${h.signerName}`
                        : ''}
                      {h.note ? ` · ${h.note}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      ) : null}

      <div className="card stack">
        <div className="dojo-cardHeader">
          <h3 style={{ margin: 0 }}>Alumnos</h3>
          <div className="actionBar">
            <input
              className="input"
              type="search"
              placeholder="Buscar alumno…"
              value={query}
              onChange={e => setQuery(e.target.value)}
              aria-label="Buscar alumno"
              style={{ minWidth: 180 }}
            />
            <select
              className="input"
              value={filter}
              onChange={e => setFilter(e.target.value as Filter)}
              aria-label="Filtrar alumnos"
            >
              <option value="all">Todos</option>
              <option value="pending">Con pendientes</option>
              <option value="denied">Con alguna negativa</option>
              <option value="noPublic">No publicar imagen</option>
            </select>
          </div>
        </div>

        {visibleStudents.length ? (
          <div className="tableWrap">
            <table className="dataTable consentTable">
              <thead>
                <tr>
                  <th>Alumno</th>
                  {CONSENT_CATALOG.map(def => (
                    <th key={def.kind} title={def.title}>
                      {def.label}
                    </th>
                  ))}
                  <th>Última</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {visibleStudents.map(s => (
                  <tr key={s.userId} className={s.userId === selectedId ? 'is-selected' : undefined}>
                    <td data-label="Alumno">
                      <div style={{ fontWeight: 700 }}>{s.name}</div>
                      <div className="muted" style={{ fontSize: 12 }}>
                        {s.email}
                      </div>
                    </td>
                    {CONSENT_CATALOG.map(def => {
                      const c = s.consents[def.kind]
                      const detail = c.decidedAt
                        ? ` · ${formatDecisionDate(c.decidedAt)}${
                            c.source === 'STAFF' ? ' (registrado por staff)' : ''
                          }`
                        : ''
                      return (
                        <td key={def.kind} data-label={def.label}>
                          <span
                            className={`consentCell consentCell--${c.state}`}
                            title={`${def.title}: ${CONSENT_STATE_LABEL[c.state]}${detail}`}
                            aria-label={`${def.label}: ${CONSENT_STATE_LABEL[c.state]}`}
                          >
                            {CELL_SYMBOL[c.state]}
                          </span>
                        </td>
                      )
                    })}
                    <td className="muted" data-label="Última">
                      {formatDecisionDate(s.lastDecisionAt)}
                    </td>
                    <td data-label="">
                      <button
                        className="button ghost"
                        type="button"
                        onClick={() => selectStudent(s.userId)}
                      >
                        Registrar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">
            {overview.students.length
              ? 'Ningún alumno coincide con el filtro.'
              : 'Aún no hay alumnos en esta escuela.'}
          </p>
        )}
        <p className="muted" style={{ fontSize: 13, margin: 0 }}>
          ✓ acepta · ✕ no acepta · ? sin respuesta · ↻ desactualizada (cambió el texto, debe
          responder de nuevo).
        </p>
      </div>

      {overview.recent.length ? (
        <div className="card">
          <h3>Cambios recientes</h3>
          <ul className="timeline compact">
            {overview.recent.map(r => (
              <li key={r.id}>
                <span className="timeline-title">
                  {r.name} · {CONSENT_BY_KIND[r.kind]?.label ?? r.kind}:{' '}
                  {r.granted ? 'acepta' : 'no acepta'}
                </span>
                <span className="muted">
                  {' '}
                  · {new Date(r.createdAt).toLocaleString('es-CL')}
                  {r.source === 'STAFF'
                    ? ' · registrado por staff'
                    : r.source === 'GUARDIAN'
                      ? ' · desde la app del apoderado'
                      : ' · desde la app'}
                  {r.signerIsGuardian && r.signerName ? ` · tutor/a: ${r.signerName}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}

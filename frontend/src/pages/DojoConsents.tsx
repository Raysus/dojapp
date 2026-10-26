import { useSelectionReset } from '../hooks/useSelectionReset';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { Sheet } from '../components/AppUi'
import ConsentChoiceList from '../components/consents/ConsentChoiceList'
import LoadingCard from '../components/ui/LoadingCard'
import PageHeader from '../components/ui/PageHeader'
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus'
import {
  CONSENT_BY_KIND,
  CONSENT_CATALOG,
  CONSENT_STATE_LABEL,
} from '../legal/consents'
import { schoolBack } from '../platform/routes'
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
  const [searchParams] = useSearchParams()
  const [selectedId, setSelectedId] = useState<string | null>(() => searchParams.get('student'))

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

  const loadOverview = useCallback(async () => {
    if (!dojoId) return
    try {

      { const loadedValue = await getDojoConsents(dojoId); setOverview(loadedValue); }
    } catch (err) {
      setError(getNetworkErrorMessage(err) ?? 'No se pudieron cargar las autorizaciones.')
    } finally {
      setLoading(false)
    }
  }, [dojoId])

  useSelectionReset([loadOverview], () => {
    setError(null);
  });
  useEffect(() => {
    void Promise.resolve().then(loadOverview)
  }, [loadOverview])

  useSelectionReset([dojoId, selectedId], () => {
    setHistory(null);
    setEditorError(null);
    setEditorSuccess(null);
  });
  useEffect(() => {
    if (!dojoId || !selectedId) {
      return
    }
    let mounted = true

    getStudentConsents(dojoId, selectedId)
      .then(h => {
        if (!mounted) return
        setHistory(h)
        setSelection(initialSelection(h.current))
        setSignerName('')
        setAsGuardian(true)
        setNote('')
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

  const selectStudent = (userId: string) => setSelectedId(userId)
  const closeStudent = useCallback(() => setSelectedId(null), [])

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

  const header = (
    <PageHeader
      title="Autorizaciones"
      subtitle="Fotos, avisos, torneos y riesgos. Se guarda el sí y también el no."
      back={schoolBack(dojoId)}
      action={
        overview?.students.length ? (
          <button
            className="button secondary small"
            type="button"
            onClick={() => downloadCsv(overview)}
          >
            Exportar CSV
          </button>
        ) : null
      }
    />
  )

  if (loading) {
    return (
      <div className="stack">
        {header}
        <LoadingCard message="Cargando autorizaciones…" />
      </div>
    )
  }

  if (error || !overview) {
    return (
      <div className="stack">
        {header}
        <div className="alert error">{error ?? 'Sin datos.'}</div>
      </div>
    )
  }

  const { kpis, byKind } = overview
  const counts: Record<Filter, number> = {
    all: overview.students.length,
    pending: kpis.pendingStudents,
    denied: kpis.studentsWithDenials,
    noPublic: kpis.noPublicImage,
  }
  const filters: Array<{ id: Filter; label: string }> = [
    { id: 'all', label: 'Todos' },
    { id: 'pending', label: 'Pendientes' },
    { id: 'denied', label: 'Con un no' },
    { id: 'noPublic', label: 'Sin redes' },
  ]

  return (
    <div className="stack">
      {header}

      <section className="card consentSummary" aria-label="Resumen">
        <div className="consentSummary-main">
          <span className="consentSummary-value">
            {kpis.completeStudents}
            <small> de {kpis.totalStudents}</small>
          </span>
          <span className="muted">alumnos respondieron todo</span>
        </div>
        <div
          className="consentProgress"
          role="progressbar"
          aria-valuenow={kpis.completionRate}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <span style={{ width: `${kpis.completionRate}%` }} />
        </div>
        <div className="consentSummary-facts">
          <button type="button" onClick={() => setFilter('pending')}>
            <strong className={kpis.pendingStudents ? 'is-warning' : undefined}>
              {kpis.pendingStudents}
            </strong>
            <span>con pendientes</span>
          </button>
          <button type="button" onClick={() => setFilter('noPublic')}>
            <strong className={kpis.noPublicImage ? 'is-danger' : undefined}>
              {kpis.noPublicImage}
            </strong>
            <span>sin redes</span>
          </button>
          <button type="button" onClick={() => setFilter('denied')}>
            <strong>{kpis.studentsWithDenials}</strong>
            <span>con un no</span>
          </button>
        </div>
        <p className="muted consentSummary-note">
          Última respuesta: {formatDecisionDate(kpis.lastActivityAt)}
          {kpis.staleDecisions
            ? ` · ${kpis.staleDecisions} por renovar (cambió el texto)`
            : ''}
        </p>
      </section>

      {noPublish.length ? (
        <section className="card consentWarning">
          <h3>Antes de publicar fotos o videos</h3>
          <p className="muted">Estos alumnos no deben salir en redes ni en la web de la escuela.</p>
          <div className="student-pills">
            {noPublish.map((s) => {
              const state = s.consents.IMAGE_USE.state;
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
        </section>
      ) : null}

      <section className="stack consentStudents">
        <div className="consentStudents-tools">
          <input
            className="input"
            type="search"
            placeholder="Buscar alumno…"
            value={query}
            onChange={e => setQuery(e.target.value)}
            aria-label="Buscar alumno"
          />
          <div className="segmented" role="group" aria-label="Filtrar alumnos">
            {filters.map(f => (
              <button
                key={f.id}
                type="button"
                className={filter === f.id ? 'is-active' : undefined}
                aria-pressed={filter === f.id}
                onClick={() => setFilter(f.id)}
              >
                {f.label} <span className="muted">{counts[f.id]}</span>
              </button>
            ))}
          </div>
        </div>

        {visibleStudents.length ? (
          <ul className="consentStudentList">
            {visibleStudents.map(s => (
              <li key={s.userId}>
                <button
                  type="button"
                  className="consentStudent"
                  onClick={() => selectStudent(s.userId)}
                >
                  <span className="consentStudent-who">
                    <strong>{s.name}</strong>
                    <span className="muted">
                      {s.complete
                        ? 'Todo respondido'
                        : s.canParticipate === false && s.pendingCount === 0 ? 'Participación suspendida' : `${s.pendingCount} pendiente${s.pendingCount === 1 ? '' : 's'}`}
                      {s.deniedCount ? ` · ${s.deniedCount} no` : ''}
                    </span>
                  </span>
                  <span className="consentStudent-cells">
                    {CONSENT_CATALOG.map(def => {
                      const c = s.consents[def.kind]
                      return (
                        <span
                          key={def.kind}
                          className={`consentCell consentCell--${c.state}`}
                          title={`${def.title}: ${CONSENT_STATE_LABEL[c.state]}`}
                          aria-label={`${def.label}: ${CONSENT_STATE_LABEL[c.state]}`}
                        >
                          {CELL_SYMBOL[c.state]}
                        </span>
                      )
                    })}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="emptyHint">
            {overview.students.length
              ? 'Ningún alumno coincide con el filtro.'
              : 'Aún no hay alumnos en esta escuela.'}
          </p>
        )}
        <p className="muted consentKey">
          Orden: {CONSENT_CATALOG.map(def => def.label).join(' · ')}. ✓ acepta · ✕ no acepta · ?
          sin respuesta · ↻ por renovar.
        </p>
      </section>

      <details className="card consentMore">
        <summary>Resumen por autorización</summary>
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
      </details>

      {overview.recent.length ? (
        <details className="card consentMore">
          <summary>Cambios recientes ({overview.recent.length})</summary>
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
        </details>
      ) : null}

      {selectedId ? (
        <Sheet title={history?.student.name ?? 'Alumno'} onClose={closeStudent}>
          <p className="muted" style={{ marginTop: 0 }}>
            Registra las autorizaciones entregadas por el alumno o su tutor/a, por ejemplo mediante un formulario en papel.
          </p>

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
              {editorError ? <div className="alert error">{editorError}</div> : null}
              {editorSuccess ? <div className="alert success">{editorSuccess}</div> : null}
              <button className="button" type="submit" disabled={saving}>
                {saving ? 'Guardando…' : 'Registrar autorización'}
              </button>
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
                      {h.textSnapshot ? <details><summary>Texto registrado · {h.version}</summary><p style={{ whiteSpace: 'pre-wrap' }}>{h.textSnapshot}</p></details> : null}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </Sheet>
      ) : null}
    </div>
  )
}

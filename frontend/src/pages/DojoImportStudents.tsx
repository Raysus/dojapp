import { useEffect, useMemo, useState, type ChangeEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import LoadingCard from '../components/ui/LoadingCard'
import PageHeader from '../components/ui/PageHeader'
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus'
import { professorDojoPath } from '../platform/routes'
import { getDojoBilling, type BillingUsage } from '../services/billing.service'
import { getDojoGrades } from '../services/dojos.service'
import { importStudents, type ImportRowResult } from '../services/students.service'
import { apiErrorMessage } from '../utils/apiError'
import { formatRut } from '../utils/rut'
import { readSpreadsheet, type Sheet } from '../utils/spreadsheet'
import { IMPORT_CHUNK, IMPORT_MAX_ROWS, buildPreview, templateCsv, type ImportGrade } from '../utils/studentImport'

type Outcome = Pick<ImportRowResult, 'status' | 'message'>

const STATUS_LABEL: Record<ImportRowResult['status'], string> = {
  created: 'Creado',
  enrolled: 'Sumado',
  already: 'Ya estaba',
  error: 'No se agregó',
}

export default function DojoImportStudents() {
  const { dojoId } = useParams()
  const [grades, setGrades] = useState<ImportGrade[]>([])
  const [billing, setBilling] = useState<BillingUsage | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [defaultGradeId, setDefaultGradeId] = useState<string | null>(null)
  const [fileName, setFileName] = useState('')
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [sendInvites, setSendInvites] = useState(true)
  const [tutorOk, setTutorOk] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [outcomes, setOutcomes] = useState<Map<number, Outcome> | null>(null)
  const [stopError, setStopError] = useState<string | null>(null)

  useEffect(() => {
    if (!dojoId) return
    Promise.all([getDojoGrades(dojoId), getDojoBilling(dojoId).catch(() => null)])
      .then(([list, usage]) => {
        const sorted = [...list].sort((a, b) => a.order - b.order)
        setGrades(sorted)
        setDefaultGradeId(sorted[0]?.id ?? null)
        setBilling(usage)
      })
      .catch(err => setLoadError(getNetworkErrorMessage(err) ?? apiErrorMessage(err) ?? 'No se pudo cargar la escuela.'))
      .finally(() => setLoading(false))
  }, [dojoId])

  const preview = useMemo(
    () => (sheet ? buildPreview(sheet, grades, defaultGradeId) : null),
    [sheet, grades, defaultGradeId],
  )
  const ready = preview?.rows.filter(r => !r.problems.length) ?? []
  const withProblems = (preview?.rows.length ?? 0) - ready.length
  const seatsLeft = billing?.cap != null ? Math.max(0, billing.cap - billing.used) : null
  const importing = progress !== null && outcomes === null
  const locked = progress !== null

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setFileError(null)
    setSheet(null)
    setFileName(file.name)
    try {
      setSheet(await readSpreadsheet(file))
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'No se pudo leer el archivo.')
    }
  }

  const downloadTemplate = () => {
    const url = URL.createObjectURL(new Blob([templateCsv(grades)], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'plantilla-alumnos.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  const onImport = async () => {
    if (!dojoId || !ready.length || !tutorOk) return
    setStopError(null)
    setProgress({ done: 0, total: ready.length })
    const results = new Map<number, Outcome>()
    for (let start = 0; start < ready.length; start += IMPORT_CHUNK) {
      const chunk = ready.slice(start, start + IMPORT_CHUNK)
      try {
        const res = await importStudents(dojoId, {
          rows: chunk.map(r => ({ name: r.name, email: r.email, rut: r.rut ?? '', gradeId: r.gradeId ?? '' })),
          sendInvites,
          tutorOk: true,
        })
        for (const r of res.results) results.set(chunk[r.index].line, { status: r.status, message: r.message })
      } catch (err) {
        setStopError(
          apiErrorMessage(err) ?? getNetworkErrorMessage(err) ?? 'Se cortó la importación. Revisa tu conexión.',
        )
        break
      }
      setProgress({ done: Math.min(start + chunk.length, ready.length), total: ready.length })
    }
    setOutcomes(results)
  }

  const reset = () => {
    setSheet(null)
    setFileName('')
    setProgress(null)
    setOutcomes(null)
    setStopError(null)
    setTutorOk(false)
  }

  const counts = outcomes
    ? [...outcomes.values()].reduce<Record<string, number>>((acc, o) => ({ ...acc, [o.status]: (acc[o.status] ?? 0) + 1 }), {})
    : null

  if (loading) return <LoadingCard message="Cargando la escuela…" />

  return (
    <div className="stack">
      <PageHeader
        title="Importar alumnos"
        subtitle="Sube una planilla Excel (.xlsx) o CSV con Nombre, Correo y RUT. El grado es opcional."
        back={dojoId ? { to: `${professorDojoPath(dojoId)}/alumnos`, label: 'Alumnos' } : undefined}
      />

      {loadError ? <div className="alert error">{loadError}</div> : null}

      <section className="card stack">
        <div className="formActions">
          {!locked ? (
            <label className="button">
              {fileName ? 'Elegir otro archivo' : 'Elegir archivo'}
              <input
                type="file"
                accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                hidden
                onChange={e => void onFile(e)}
              />
            </label>
          ) : null}
          <button className="button secondary" type="button" onClick={downloadTemplate}>
            Descargar plantilla
          </button>
          {fileName ? <span className="muted">{fileName}</span> : null}
        </div>

        {grades.length ? (
          <label className="fieldLabel" style={{ maxWidth: 320 }}>
            Grado para las filas sin grado
            <select
              className="input"
              value={defaultGradeId ?? ''}
              disabled={locked}
              onChange={e => setDefaultGradeId(e.target.value || null)}
            >
              {grades.map(g => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="alert error">La escuela todavía no tiene grados. Créalos antes de importar.</p>
        )}

        {fileError ? <p className="alert error">{fileError}</p> : null}
        {preview?.missing.length ? (
          <p className="alert error">
            No encontramos {preview.missing.length > 1 ? 'las columnas' : 'la columna'} {preview.missing.join(', ')}.
            La primera fila debe tener los títulos, como en la plantilla.
          </p>
        ) : null}
        {preview && !preview.missing.length && !preview.rows.length ? (
          <p className="alert error">El archivo no tiene alumnos debajo de los títulos.</p>
        ) : null}
      </section>

      {preview?.rows.length ? (
        <section className="card stack">
          <div className="dojo-cardHeader">
            <h3 style={{ margin: 0 }}>
              {outcomes ? 'Resultado' : `${ready.length} listos${withProblems ? ` · ${withProblems} con problemas` : ''}`}
            </h3>
            {counts ? (
              <span className="muted">
                {[
                  counts.created ? `${counts.created} creados` : null,
                  counts.enrolled ? `${counts.enrolled} sumados` : null,
                  counts.already ? `${counts.already} ya estaban` : null,
                  counts.error ? `${counts.error} sin agregar` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            ) : null}
          </div>

          {preview.truncated ? (
            <p className="alert error">Solo se leen las primeras {IMPORT_MAX_ROWS} filas. Divide el archivo para el resto.</p>
          ) : null}
          {!outcomes && seatsLeft !== null && ready.length > seatsLeft ? (
            <p className="alert error">
              Tu plan tiene cupo para {seatsLeft} {seatsLeft === 1 ? 'alumno' : 'alumnos'} más. Las filas que no quepan
              no se agregarán.{' '}
              <Link className="link" to={`/dojos/${dojoId}/plan`}>
                Ver planes
              </Link>
            </p>
          ) : null}
          {stopError ? <p className="alert error">{stopError}</p> : null}

          <div className="tableWrap">
            <table className="dataTable">
              <thead>
                <tr>
                  <th>Fila</th>
                  <th>Nombre</th>
                  <th>Correo</th>
                  <th>RUT</th>
                  <th>Grado</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {preview.rows.map(row => {
                  const outcome = outcomes?.get(row.line)
                  const bad = row.problems.length > 0 || outcome?.status === 'error'
                  return (
                    <tr key={row.line}>
                      <td>{row.line}</td>
                      <td>{row.name || '—'}</td>
                      <td>{row.email || '—'}</td>
                      <td>{row.rut ? formatRut(row.rut) : row.rawRut || '—'}</td>
                      <td>{row.gradeName || '—'}</td>
                      <td style={bad ? { color: 'var(--danger)' } : undefined}>
                        {outcome
                          ? outcome.message
                            ? `${STATUS_LABEL[outcome.status]}: ${outcome.message}`
                            : STATUS_LABEL[outcome.status]
                          : row.problems.length
                          ? row.problems.join('. ')
                          : outcomes
                          ? 'Sin enviar'
                          : 'Listo'}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {outcomes ? (
            <div className="formActions">
              <Link className="button" to={dojoId ? `${professorDojoPath(dojoId)}/alumnos` : '/professor'}>
                Ver alumnos
              </Link>
              <button className="button secondary" type="button" onClick={reset}>
                Importar otro archivo
              </button>
              {sendInvites && counts?.created ? (
                <span className="muted">Las invitaciones salen de a una durante los próximos minutos.</span>
              ) : null}
            </div>
          ) : (
            <>
              <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontWeight: 500 }}>
                <input
                  type="checkbox"
                  checked={sendInvites}
                  disabled={locked}
                  onChange={e => setSendInvites(e.target.checked)}
                  style={{ marginTop: 3 }}
                />
                <span>Enviar ahora el correo para que cada alumno nuevo cree su contraseña</span>
              </label>
              <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontWeight: 500 }}>
                <input
                  type="checkbox"
                  checked={tutorOk}
                  disabled={locked}
                  onChange={e => setTutorOk(e.target.checked)}
                  style={{ marginTop: 3 }}
                />
                <span>
                  Confirmo que estos alumnos son mayores de edad o que sus tutores autorizaron el alta de sus cuentas.
                </span>
              </label>
              <div className="formActions">
                <button
                  className="button"
                  type="button"
                  disabled={!ready.length || !tutorOk || importing}
                  onClick={() => void onImport()}
                >
                  {importing && progress
                    ? `Importando ${progress.done} de ${progress.total}…`
                    : `Importar ${ready.length} ${ready.length === 1 ? 'alumno' : 'alumnos'}`}
                </button>
              </div>
            </>
          )}
        </section>
      ) : null}
    </div>
  )
}

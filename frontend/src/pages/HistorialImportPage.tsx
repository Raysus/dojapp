import ImportColumnMapper from '../components/ImportColumnMapper'
import type { Sheet } from '../utils/spreadsheet'
import { useEffect, useState, type ChangeEvent } from 'react'
import { useParams } from 'react-router-dom'
import PageHeader from '../components/ui/PageHeader'
import ImportReviewTable from '../components/ImportReviewTable'
import { useNetworkStatus } from '../hooks/useNetworkStatus'
import { useSelectionReset } from '../hooks/useSelectionReset'
import { schoolBack } from '../platform/routes'
import { confirmHistory, listImportBatches, previewHistory, type HistoricalRow, type ImportBatch, type ImportPreview } from '../services/recordImports.service'
import { apiErrorMessage } from '../utils/apiError'
import { downloadImportTemplate, historicalTemplate, parseHistoricalSheet } from '../utils/recordImport'
import { readSpreadsheet } from '../utils/spreadsheet'
import '../styles/record-imports.css'

const batchLabel = { HISTORY_ATTENDANCE: 'Historial de asistencia', HISTORY_PAYMENT: 'Historial de pagos', BANK: 'Conciliación bancaria' }
export default function HistorialImportPage() {
  const { dojoId = '' } = useParams()
  const online = useNetworkStatus()
  const [sheet,setSheet]=useState<Sheet|null>(null)
  const [kind, setKind] = useState<'ATTENDANCE' | 'PAYMENT'>('ATTENDANCE')
  const [rows, setRows] = useState<HistoricalRow[]>([])
  const [fileName, setFileName] = useState('')
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [batches, setBatches] = useState<ImportBatch[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [retry, setRetry] = useState(0)
  useSelectionReset([dojoId, kind], () => {
    setSheet(null); setRows([]); setFileName(''); setPreview(null); setConfirmed(false); setError(''); setNotice('')
  })
  useEffect(() => {
    let alive = true
    if (online) listImportBatches(dojoId).then(result => { if (alive) setBatches(result) }).catch(() => { if (alive) setBatches(null) })
    return () => { alive = false }
  }, [dojoId, online, retry])
  const loadFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file || busy) return
    setBusy(true); setSheet(null); setError(''); setNotice(''); setPreview(null); setConfirmed(false); setRows([]); setFileName('')
    try { const raw=await readSpreadsheet(file); setSheet(raw); setFileName(file.name); const parsed = parseHistoricalSheet(raw, kind); setRows(parsed); setFileName(file.name) }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo leer el archivo.') }
    finally { setBusy(false); event.target.value = '' }
  }
  const inspect = async () => {
    if (!online || busy || !rows.length) return
    setBusy(true); setError(''); setNotice(''); setConfirmed(false)
    try { setPreview(await previewHistory(dojoId, kind, rows)) }
    catch (e) { setPreview(null); setError(apiErrorMessage(e) ?? 'No se pudo comprobar el archivo. No se guardaron registros.') }
    finally { setBusy(false) }
  }
  const save = async () => {
    if (!online || busy || !confirmed || !preview?.canConfirm || !preview.previewToken) return
    setBusy(true); setError(''); setNotice('')
    try {
      const result = await confirmHistory(dojoId, kind, rows, preview.previewToken)
      setNotice(result.repeated ? 'Estos registros ya estaban importados. No se duplicaron.' : `Importación confirmada: ${result.count} registros incorporados o vinculados al historial.`)
      setPreview(null); setConfirmed(false); setRetry(value => value + 1)
    } catch (e) { setPreview(null); setConfirmed(false); setError(apiErrorMessage(e) ?? 'No se pudo confirmar. Genera una nueva vista previa antes de intentarlo otra vez.') }
    finally { setBusy(false) }
  }
  return <div className="stack recordImport">
    <PageHeader title="Importar historial" subtitle="Incorpora registros anteriores después de comprobarlos. Los datos existentes se conservan." back={schoolBack(dojoId)} />
    {!online ? <p className="alert" role="status">Necesitas conexión para comprobar y confirmar importaciones. El archivo abierto se conserva mientras permanezcas en esta página.</p> : null}
    {error ? <p className="alert error" role="alert">{error}</p> : null}
    {notice ? <p className="alert success" role="status">{notice}</p> : null}
    <section className="card stack">
      <h2>1. Preparar el archivo</h2>
      <label className="fieldLabel">Registros que deseas importar<select className="input" value={kind} disabled={busy} onChange={event => setKind(event.target.value as typeof kind)}><option value="ATTENDANCE">Asistencias históricas</option><option value="PAYMENT">Pagos históricos ya recibidos</option></select></label>
      <p className="muted">Formato Excel (.xlsx) o CSV; máximo 500 filas y 5 MB. Usa fechas YYYY-MM-DD o DD/MM/YYYY y alumnos ya matriculados. Las fechas numéricas de Excel se reconocen automáticamente según el calendario del archivo.</p>
      {kind === 'ATTENDANCE' ? <p>Identifica al alumno por RUT, correo o ID. El ID de clase es opcional: vacío corresponde a la lista del día. No se sobrescriben asistencias diferentes ni se importan sesiones suspendidas.</p> : <p>Importa solo pagos que ya recibiste, con una referencia única y monto entero en pesos chilenos. No se inicia ningún cobro ni se aplica una comisión. Si ya existe una deuda o un pago semejante, debe revisarse antes de incorporarlo.</p>}
      <button className="button ghost" type="button" onClick={() => downloadImportTemplate(historicalTemplate(kind), kind === 'ATTENDANCE' ? 'plantilla-asistencias.csv' : 'plantilla-pagos-historicos.csv')}>Descargar plantilla CSV</button>
      <label className="fieldLabel">Archivo Excel o CSV<input className="input" type="file" accept=".csv,.xlsx" disabled={busy || !online} onChange={event => void loadFile(event)} /></label>
      {fileName ? <p>{fileName} · {rows.length} filas leídas. Aún no se guardaron registros.</p> : null}
      <button className="button secondary" type="button" disabled={busy || !online || !rows.length} onClick={() => void inspect()}>{busy ? 'Procesando…' : 'Comprobar archivo sin guardar'}</button>
    </section>
    {sheet?<ImportColumnMapper key={`${dojoId}-${kind}-${fileName}`} sheet={sheet} kind={kind} dojoId={dojoId} onApply={mapped=>{try{setRows(parseHistoricalSheet(mapped,kind));setPreview(null);setConfirmed(false);setError('');setNotice('Columnas aplicadas. Comprueba el archivo para generar una nueva vista previa.')}catch(e){setError(e instanceof Error?e.message:'Revisa las columnas seleccionadas.')}}}/>:null}
    {preview ? <section className="card stack" aria-label="Confirmación de importación">
      <h2>2. Revisar y confirmar</h2>
      <p>{preview.readyCount} nuevos · {preview.existingCount} coinciden con registros existentes · {preview.duplicateCount} ya importados · {preview.errorCount} con errores.</p>
      <ImportReviewTable rows={preview.rows} />
      {preview.errorCount ? <p className="alert">Corrige las filas indicadas y vuelve a cargar el archivo. Ninguna fila se guarda mientras haya errores.</p> : null}
      {preview.canConfirm ? <>
        <label className="recordImport-confirm"><input type="checkbox" checked={confirmed} disabled={busy || !online} onChange={event => setConfirmed(event.target.checked)} /><span>Revisé los alumnos, las fechas y los registros. Confirmo que el historial corresponde a esta escuela.</span></label>
        <p className="muted">La vista previa vence a los 15 minutos. Al confirmar se comprueban nuevamente los datos y los permisos; un conflicto cancela todo el lote.</p>
        <button className="button" type="button" disabled={busy || !online || !confirmed} onClick={() => void save()}>{busy ? 'Guardando…' : 'Confirmar importación del historial'}</button>
      </> : null}
    </section> : null}
    <section className="card stack"><h2>Importaciones confirmadas</h2><p className="muted">Últimos 50 lotes de esta escuela. No se conserva el archivo original.</p>{batches ? batches.length ? <ul className="content-list">{batches.map(batch => <li key={batch.id}><strong>{batchLabel[batch.kind]}</strong> · {batch.count} registros · {new Date(batch.createdAt).toLocaleString('es-CL', { timeZone: 'America/Santiago' })}</li>)}</ul> : <p>No hay importaciones confirmadas.</p> : <p>No se pudo consultar el historial de lotes. Puedes actualizarlo cuando tengas conexión.</p>}<button className="button ghost" type="button" disabled={busy || !online} onClick={() => setRetry(value => value + 1)}>Actualizar lotes</button></section>
  </div>
}

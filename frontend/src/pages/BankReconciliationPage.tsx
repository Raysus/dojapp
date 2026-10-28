import BankAllocationEditor from '../components/BankAllocationEditor'
import ImportColumnMapper from '../components/ImportColumnMapper'
import type { Sheet } from '../utils/spreadsheet'
import { useState, type ChangeEvent } from 'react'
import { useParams } from 'react-router-dom'
import PageHeader from '../components/ui/PageHeader'
import ImportReviewTable from '../components/ImportReviewTable'
import { useNetworkStatus } from '../hooks/useNetworkStatus'
import { useSelectionReset } from '../hooks/useSelectionReset'
import { schoolBack } from '../platform/routes'
import { confirmBank, previewBank, type BankPreview, type BankRow, type BankSelection } from '../services/recordImports.service'
import { apiErrorMessage } from '../utils/apiError'
import { bankTemplate, downloadImportTemplate, parseBankSheet } from '../utils/recordImport'
import { readSpreadsheet } from '../utils/spreadsheet'
import '../styles/record-imports.css'

const money = (value: number) => `$${value.toLocaleString('es-CL')}`
export default function BankReconciliationPage() {
  const { dojoId = '' } = useParams()
  const online = useNetworkStatus()
  const [sheet,setSheet]=useState<Sheet|null>(null)
  const [advanced,setAdvanced]=useState(false)
  const [rows, setRows] = useState<BankRow[]>([])
  const [fileName, setFileName] = useState('')
  const [omitted, setOmitted] = useState(0)
  const [preview, setPreview] = useState<BankPreview | null>(null)
  const [selections, setSelections] = useState<Record<number, string>>({})
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  useSelectionReset([dojoId], () => {
    setSheet(null); setRows([]); setFileName(''); setOmitted(0); setPreview(null); setSelections({}); setConfirmed(false); setError(''); setNotice('')
  })
  const load = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file || busy) return
    setBusy(true); setSheet(null); setError(''); setNotice(''); setRows([]); setFileName(''); setPreview(null); setSelections({}); setConfirmed(false)
    try {
      const raw=await readSpreadsheet(file); setSheet(raw); setFileName(file.name); const parsed = parseBankSheet(raw)
      setRows(parsed.rows); setOmitted(parsed.omitted); setFileName(file.name)
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo leer la cartola.') }
    finally { setBusy(false); event.target.value = '' }
  }
  const inspect = async () => {
    if (!online || busy || !rows.length) return
    setBusy(true); setError(''); setNotice(''); setConfirmed(false); setSelections({}); setAdvanced(false)
    try { setPreview(await previewBank(dojoId, rows)) }
    catch (e) { setPreview(null); setError(apiErrorMessage(e) ?? 'No se pudo comprobar la cartola. No se modificó ningún cobro.') }
    finally { setBusy(false) }
  }
  const chosen: BankSelection[] = preview ? Object.entries(selections).flatMap(([line, id]) => {
    const charge = preview.charges.find(item => item.id === id)
    return charge ? [{ line: Number(line), entryId: charge.id, expectedAmountCents: charge.amountCents, expectedUpdatedAt: charge.updatedAt }] : []
  }) : []
  const save = async () => {
    if (!online || busy || !confirmed || !preview?.previewToken || !chosen.length) return
    setBusy(true); setError(''); setNotice('')
    try {
      const result = await confirmBank(dojoId, rows, preview.previewToken, chosen)
      setNotice(result.repeated ? 'Estos abonos ya estaban conciliados. No se registraron pagos duplicados.' : `Conciliación confirmada: ${result.count} ${result.count === 1 ? 'cobro marcado como pagado' : 'cobros marcados como pagados'}.`)
      setPreview(null); setSelections({}); setConfirmed(false)
    } catch (e) {
      setPreview(null); setSelections({}); setConfirmed(false)
      setError(apiErrorMessage(e) ?? 'No se pudo confirmar. Comprueba nuevamente la cartola y los saldos.')
    } finally { setBusy(false) }
  }
  return <div className="stack recordImport">
    <PageHeader title="Conciliación bancaria" subtitle="Revisa los abonos de tu cartola y confirma a qué cobro corresponde cada uno." back={schoolBack(dojoId)} />
    {!online ? <p className="alert" role="status">Necesitas conexión para comprobar saldos y confirmar la conciliación. Las selecciones se conservan mientras permanezcas en esta página.</p> : null}
    {error ? <p className="alert error" role="alert">{error}</p> : null}
    {notice ? <p className="alert success" role="status">{notice}</p> : null}
    <section className="card stack"><h2>1. Cargar abonos bancarios</h2>
      <p>Usa una cartola Excel (.xlsx) o CSV con Fecha, Referencia y Abono. El archivo debe distinguir abonos de cargos; los cargos se omiten. Máximo 500 filas y 5 MB. Adapta los encabezados a la plantilla si tu banco usa otro formato.</p>
      <p className="muted">No se conecta tu cuenta bancaria ni se transfieren fondos. La cartola es una fuente para revisar: el profesor confirma los cobros. Conserva las referencias como texto y no incluyas datos de tarjetas o claves.</p>
      <button className="button ghost" type="button" onClick={() => downloadImportTemplate(bankTemplate(), 'plantilla-cartola-abonos.csv')}>Descargar plantilla de cartola</button>
      <label className="fieldLabel">Cartola Excel o CSV<input className="input" type="file" accept=".csv,.xlsx" disabled={busy || !online} onChange={event => void load(event)} /></label>
      {fileName ? <p>{fileName} · {rows.length} abonos para revisar · {omitted} filas de cargos o sin abono omitidas. Aún no se modificaron cobros.</p> : null}
      <button className="button secondary" type="button" disabled={busy || !online || !rows.length} onClick={() => void inspect()}>{busy ? 'Procesando…' : 'Comprobar cartola sin guardar'}</button>
    </section>
    {sheet?<ImportColumnMapper key={`${dojoId}-${fileName}`} sheet={sheet} kind="BANK" dojoId={dojoId} onApply={mapped=>{try{const parsed=parseBankSheet(mapped);setRows(parsed.rows);setOmitted(parsed.omitted);setPreview(null);setSelections({});setConfirmed(false);setError('');setNotice('Columnas aplicadas. Comprueba nuevamente la cartola.')}catch(e){setError(e instanceof Error?e.message:'Revisa las columnas seleccionadas.')}}}/>:null}
    {preview ? <section className="card stack" aria-label="Revisión de conciliación"><h2>2. Revisar y asignar cobros</h2>
      <p>{preview.readyCount} abonos nuevos · {preview.duplicateCount} ya conciliados · {preview.errorCount} con errores.</p>
      <ImportReviewTable rows={preview.rows} />
      {preview.errorCount ? <p className="alert">Corrige el archivo antes de continuar. No se modifica ningún cobro si hay errores.</p> : <>
        <button className="button secondary" type="button" disabled={busy||!online} onClick={()=>{setAdvanced(!advanced);setConfirmed(false);setSelections({})}}>{advanced?'Volver a una coincidencia por abono':'Distribuir entre varios cobros o combinar abonos'}</button>
        {advanced?<BankAllocationEditor dojoId={dojoId} rows={rows} preview={preview} onDone={message=>{setNotice(message);setPreview(null);setSelections({});setConfirmed(false);setAdvanced(false)}}/>:<>
        <p>Se muestran hasta 500 cobros pendientes de esta escuela. Cada abono se puede asignar a un cobro del mismo monto en pesos chilenos. Los importes coincidentes son sugerencias; no se asignan automáticamente.</p>
        <div className="recordImport-matches">{preview.rows.filter(row => row.status === 'READY').map(row => {
          const matching = preview.charges.filter(charge => charge.amountCents === row.amountCents)
          return <article className="recordImport-match stack" key={row.line}>
            <h3>Fila {row.line} · {row.reference}</h3><p>{row.date} · {money(row.amountCents ?? 0)}</p>
            <label className="fieldLabel">Cobro para el abono de la fila {row.line}<select className="input" value={selections[row.line] ?? ''} disabled={busy || !online} onChange={event => { setSelections(values => ({ ...values, [row.line]: event.target.value })); setConfirmed(false) }}><option value="">No conciliar este abono</option>{matching.map(charge => <option key={charge.id} value={charge.id} disabled={Object.entries(selections).some(([line, id]) => Number(line) !== row.line && id === charge.id)}>{charge.studentName ? `${charge.studentName} · ` : ''}{charge.title} · {money(charge.amountCents)}</option>)}</select></label>
            {!matching.length ? <p className="muted">No hay un cobro pendiente del mismo monto. Revisa Caja o registra un abono familiar desde Pagos por familia.</p> : null}
          </article>
        })}</div>
        {preview.rows.some(row => row.status === 'READY') ? <>
          <p className="muted">Los cobros con abonos, descuentos, un mandato automático o un pago en línea aprobado o por conciliar requieren su revisión específica. La confirmación los vuelve a comprobar y rechaza todo el lote si hay un conflicto.</p>
          <label className="recordImport-confirm"><input type="checkbox" checked={confirmed} disabled={busy || !online || !chosen.length} onChange={event => setConfirmed(event.target.checked)} /><span>Comprobé el origen de los abonos y la correspondencia de los {chosen.length} cobros seleccionados.</span></label>
          <button className="button" type="button" disabled={busy || !online || !confirmed || !chosen.length} onClick={() => void save()}>{busy ? 'Confirmando…' : `Confirmar ${chosen.length} ${chosen.length === 1 ? 'conciliación' : 'conciliaciones'}`}</button>
        </> : null}
        </>}
      </>}
    </section> : null}
  </div>
}

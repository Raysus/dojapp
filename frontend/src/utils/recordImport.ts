import type { BankRow, HistoricalRow } from '../services/recordImports.service'
import { excelDate, sheetMetadata, type Sheet } from './spreadsheet'

const fold = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
const aliases = {
  date: ['fecha', 'date'], rut: ['rut', 'run', 'rut alumno'], email: ['correo', 'email', 'correo alumno'],
  studentId: ['id alumno', 'studentid'], slotId: ['id clase', 'slotid', 'id horario'],
  present: ['presente', 'asistencia', 'estado'], late: ['tarde', 'atraso'],
  amount: ['monto', 'monto clp', 'importe', 'abono'], reference: ['referencia', 'comprobante', 'numero operacion', 'id operacion'],
  title: ['concepto', 'titulo', 'descripcion'], category: ['categoria'], period: ['periodo', 'mes'],
  debit: ['cargo', 'debito'], type: ['tipo', 'tipo movimiento'],
} satisfies Record<string, string[]>
export type ImportColumn = keyof typeof aliases
type Column = ImportColumn
export const importColumnAliases = aliases
export function detectImportColumns(sheet: Sheet) { const found: Partial<Record<Column,number>>={}; (sheet[0]??[]).forEach((cell,index)=>{for(const key of Object.keys(aliases) as Column[])if(aliases[key].includes(fold(cell)) && found[key]===undefined) found[key]=index});return found }
export function mapImportSheet(sheet:Sheet,mapping:Partial<Record<Column,number>>,kind:string):Sheet {const fields=Object.keys(mapping) as Column[];return sheetMetadata([fields.map(field=>field==='amount'&&kind==='BANK'?'Abono':aliases[field][0]),...sheet.slice(1).map(row=>fields.map(field=>row[mapping[field]!]??''))],sheet.source??'csv',sheet.date1904??false)}
function columns(sheet: Sheet) {
  const rows = sheet.map((cells, index) => ({ cells: cells.map(cell => cell.trim()), line: index + 1 })).filter(row => row.cells.some(Boolean))
  if (rows.length < 2) throw new Error('El archivo debe incluir encabezados y al menos una fila.')
  if (rows.length > 501) throw new Error('El máximo es de 500 filas. Divide el archivo antes de continuar.')
  const [header, ...body] = rows
  const found: Partial<Record<Column, number>> = {}
  header.cells.forEach((cell, index) => {
    for (const key of Object.keys(aliases) as Column[]) {
      if (aliases[key].includes(fold(cell)) && found[key] === undefined) found[key] = index
    }
  })
  return { found, body, header: header.cells, cell: (row: string[], column: Column) => found[column] === undefined ? '' : row[found[column]!] ?? '' }
}
export function importDate(value: string, sheet?: Sheet): string {
  const trimmed = value.trim()
  const match = /^(\d{2})\/(\d{2})\/(20\d{2})$/.exec(trimmed)
  if (match) return `${match[3]}-${match[2]}-${match[1]}`
  return sheet?.source === 'xlsx' ? excelDate(trimmed, sheet.date1904) ?? trimmed : trimmed
}
export function importPesos(value: string): number {
  const clean = value.replace(/CLP|\$|\s/gi, '').replace(/,00$/, '')
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)$/.test(clean)) return Number.NaN
  return Number(clean.replace(/\./g, ''))
}
function mark(value: string): boolean | undefined {
  const text = fold(value)
  if (['si', 'true', '1', 'presente', 'tarde', 'atrasado'].includes(text)) return true
  if (['no', 'false', '0', 'ausente'].includes(text)) return false
  return undefined
}
export function parseHistoricalSheet(sheet: Sheet, kind: 'ATTENDANCE' | 'PAYMENT'): HistoricalRow[] {
  const { found, body, cell } = columns(sheet)
  if (found.date === undefined || (found.rut === undefined && found.email === undefined && found.studentId === undefined))
    throw new Error('Incluye Fecha y al menos una identificación: RUT, Correo o ID alumno.')
  if (kind === 'ATTENDANCE' && found.present === undefined) throw new Error('Incluye la columna Presente (Sí/No).')
  if (kind === 'PAYMENT' && (found.amount === undefined || found.reference === undefined || found.title === undefined))
    throw new Error('Incluye Monto, Referencia y Concepto para importar pagos.')
  return body.map(({ cells, line }) => {
    const row: HistoricalRow = {
      line, date: importDate(cell(cells, 'date'), sheet),
      ...(cell(cells, 'rut') ? { rut: cell(cells, 'rut') } : {}),
      ...(cell(cells, 'email') ? { email: cell(cells, 'email') } : {}),
      ...(cell(cells, 'studentId') ? { studentId: cell(cells, 'studentId') } : {}),
    }
    if (kind === 'ATTENDANCE') {
      const present = mark(cell(cells, 'present'))
      if (present === undefined) throw new Error(`Fila ${line}: indica Sí/No, Presente/Ausente o Tarde.`)
      const lateText = cell(cells, 'late')
      const late = lateText ? mark(lateText) : ['tarde', 'atrasado'].includes(fold(cell(cells, 'present')))
      if (late === undefined) throw new Error(`Fila ${line}: revisa la columna Tarde.`)
      return { ...row, slotId: cell(cells, 'slotId'), present, late }
    }
    const amountCents = importPesos(cell(cells, 'amount'))
    if (!Number.isSafeInteger(amountCents) || amountCents < 1 || amountCents > 1000000000) throw new Error(`Fila ${line}: el monto debe ser positivo, entero y expresado en pesos chilenos.`)
    const category = fold(cell(cells, 'category')) || 'otro_ingreso'
    if (!['mensualidad', 'inscripcion', 'examen', 'tienda', 'otro_ingreso'].includes(category)) throw new Error(`Fila ${line}: categoría no reconocida.`)
    return { ...row, amountCents, reference: cell(cells, 'reference'), title: cell(cells, 'title'), category: category as HistoricalRow['category'], ...(cell(cells, 'period') ? { period: cell(cells, 'period') } : {}) }
  })
}
export function parseBankSheet(sheet: Sheet): { rows: BankRow[]; omitted: number } {
  const { found, body, header, cell } = columns(sheet)
  const abonoIndex = header.findIndex(value => fold(value) === 'abono')
  if (abonoIndex >= 0) found.amount = abonoIndex
  if (found.date === undefined || found.reference === undefined || found.amount === undefined)
    throw new Error('Incluye Fecha, Referencia y Abono o Monto. Usa la plantilla si necesitas adaptar la cartola.')
  if (found.type === undefined && found.debit === undefined && abonoIndex < 0)
    throw new Error('La cartola debe distinguir abonos de cargos con una columna Abono, Cargo o Tipo.')
  let omitted = 0
  const rows: BankRow[] = []
  for (const { cells, line } of body) {
    const type = fold(cell(cells, 'type'))
    const rawAmount = cell(cells, 'amount')
    const amount = rawAmount ? importPesos(rawAmount) : 0
    const rawDebit = cell(cells, 'debit')
    const debit = rawDebit ? importPesos(rawDebit) : 0
    if (['cargo', 'debito', 'egreso'].includes(type) || (Number.isFinite(debit) && debit > 0 && amount === 0) || (!type && amount === 0)) { omitted++; continue }
    if ((type && !['abono', 'credito', 'ingreso'].includes(type)) || !Number.isSafeInteger(amount) || amount < 1 || amount > 1000000000 || !Number.isFinite(debit) || debit > 0)
      throw new Error(`Fila ${line}: no se puede identificar un abono positivo sin cargos. Revisa el formato.`)
    rows.push({ line, date: importDate(cell(cells, 'date'), sheet), reference: cell(cells, 'reference'), amountCents: amount, description: cell(cells, 'title') })
  }
  if (!rows.length) throw new Error('El archivo no contiene abonos positivos para revisar.')
  return { rows, omitted }
}
export function historicalTemplate(kind: 'ATTENDANCE' | 'PAYMENT') {
  return kind === 'ATTENDANCE'
    ? '\uFEFFFecha;RUT;Correo;ID clase;Presente;Tarde\r\n2026-01-05;12.345.678-5;;;Sí;No\r\n'
    : '\uFEFFFecha;RUT;Correo;Monto;Referencia;Concepto;Categoría;Período\r\n2026-01-05;12.345.678-5;;30000;LEGADO-2026-001;Mensualidad enero;mensualidad;2026-01\r\n'
}
export const bankTemplate = () => '\uFEFFFecha;Referencia;Abono;Cargo;Descripción\r\n2026-01-05;BANCO-2026-001;30000;0;Transferencia recibida\r\n'
export function downloadImportTemplate(content: string, name: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url; link.download = name; link.click(); URL.revokeObjectURL(url)
}

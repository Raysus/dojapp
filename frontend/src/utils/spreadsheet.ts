import { unzipSync } from 'fflate'

export type Sheet = string[][] & { readonly source?: 'xlsx' | 'csv'; readonly date1904?: boolean }

export const SPREADSHEET_MAX_BYTES = 5 * 1024 * 1024
const UNZIPPED_MAX_BYTES = 40 * 1024 * 1024

/** UTF-8 when valid; otherwise Windows-1252, which is what Excel on Windows saves as "CSV". */
export function decodeText(bytes: Uint8Array): string {
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    text = new TextDecoder('windows-1252').decode(bytes)
  }
  return text.replace(/^\uFEFF/, '')
}

function detectDelimiter(text: string): string {
  const firstLine = text.slice(0, text.search(/\r?\n|$/))
  const counts = [';', ',', '\t'].map(d => ({ d, n: firstLine.split(d).length - 1 }))
  counts.sort((a, b) => b.n - a.n)
  return counts[0].n > 0 ? counts[0].d : ';'
}

export function parseCsv(text: string): Sheet {
  const delimiter = detectDelimiter(text)
  const rows: Sheet = []
  let row: string[] = []
  let cell = ''
  let quoted = false

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') {
        quoted = false
      } else {
        cell += ch
      }
    } else if (ch === '"' && cell === '') {
      quoted = true
    } else if (ch === delimiter) {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else {
      cell += ch
    }
  }
  if (cell !== '' || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows
}

function xml(bytes: Uint8Array | undefined): Document | null {
  if (!bytes) return null
  return new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'application/xml')
}

function byName(node: Document | Element, name: string): Element[] {
  return Array.from(node.getElementsByTagNameNS('*', name))
}

function textOf(node: Element): string {
  return byName(node, 't')
    .filter(t => t.parentElement?.localName !== 'rPh')
    .map(t => t.textContent ?? '')
    .join('')
}

function columnIndex(ref: string | null, fallback: number): number {
  const letters = /^[A-Z]+/.exec(ref ?? '')?.[0]
  if (!letters) return fallback
  return [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1
}

export function excelDate(value: string, date1904 = false): string | null {
  if (!/^\d+(?:\.\d+)?$/.test(value)) return null
  const serial = Math.floor(Number(value))
  if (!Number.isSafeInteger(serial) || serial < 0 || serial > 100000 || (!date1904 && serial === 60)) return null
  const origin = date1904 ? Date.UTC(1904, 0, 1) : serial < 60 ? Date.UTC(1899, 11, 31) : Date.UTC(1899, 11, 30)
  return new Date(origin + serial * 86400000).toISOString().slice(0, 10)
}
export function sheetMetadata(rows: string[][], source: 'xlsx' | 'csv', date1904 = false): Sheet {
  Object.defineProperties(rows, { source: { value: source }, date1904: { value: date1904 } })
  return rows as Sheet
}

/** First worksheet of an .xlsx file, as plain text cells. */
export function parseXlsx(bytes: Uint8Array): Sheet {
  let unzipped = 0
  const files = unzipSync(bytes, {
    filter: file => {
      const wanted = (file.name.startsWith('xl/') && file.name.endsWith('.xml')) || file.name.endsWith('.rels')
      if (!wanted) return false
      unzipped += file.originalSize
      if (unzipped > UNZIPPED_MAX_BYTES) throw new Error('El archivo es demasiado grande.')
      return true
    },
  })

  const shared = xml(files['xl/sharedStrings.xml'])
  const strings = shared ? byName(shared, 'si').map(textOf) : []

  let sheetPath = 'xl/worksheets/sheet1.xml'
  const workbook = xml(files['xl/workbook.xml'])
  const rels = xml(files['xl/_rels/workbook.xml.rels'])
  const firstSheet = workbook ? byName(workbook, 'sheet')[0] : undefined
  const relId = firstSheet?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')
  const target = rels && relId ? byName(rels, 'Relationship').find(r => r.getAttribute('Id') === relId)?.getAttribute('Target') : null
  if (target) sheetPath = target.startsWith('/') ? target.slice(1) : `xl/${target}`

  const date1904 = workbook ? ['1', 'true'].includes(byName(workbook, 'workbookPr')[0]?.getAttribute('date1904') ?? '') : false
  const styles = xml(files['xl/styles.xml'])
  const custom = new Map(styles ? byName(styles, 'numFmt').map(row => [Number(row.getAttribute('numFmtId')), row.getAttribute('formatCode') ?? '']) : [])
  const styleRows = styles ? byName(styles, 'cellXfs')[0] : undefined
  const dateStyles = styleRows ? byName(styleRows, 'xf').map(row => {
    const id = Number(row.getAttribute('numFmtId'))
    const format = (custom.get(id) ?? '').replace(/"[^"]*"|\\.|\[[^\]]*\]/g, '')
    return [14,15,16,17,22].includes(id) || /[dy]/i.test(format)
  }) : []
  const sheet = xml(files[sheetPath])
  if (!sheet) throw new Error('No encontramos ninguna hoja en el archivo.')

  const sheetRows = byName(sheet, 'row')
  if (sheetRows.length > 10001) throw new Error('El archivo supera las 10.000 filas de lectura. Divide la planilla.')
  return sheetMetadata(sheetRows.map(rowEl => {
    const row: string[] = []
    byName(rowEl, 'c').forEach((c, i) => {
      const type = c.getAttribute('t')
      const value = byName(c, 'v')[0]?.textContent ?? ''
      let text: string
      if (type === 's') text = strings[Number(value)] ?? ''
      else if (type === 'inlineStr') text = byName(c, 'is')[0] ? textOf(byName(c, 'is')[0]) : ''
      else text = (!type || type === 'n') && dateStyles[Number(c.getAttribute('s') ?? 0)] ? excelDate(value, date1904) ?? value : value
      const col = columnIndex(c.getAttribute('r'), i)
      if (col > 255) throw new Error('La planilla supera las 256 columnas de lectura. Elimina las columnas vacías o innecesarias.')
      while (row.length < col) row.push('')
      row[col] = text
    })
    return row
  }), 'xlsx', date1904)
}

export async function readSpreadsheet(file: File): Promise<Sheet> {
  if (file.size > SPREADSHEET_MAX_BYTES) throw new Error('El archivo pesa más de 5 MB.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b
  if (isZip) return parseXlsx(bytes)
  if (/\.xls$/i.test(file.name)) {
    throw new Error('Ese formato de Excel es antiguo. Guárdalo como .xlsx o .csv e inténtalo de nuevo.')
  }
  return sheetMetadata(parseCsv(decodeText(bytes)), 'csv')
}

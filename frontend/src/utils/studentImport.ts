import { normalizeRut } from './rut'
import type { Sheet } from './spreadsheet'

export const IMPORT_MAX_ROWS = 1000
export const IMPORT_CHUNK = 50

type Column = 'name' | 'lastName' | 'email' | 'rut' | 'grade'

const ALIASES: Record<Column, string[]> = {
  name: ['nombre', 'nombres', 'nombre completo', 'alumno', 'alumna', 'estudiante', 'deportista', 'name'],
  lastName: ['apellido', 'apellidos', 'apellido paterno'],
  email: ['correo', 'email', 'e-mail', 'mail', 'correo electronico', 'correo alumno'],
  rut: ['rut', 'run', 'rut alumno', 'cedula'],
  grade: ['grado', 'cinturon', 'cinta', 'faja', 'kyu', 'nivel', 'grado actual'],
}

const fold = (value: string) =>
  value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

const compact = (value: string) => fold(value).replace(/[^a-z0-9]/g, '')

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export type ImportGrade = { id: string; name: string }

export type PreviewRow = {
  line: number
  name: string
  email: string
  rut: string | null
  rawRut: string
  gradeId: string | null
  gradeName: string
  problems: string[]
}

export type ParsedImport = { rows: PreviewRow[]; missing: string[]; truncated: boolean }

function findColumns(header: string[]): Partial<Record<Column, number>> {
  const found: Partial<Record<Column, number>> = {}
  header.forEach((cell, index) => {
    const key = fold(cell)
    for (const column of Object.keys(ALIASES) as Column[]) {
      if (found[column] === undefined && ALIASES[column].includes(key)) found[column] = index
    }
  })
  return found
}

export function buildPreview(sheet: Sheet, grades: ImportGrade[], defaultGradeId: string | null): ParsedImport {
  const nonEmpty = sheet
    .map((cells, i) => ({ cells: cells.map(c => c.trim()), line: i + 1 }))
    .filter(r => r.cells.some(Boolean))
  if (!nonEmpty.length) return { rows: [], missing: ['Nombre', 'Correo', 'RUT'], truncated: false }

  const [header, ...body] = nonEmpty
  const cols = findColumns(header.cells)
  const missing = [
    cols.name === undefined ? 'Nombre' : null,
    cols.email === undefined ? 'Correo' : null,
    cols.rut === undefined ? 'RUT' : null,
  ].filter((m): m is string => !!m)
  if (missing.length) return { rows: [], missing, truncated: false }

  const gradeByKey = new Map(grades.map(g => [compact(g.name), g]))
  const defaultGrade = grades.find(g => g.id === defaultGradeId) ?? null
  const firstLine = new Map<string, number>()
  const cell = (cells: string[], col?: number) => (col === undefined ? '' : cells[col] ?? '')

  const rows = body.slice(0, IMPORT_MAX_ROWS).map(({ cells, line }) => {
    const name = [cell(cells, cols.name), cell(cells, cols.lastName)].filter(Boolean).join(' ').replace(/\s+/g, ' ')
    const email = cell(cells, cols.email).toLowerCase()
    const rawRut = cell(cells, cols.rut)
    const rut = normalizeRut(rawRut)
    const gradeText = cell(cells, cols.grade)
    const grade = gradeText ? gradeByKey.get(compact(gradeText)) ?? null : defaultGrade

    const problems: string[] = []
    if (name.length < 2) problems.push('Falta el nombre')
    if (!EMAIL.test(email)) problems.push(email ? 'Correo no válido' : 'Falta el correo')
    if (!rut) problems.push(rawRut ? 'RUT no válido' : 'Falta el RUT')
    if (!grade) problems.push(gradeText ? `El grado «${gradeText}» no existe en la escuela` : 'Elige un grado')

    for (const key of [email && `e:${email}`, rut && `r:${rut}`]) {
      if (!key) continue
      const seen = firstLine.get(key)
      if (seen !== undefined) {
        problems.push(`Repetido con la fila ${seen}`)
        break
      }
      firstLine.set(key, line)
    }

    return {
      line,
      name,
      email,
      rut,
      rawRut,
      gradeId: grade?.id ?? null,
      gradeName: grade?.name ?? gradeText,
      problems,
    }
  })

  return { rows, missing: [], truncated: body.length > IMPORT_MAX_ROWS }
}

export function templateCsv(grades: ImportGrade[]): string {
  const example = grades[0]?.name ?? ''
  return `\uFEFFNombre;Correo;RUT;Grado\r\nAna Pérez Soto;ana@ejemplo.cl;12.345.678-5;${example}\r\n`
}

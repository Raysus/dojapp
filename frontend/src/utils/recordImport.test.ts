import { describe, expect, it } from 'vitest'
import { importDate, importPesos, parseBankSheet, parseHistoricalSheet } from './recordImport'

describe('historical import reader', () => {
  it('reads student references and explicit attendance marks without inventing presence', () => {
    expect(parseHistoricalSheet([
      ['Fecha', 'Correo', 'ID clase', 'Presente', 'Tarde'],
      ['05/01/2026', 'alumno@example.test', '', 'Tarde', 'Sí'],
      ['2026-01-06', 'alumno@example.test', '', 'Ausente', 'No'],
    ], 'ATTENDANCE')).toEqual([
      { line: 2, date: '2026-01-05', email: 'alumno@example.test', slotId: '', present: true, late: true },
      { line: 3, date: '2026-01-06', email: 'alumno@example.test', slotId: '', present: false, late: false },
    ])
  })
  it('requires recognizable attendance and financial columns and refuses truncated files', () => {
    expect(() => parseHistoricalSheet([['Fecha', 'Correo'], ['2026-01-05', 'a@b.cl']], 'ATTENDANCE')).toThrow('Presente')
    expect(() => parseHistoricalSheet([['Fecha', 'Correo', 'Monto'], ['2026-01-05', 'a@b.cl', '10']], 'PAYMENT')).toThrow('Referencia')
    expect(() => parseHistoricalSheet([['Fecha', 'Correo', 'Presente'], ...Array.from({ length: 501 }, () => ['2026-01-05', 'a@b.cl', 'Sí'])], 'ATTENDANCE')).toThrow('500')
    expect(() => parseHistoricalSheet([['Fecha', 'Correo', 'Presente'], ['2026-01-05', 'a@b.cl', 'quizás']], 'ATTENDANCE')).toThrow('Fila 2')
  })
  it('accepts integer CLP values and rejects decimal, negative or ambiguous amounts', () => {
    expect(importPesos('$30.000')).toBe(30000)
    expect(importPesos('30.000,00')).toBe(30000)
    expect(importPesos('30000')).toBe(30000)
    for (const value of ['30,50', '-1000', '1.50', 'USD 30', '']) expect(Number.isNaN(importPesos(value))).toBe(true)
    const rows = parseHistoricalSheet([['Fecha', 'RUT', 'Monto', 'Referencia', 'Concepto', 'Categoría', 'Período'], ['2026-01-05', '12.345.678-5', '30.000', 'REC-001', 'Enero', 'mensualidad', '2026-01']], 'PAYMENT')
    expect(rows[0]).toMatchObject({ amountCents: 30000, reference: 'REC-001', period: '2026-01' })
  })
  it('normalizes slash dates and leaves numeric Excel dates for server rejection', () => {
    expect(importDate('05/01/2026')).toBe('2026-01-05')
    expect(importDate('46027')).toBe('46027')
  })
})

describe('bank statement reader', () => {
  it('uses Abono rather than a generic Monto and omits debit-only rows', () => {
    const result = parseBankSheet([
      [], ['Fecha', 'Referencia', 'Monto', 'Abono', 'Cargo', 'Descripción'],
      ['2026-01-05', 'REF-001', '999', '30.000', '0', 'Transferencia'],
      ['2026-01-06', 'REF-002', '5000', '', '5000', 'Cargo'],
    ])
    expect(result.rows).toEqual([{ line: 3, date: '2026-01-05', reference: 'REF-001', amountCents: 30000, description: 'Transferencia' }])
    expect(result.omitted).toBe(1)
  })
  it('requires a debit-credit distinction and refuses mixed or unrecognized movements', () => {
    expect(() => parseBankSheet([['Fecha', 'Referencia', 'Monto'], ['2026-01-05', 'REF-001', '30000']])).toThrow('distinguir')
    expect(() => parseBankSheet([['Fecha', 'Referencia', 'Abono', 'Cargo'], ['2026-01-05', 'REF-001', '30000', '50']])).toThrow('Fila 2')
    expect(() => parseBankSheet([['Fecha', 'Referencia', 'Monto', 'Tipo'], ['2026-01-05', 'REF-001', '30000', 'otro']])).toThrow('Fila 2')
  })
  it('handles explicit credit/debit types and never turns a negative debit into income', () => {
    const result = parseBankSheet([['Fecha', 'Referencia', 'Monto', 'Tipo'], ['2026-01-05', 'REF-001', '30000', 'Crédito'], ['2026-01-05', 'REF-002', '-5000', 'Débito']])
    expect(result.rows).toHaveLength(1)
    expect(result.omitted).toBe(1)
  })
})

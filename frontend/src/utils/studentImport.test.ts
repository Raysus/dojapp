import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { decodeText, parseCsv, parseXlsx } from './spreadsheet'
import { buildPreview, templateCsv } from './studentImport'

const grades = [
  { id: 'g1', name: 'Blanco' },
  { id: 'g2', name: '5º Kyu' },
]

describe('parseCsv', () => {
  it('detects the delimiter and handles quotes', () => {
    expect(parseCsv('Nombre;Correo\r\n"Pérez; Ana";a@b.cl\r\n')).toEqual([
      ['Nombre', 'Correo'],
      ['Pérez; Ana', 'a@b.cl'],
    ])
    expect(parseCsv('a,b\n"di ""x""",2')).toEqual([
      ['a', 'b'],
      ['di "x"', '2'],
    ])
  })

  it('falls back to Windows-1252 and drops the BOM', () => {
    expect(decodeText(new Uint8Array([0x50, 0xe9, 0x72, 0x65, 0x7a]))).toBe('Pérez')
    expect(decodeText(new Uint8Array([0xef, 0xbb, 0xbf, 0x41]))).toBe('A')
  })
})

describe('parseXlsx', () => {
  it('reads shared, inline and numeric cells from the first sheet', () => {
    const ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
    const rel = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
    const zip = zipSync({
      'xl/workbook.xml': strToU8(`<workbook ${ns} ${rel}><sheets><sheet name="A" sheetId="1" r:id="rId1"/></sheets></workbook>`),
      'xl/_rels/workbook.xml.rels': strToU8(
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/hoja.xml"/></Relationships>',
      ),
      'xl/sharedStrings.xml': strToU8(`<sst ${ns}><si><t>Nombre</t></si><si><r><t>Ana </t></r><r><t>Pérez</t></r></si></sst>`),
      'xl/worksheets/hoja.xml': strToU8(
        `<worksheet ${ns}><sheetData>` +
          '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="inlineStr"><is><t>RUT</t></is></c></row>' +
          '<row r="2"><c r="A2" t="s"><v>1</v></c><c r="C2"><v>12345678</v></c></row>' +
          '</sheetData></worksheet>',
      ),
    })
    expect(parseXlsx(zip)).toEqual([
      ['Nombre', '', 'RUT'],
      ['Ana Pérez', '', '12345678'],
    ])
  })
})

describe('buildPreview', () => {
  it('maps header aliases, grades and flags bad rows', () => {
    const { rows, missing } = buildPreview(
      [
        ['', ''],
        ['Alumno', 'Apellidos', 'E-mail', 'RUN', 'Cinturón'],
        ['Ana', 'Pérez', 'ANA@b.cl', '12.345.678-5', '5 kyu'],
        ['Luis', '', 'luis@b', '11.111.111-2', 'Negro'],
        ['Eva', '', 'ana@b.cl', '', ''],
      ],
      grades,
      'g1',
    )
    expect(missing).toEqual([])
    expect(rows[0]).toMatchObject({
      line: 3,
      name: 'Ana Pérez',
      email: 'ana@b.cl',
      rut: '12345678-5',
      gradeId: 'g2',
      problems: [],
    })
    expect(rows[1].problems).toEqual([
      'Correo no válido',
      'RUT no válido',
      'El grado «Negro» no existe en la escuela',
    ])
    expect(rows[2].gradeId).toBe('g1')
    expect(rows[2].problems).toEqual(['Falta el RUT', 'Repetido con la fila 3'])
  })

  it('reports missing required columns', () => {
    expect(buildPreview([['Nombre', 'Teléfono']], grades, 'g1').missing).toEqual(['Correo', 'RUT'])
  })

  it('round-trips the template', () => {
    const { rows } = buildPreview(parseCsv(decodeText(strToU8(templateCsv(grades)))), grades, null)
    expect(rows).toHaveLength(1)
    expect(rows[0].problems).toEqual([])
  })
})

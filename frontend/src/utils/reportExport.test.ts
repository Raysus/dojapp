import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { reportCsv, reportXlsx, safeCsvCell } from './reportExport';
import { parseCsv } from './spreadsheet';
describe('report export', () => {
  it.each([
    '=HYPERLINK("https://example.invalid")',
    '  +SUM(1,2)',
    '@SUM(1)',
    '-2+4',
    '\tformula',
  ])('neutralizes spreadsheet formulas in CSV strings: %s', (value) => {
    expect(safeCsvCell(value)).toMatch(/^"'/);
  });
  it('preserves numeric values and quotes data without losing accents or newlines', () => {
    const csv = reportCsv([
      ['Alumno', 'Pago'],
      ['María; "Prueba"', 15000],
      ['Dos\nlíneas', 0],
    ]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(parseCsv(csv.slice(1))).toEqual([
      ['Alumno', 'Pago'],
      ['María; "Prueba"', '15000'],
      ['Dos\nlíneas', '0'],
    ]);
    expect(safeCsvCell(-20)).toBe('"-20"');
  });
  it('writes separate worksheets with literal text and numeric cells, never formulas', () => {
    const zip = unzipSync(
      reportXlsx([
        {
          name: 'Asistencia',
          rows: [
            ['Nombre', 'Porcentaje'],
            ['=1+1', 90],
            ['Ángel & <Dojo>', null],
          ],
        },
        { name: 'Continuidad', rows: [['Pausa', '2026-10-27']] },
      ]),
    );
    const workbook = strFromU8(zip['xl/workbook.xml']);
    expect(workbook).toContain('Asistencia');
    expect(workbook).toContain('Continuidad');
    const sheet = strFromU8(zip['xl/worksheets/sheet1.xml']);
    expect(sheet).toContain('<c r="B2"><v>90</v></c>');
    expect(sheet).toContain('t="inlineStr"');
    expect(sheet).toContain('=1+1');
    expect(sheet).not.toContain('<f>');
    expect(sheet).toContain('Ángel &amp; &lt;Dojo&gt;');
    expect(zip['[Content_Types].xml']).toBeDefined();
    expect(zip['xl/worksheets/sheet2.xml']).toBeDefined();
  });
});

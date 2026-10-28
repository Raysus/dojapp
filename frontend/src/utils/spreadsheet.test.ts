import { describe,it,expect } from 'vitest'
import { zipSync,strToU8 } from 'fflate'
import { excelDate,parseXlsx,sheetMetadata } from './spreadsheet'
import { importDate,mapImportSheet,parseHistoricalSheet } from './recordImport'
const workbook=(serial:string,epoch=false,style=true,ref='A2')=>zipSync({
 'xl/workbook.xml':strToU8(`<workbook><workbookPr date1904="${epoch?'1':'0'}"/></workbook>`),
 'xl/styles.xml':strToU8('<styleSheet><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>'),
 'xl/worksheets/sheet1.xml':strToU8(`<worksheet><sheetData><row><c r="A1" t="inlineStr"><is><t>Fecha</t></is></c></row><row><c r="${ref}" s="${style?'1':'0'}"><v>${serial}</v></c><c r="B2"><v>12345678</v></c></row></sheetData></worksheet>`),
})
describe('Excel dates and import mapping',()=>{
 it('handles both epochs and refuses the nonexistent 1900 leap day',()=>{
  expect(excelDate('1')).toBe('1900-01-01');expect(excelDate('59')).toBe('1900-02-28');expect(excelDate('60')).toBeNull();expect(excelDate('61')).toBe('1900-03-01');expect(excelDate('0',true)).toBe('1904-01-01');expect(excelDate('-1')).toBeNull();expect(excelDate('100001')).toBeNull();
 });
 it('converts date styles without converting numeric identifiers',()=>{
  const sheet=parseXlsx(workbook('61'));expect(sheet[1]).toEqual(['1900-03-01','12345678']);expect(sheet.source).toBe('xlsx');
  expect(parseXlsx(workbook('0',true))[1][0]).toBe('1904-01-01');
  expect(parseXlsx(workbook('46027',false,false))[1][0]).toBe('46027');
  expect(()=>parseXlsx(workbook('1',false,true,'ZZZ2'))).toThrow('256');
 });
 it('maps arbitrary headers, preserves the Excel epoch and leaves CSV numbers unchanged',()=>{
  const sheet=sheetMetadata([['Identificador','Registro','Día'],['child@example.invalid','Sí','1']],'xlsx',true);
  const mapped=mapImportSheet(sheet,{email:0,present:1,date:2},'ATTENDANCE');
  expect(parseHistoricalSheet(mapped,'ATTENDANCE')[0]).toMatchObject({date:'1904-01-02',email:'child@example.invalid',present:true});
  expect(importDate('46027')).toBe('46027');expect(importDate('46027',sheetMetadata([],'csv'))).toBe('46027');
 });
})

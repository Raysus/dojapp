import { describe, expect, it } from 'vitest'
import { diplomaUrl, formatCertificateCode, formatFolio } from './diploma'

describe('diploma', () => {
  it('groups the verification code', () => {
    expect(formatCertificateCode('abcdefgh23')).toBe('ABCDE-FGH23')
    expect(formatCertificateCode('ABCDE-FGH23')).toBe('ABCDE-FGH23')
  })

  it('pads the folio', () => {
    expect(formatFolio(42)).toBe('N° 0042')
    expect(formatFolio(null)).toBeNull()
  })

  it('builds the public link', () => {
    expect(diplomaUrl('ABCDEFGH23', 'https://dojirapp.cl')).toBe('https://dojirapp.cl/diploma/ABCDEFGH23')
  })
})

import { describe, expect, it } from 'vitest'
import { detectPhonePlatform, stepsFor } from './installGuide'

describe('install guide', () => {
  it('recognizes an iPhone, including iPad desktop mode', () => {
    expect(detectPhonePlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)')).toBe(
      'ios',
    )
    expect(detectPhonePlatform('Mozilla/5.0 (Macintosh)', 5, 'MacIntel')).toBe('ios')
  })

  it('recognizes Android and leaves a computer as desktop', () => {
    expect(detectPhonePlatform('Mozilla/5.0 (Linux; Android 14)')).toBe('android')
    expect(detectPhonePlatform('Mozilla/5.0 (X11; Linux x86_64)')).toBe('desktop')
  })

  it('tells iPhone to use Safari', () => {
    expect(stepsFor('ios', true)[0]?.title).toBe('Abre Safari')
  })

  it('switches Android steps when the apk is published', () => {
    expect(stepsFor('android', false).map(step => step.title)).toContain('Instalar aplicación')
    expect(stepsFor('android', true).map(step => step.title)).toContain('Descarga el archivo')
  })
})

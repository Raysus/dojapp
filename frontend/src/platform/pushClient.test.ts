import { describe, expect, it } from 'vitest'
import { pushAvailability, urlBase64ToBytes } from './pushClient'

describe('push availability', () => {
  it('asks for the home-screen icon on iPhone Safari', () => {
    expect(pushAvailability({ hasPush: false, ios: true, standalone: false })).toBe('ios-browser')
  })

  it('allows an installed iPhone app that exposes push', () => {
    expect(pushAvailability({ hasPush: true, ios: true, standalone: true })).toBe('ready')
  })

  it('rejects a browser without push', () => {
    expect(pushAvailability({ hasPush: false, ios: false, standalone: false })).toBe('missing')
  })

  it('decodes a public key', () => {
    const bytes = urlBase64ToBytes('AQ')
    expect(bytes[0]).toBe(1)
  })
})

import { describe, expect, it } from 'vitest'
import {
  isNewerShell,
  parseMobileRelease,
  releaseManifestUrl,
  resolveApkUrl,
} from './mobileRelease'

const release = {
  version: '1.0.2',
  versionCode: 2,
  notes: 'Asistencia más clara.',
  apkPath: '/descargas/dojirapp.apk',
  webBuild: '1.0.2',
}

describe('mobile release', () => {
  it('accepts a complete manifest', () => {
    expect(parseMobileRelease(release)).toEqual(release)
  })

  it('rejects a manifest without an apk path', () => {
    expect(parseMobileRelease({ ...release, apkPath: 'dojirapp.apk' })).toBeNull()
  })

  it('treats a higher version code as an update', () => {
    expect(isNewerShell('1', 2)).toBe(true)
    expect(isNewerShell('2', 2)).toBe(false)
    expect(isNewerShell(undefined, 2)).toBe(false)
  })

  it('reads the manifest from the live site inside the native shell', () => {
    expect(releaseManifestUrl(true, 'https://localhost/student')).toBe(
      'https://dojirapp.cl/mobile-release.json',
    )
  })

  it('keeps the manifest on the same origin when the page is already Dojirapp', () => {
    expect(releaseManifestUrl(true, 'https://dojirapp.cl/professor')).toBe(
      'https://dojirapp.cl/mobile-release.json',
    )
  })

  it('builds the apk url from the manifest origin', () => {
    expect(resolveApkUrl(release, 'https://dojirapp.cl/mobile-release.json')).toBe(
      'https://dojirapp.cl/descargas/dojirapp.apk',
    )
  })
})

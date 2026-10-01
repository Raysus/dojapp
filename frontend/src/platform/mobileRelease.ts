export type MobileRelease = {
  version: string
  versionCode: number
  notes: string
  apkPath: string
  webBuild: string
}

const PRODUCTION_ORIGIN = 'https://dojirapp.cl'

export function parseMobileRelease(data: unknown): MobileRelease | null {
  if (!data || typeof data !== 'object') return null
  const row = data as Record<string, unknown>
  const version = typeof row.version === 'string' ? row.version.trim() : ''
  const versionCode = typeof row.versionCode === 'number' ? row.versionCode : Number.NaN
  const apkPath = typeof row.apkPath === 'string' ? row.apkPath : ''
  const notes = typeof row.notes === 'string' ? row.notes : ''
  const webBuild = typeof row.webBuild === 'string' ? row.webBuild : version
  if (!version || !Number.isInteger(versionCode) || versionCode < 1) return null
  if (!apkPath.startsWith('/')) return null
  return { version, versionCode, notes, apkPath, webBuild }
}

export function isNewerShell(localBuild: string | undefined, remoteCode: number): boolean {
  const local = Number(localBuild)
  if (!Number.isInteger(local) || local < 1) return false
  return remoteCode > local
}

export function releaseManifestUrl(native: boolean, pageHref: string): string {
  try {
    const page = new URL(pageHref)
    if (page.hostname === 'dojirapp.cl' || page.hostname.endsWith('.dojirapp.cl')) {
      return new URL('/mobile-release.json', page.origin).href
    }
  } catch {
    // A relative or empty href falls through to the hosted or local file.
  }
  if (native) return `${PRODUCTION_ORIGIN}/mobile-release.json`
  return '/mobile-release.json'
}

const ENTRY_BUNDLE = /\/assets\/index-[\w-]+\.js/

export function entryBundleFrom(source: string): string | null {
  return source.match(ENTRY_BUNDLE)?.[0] ?? null
}

export function runningEntryBundle(doc: Document): string | null {
  const script = doc.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/index-"]')
  return script ? entryBundleFrom(script.src) : null
}

export function resolveApkUrl(release: MobileRelease, manifestUrl: string): string {
  return new URL(release.apkPath, manifestUrl).href
}

export async function apkIsDownloadable(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, { method: 'HEAD', cache: 'no-store' })
    if (!response.ok) return false
    const type = response.headers.get('content-type') ?? ''
    if (type.includes('text/html')) return false
    return (
      type.includes('android.package-archive') ||
      type.includes('octet-stream') ||
      Number(response.headers.get('content-length') ?? 0) > 500_000
    )
  } catch {
    return false
  }
}

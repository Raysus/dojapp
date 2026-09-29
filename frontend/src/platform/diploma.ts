/** "ABCDEFGH23" → "ABCDE-FGH23", easier to read aloud or type. */
export function formatCertificateCode(code: string) {
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, '')
  return clean.length > 5 ? `${clean.slice(0, 5)}-${clean.slice(5)}` : clean
}

export function formatFolio(number: number | null) {
  return number == null ? null : `N° ${String(number).padStart(4, '0')}`
}

export function diplomaUrl(code: string, origin = window.location.origin) {
  return `${origin}/diploma/${code}`
}

export function formatDiplomaDate(iso: string | null) {
  if (!iso) return null
  return new Date(iso).toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' })
}

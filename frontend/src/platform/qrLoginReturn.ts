/** Preserve only our arrival QR across login; never accept an arbitrary redirect. */
export function qrLoginReturn(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 256 || !value.startsWith('/avisos#')) return undefined;
  const params = new URLSearchParams(value.slice('/avisos#'.length));
  if (
    Array.from(params.keys()).length !== 2 ||
    params.getAll('checkin').length !== 1 ||
    params.getAll('dojo').length !== 1
  )
    return undefined;
  const token = params.get('checkin')!;
  const dojo = params.get('dojo')!;
  if (
    !/^[A-Za-z0-9_-]{43}$/.test(token) ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(dojo)
  )
    return undefined;
  return `/avisos#${new URLSearchParams({ checkin: token, dojo: dojo.toLowerCase() })}`;
}

import { createHash } from 'crypto';

const UUID =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

/** Removes personal data and secrets before an error is stored or emailed. */
export function scrub(text: string, max: number): string {
  return text
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[correo]')
    .replace(/\b\d{1,2}\.?\d{3}\.?\d{3}-?[\dkK]\b/g, '[rut]')
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[token]')
    .replace(/\b(Bearer|Basic)\s+[\w.~+/=-]+/gi, '$1 [oculto]')
    .replace(
      /([?&#](token|code|state|access_token|refresh_token|key|secret|password)=)[^&\s#]+/gi,
      '$1[oculto]',
    )
    .replace(/\b[a-f0-9]{32,}\b/gi, '[hex]')
    .slice(0, max);
}

/** Path without query string and with ids collapsed, so the same screen groups together. */
export function cleanPath(path: string | undefined | null): string | null {
  if (!path) return null;
  return scrub(
    path
      .split(/[?#]/)[0]
      .replace(UUID, ':id')
      .replace(/\/\d{2,}(?=\/|$)/g, '/:n'),
    300,
  );
}

function firstFrame(stack: string | null): string {
  const line =
    stack?.split('\n').find((l) => /\bat\b|@/.test(l) && /:\d+/.test(l)) ?? '';
  return line
    .replace(/:\d+(:\d+)?/g, '')
    .replace(/-[\w-]{8}\.js/g, '.js')
    .trim();
}

export function fingerprint(
  source: string,
  message: string,
  stack: string | null,
): string {
  const normalized = message.replace(UUID, ':id').replace(/\d+/g, '0');
  return createHash('sha256')
    .update(`${source}|${normalized}|${firstFrame(stack)}`)
    .digest('hex');
}

export const IGNORED_CLIENT =
  /ResizeObserver loop|^Script error\.?$|chrome-extension:|moz-extension:|safari(-web)?-extension:|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i;

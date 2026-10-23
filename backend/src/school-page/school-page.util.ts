import { WEEKDAY_LABELS } from '../schedule/schedule.util';

export const SITE_URL = 'https://dojirapp.cl';

export function slotLabel(slot: {
  weekday: number;
  startTime: string;
  endTime: string | null;
  name: string;
}) {
  const day = WEEKDAY_LABELS[slot.weekday] ?? '';
  const hours = slot.endTime
    ? `${slot.startTime}–${slot.endTime}`
    : slot.startTime;
  return `${day.charAt(0).toUpperCase()}${day.slice(1)} ${hours} · ${slot.name}`;
}

/** "@kaizen.dojo", "kaizen.dojo" or an instagram.com URL become "kaizen.dojo". */
export function instagramHandle(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const fromUrl = raw.match(/instagram\.com\/([A-Za-z0-9._]+)/i)?.[1];
  const handle = (fromUrl ?? raw).trim().replace(/^@/, '').replace(/\/+$/, '');
  return /^[A-Za-z0-9._]{1,30}$/.test(handle) ? handle : null;
}

/** Digits for wa.me, same rules as frontend/src/platform/whatsapp.ts. */
export function whatsappNumber(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 9 && digits.startsWith('9')) digits = `56${digits}`;
  if (digits.length === 8 && !raw.trim().startsWith('+'))
    digits = `569${digits}`;
  return digits.length >= 10 && digits.length <= 15 ? digits : null;
}

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

export function shareDescription(dojo: {
  name: string;
  pageAbout: string | null;
  pageCity: string | null;
  styleName: string;
}) {
  const about = dojo.pageAbout?.replace(/\s+/g, ' ').trim();
  if (about)
    return about.length > 180 ? `${about.slice(0, 177).trimEnd()}…` : about;
  const where = dojo.pageCity ? ` en ${dojo.pageCity}` : '';
  return `${dojo.styleName}${where}. Horario, contacto y clase de prueba de ${dojo.name}.`;
}

/** Head tags for /e/:slug; nginx drops them into the page through SSI. */
export function metaTags(page: {
  title: string;
  description: string;
  url: string;
  index: boolean;
}) {
  const t = escapeHtml(page.title);
  const d = escapeHtml(page.description);
  const u = escapeHtml(page.url);
  return [
    `<title>${t}</title>`,
    `<meta name="description" content="${d}" />`,
    `<link rel="canonical" href="${u}" />`,
    page.index ? null : '<meta name="robots" content="noindex" />',
    `<meta property="og:url" content="${u}" />`,
    `<meta property="og:title" content="${t}" />`,
    `<meta property="og:description" content="${d}" />`,
    `<meta name="twitter:title" content="${t}" />`,
    `<meta name="twitter:description" content="${d}" />`,
  ]
    .filter(Boolean)
    .join('\n    ');
}

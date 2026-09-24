import { Browser } from '@capacitor/browser';
import { isNativeApp } from './native';

export function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/** Rutas locales servidas por Vite (p. ej. /demo/*.pdf). */
export function isSafeLocalContentPath(url: string): boolean {
  return url.startsWith('/') && !url.startsWith('//') && !url.includes('..');
}

export function isSafeContentUrl(url: string): boolean {
  return isSafeHttpUrl(url) || isSafeLocalContentPath(url);
}

export function resolveContentUrl(url: string): string | null {
  if (!url) return null;
  if (isSafeLocalContentPath(url)) return url;
  if (isSafeHttpUrl(url)) return url;
  return null;
}

export function toAbsoluteContentUrl(url: string): string {
  if (isSafeLocalContentPath(url)) {
    return `${window.location.origin}${url}`;
  }
  return url;
}

/** Visor PDF.js para URLs externas con CORS (Chrome no incrusta bien PDFs remotos en iframe). */
export function toPdfViewerUrl(pdfUrl: string): string {
  const absolute = toAbsoluteContentUrl(pdfUrl);
  return `https://mozilla.github.io/pdf.js/web/viewer.html?file=${encodeURIComponent(absolute)}`;
}

export function shouldUsePdfJsViewer(pdfUrl: string): boolean {
  return isSafeHttpUrl(pdfUrl);
}

export async function openExternalUrl(url: string): Promise<void> {
  if (!isSafeHttpUrl(url)) {
    throw new Error('URL no permitida');
  }

  if (isNativeApp()) {
    await Browser.open({ url, presentationStyle: 'fullscreen' });
    return;
  }

  window.open(url, '_blank', 'noopener,noreferrer');
}

export function isYouTubeUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host.includes('youtube.com') || host.includes('youtu.be');
  } catch {
    return false;
  }
}

export function isDirectVideoUrl(url: string): boolean {
  return /\.(mp4|webm|ogg|mov)(\?|$)/i.test(url);
}

export function toYouTubeEmbed(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.hostname.includes('youtu.be')) {
      const id = u.pathname.replace('/', '');
      return id ? `https://www.youtube.com/embed/${id}` : null;
    }
    if (u.hostname.includes('youtube.com')) {
      const id = u.searchParams.get('v');
      if (id) return `https://www.youtube.com/embed/${id}`;
    }
  } catch {
    return null;
  }

  return null;
}

export function toYouTubeWatchUrl(url: string): string {
  const embed = toYouTubeEmbed(url);
  if (!embed) return url;

  const id = embed.split('/embed/')[1];
  return id ? `https://www.youtube.com/watch?v=${id}` : url;
}

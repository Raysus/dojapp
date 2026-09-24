import type { ContentType } from '../types/content';

const CONTENT_TYPE_LABELS: Record<ContentType, string> = {
  PDF: 'PDF',
  TEXT: 'Texto',
  VIDEO: 'Video',
  LINK: 'Enlace',
};

export function formatContentType(type: ContentType | string): string {
  return CONTENT_TYPE_LABELS[type as ContentType] ?? type;
}

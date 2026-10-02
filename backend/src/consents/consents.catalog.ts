/** Keep in sync with frontend/src/legal/consents.ts (texts live in the frontend). */
export const CONSENT_KINDS = [
  'IMAGE_INTERNAL',
  'IMAGE_PUBLIC',
  'VIDEO_TRAINING',
  'COMMUNICATIONS',
  'COMPETITIONS',
  'RISK_ACK',
] as const

export type ConsentKind = (typeof CONSENT_KINDS)[number]

/** Bump a kind's version when its text changes materially; older decisions become STALE. */
export const CONSENT_VERSIONS: Record<ConsentKind, string> = {
  IMAGE_INTERNAL: '2026-09-28',
  IMAGE_PUBLIC: '2026-09-28',
  VIDEO_TRAINING: '2026-09-28',
  COMMUNICATIONS: '2026-09-28',
  COMPETITIONS: '2026-09-28',
  RISK_ACK: '2026-10-02',
}

export const CONSENT_SOURCE = {
  SELF: 'SELF',
  STAFF: 'STAFF',
  GUARDIAN: 'GUARDIAN',
} as const

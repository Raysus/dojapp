import { CONSENT_CATALOG, type ConsentKind } from '../legal/consents'
import type { ConsentDecision, ConsentState, CurrentConsent } from '../services/consents.service'

export type ConsentSelection = Partial<Record<ConsentKind, boolean>>

export function needsAnswer(state: ConsentState) {
  return state === 'PENDING' || state === 'STALE'
}

/** Pre-fill choices with decisions that are still valid (stale/pending start empty). */
export function initialSelection(current: CurrentConsent[] | undefined): ConsentSelection {
  const out: ConsentSelection = {}
  for (const c of current ?? []) {
    if (c.state === 'GRANTED') out[c.kind] = true
    if (c.state === 'DENIED') out[c.kind] = false
  }
  return out
}

/** Only send what changed or what was pending/stale and now has an answer. */
export function changedDecisions(
  current: CurrentConsent[] | undefined,
  selection: ConsentSelection,
): ConsentDecision[] {
  const byKind = new Map((current ?? []).map(c => [c.kind, c]))
  return CONSENT_CATALOG.flatMap(({ kind }) => {
    const chosen = selection[kind]
    if (chosen === undefined) return []
    const cur = byKind.get(kind)
    if (!cur || needsAnswer(cur.state) || cur.granted !== chosen) {
      return [{ kind, granted: chosen }]
    }
    return []
  })
}

export function formatDecisionDate(iso: string | null) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('es-CL', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

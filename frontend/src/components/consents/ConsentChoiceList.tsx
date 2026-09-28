import { CONSENT_CATALOG, CONSENT_STATE_LABEL, type ConsentKind } from '../../legal/consents'
import type { CurrentConsent } from '../../services/consents.service'
import { formatDecisionDate, needsAnswer, type ConsentSelection } from '../../utils/consents'

type Props = {
  idPrefix: string
  current: CurrentConsent[] | undefined
  selection: ConsentSelection
  onChange: (kind: ConsentKind, granted: boolean) => void
  disabled?: boolean
}

export default function ConsentChoiceList({
  idPrefix,
  current,
  selection,
  onChange,
  disabled,
}: Props) {
  const byKind = new Map((current ?? []).map(c => [c.kind, c]))

  return (
    <ul className="consentList">
      {CONSENT_CATALOG.map(def => {
        const cur = byKind.get(def.kind)
        const state = cur?.state ?? 'PENDING'
        const chosen = selection[def.kind]
        const name = `${idPrefix}-${def.kind}`
        return (
          <li
            key={def.kind}
            className={`consentItem${needsAnswer(state) ? ' consentItem--pending' : ''}`}
          >
            <div className="consentItem-head">
              <div>
                <div className="consentItem-title">{def.title}</div>
                <div className="muted">{def.summary}</div>
              </div>
              <span className={`pill pill-consent-${state}`}>
                {CONSENT_STATE_LABEL[state]}
                {cur?.decidedAt ? ` · ${formatDecisionDate(cur.decidedAt)}` : ''}
              </span>
            </div>
            <details>
              <summary>Ver texto completo</summary>
              {def.body.map(p => (
                <p key={p.slice(0, 40)}>{p}</p>
              ))}
            </details>
            <div className="consentChoice" role="radiogroup" aria-label={def.title}>
              <label className={chosen === true ? 'is-yes' : undefined}>
                <input
                  type="radio"
                  name={name}
                  checked={chosen === true}
                  onChange={() => onChange(def.kind, true)}
                  disabled={disabled}
                />
                Acepto
              </label>
              <label className={chosen === false ? 'is-no' : undefined}>
                <input
                  type="radio"
                  name={name}
                  checked={chosen === false}
                  onChange={() => onChange(def.kind, false)}
                  disabled={disabled}
                />
                No acepto
              </label>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

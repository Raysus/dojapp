import { useState } from 'react';
import ConsentChoiceList from './consents/ConsentChoiceList';
import { CONSENT_CATALOG } from '../legal/consents';
import { signChildConsents } from '../services/guardians.service';
import type { MyConsentBlock } from '../services/consents.service';
import { changedDecisions, initialSelection, type ConsentSelection } from '../utils/consents';
import { apiErrorMessage } from '../utils/apiError';
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;
export default function ChildConsents({
  studentId,
  childName,
  block,
  showDojo,
  onSaved,
}: {
  studentId: string;
  childName: string;
  block: MyConsentBlock;
  showDojo: boolean;
  onSaved: (block: MyConsentBlock) => void;
}) {
  const [open, setOpen] = useState(block.pendingCount > 0);
  const [selection, setSelection] = useState<ConsentSelection>(() =>
    initialSelection(block.consents),
  );
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);

  const save = async () => {
    const decisions = changedDecisions(block.consents, selection);
    if (!decisions.length) {
      setMessage({ kind: 'success', text: 'No hay cambios que guardar.' });
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const updated = await signChildConsents(studentId, block.dojoId, decisions);
      if (updated) {
        onSaved(updated);
        setSelection(initialSelection(updated.consents));
        if (!updated.pendingCount) setOpen(false);
      }
      setMessage({
        kind: "success",
        text: "Respuestas guardadas a tu nombre. La participación requiere mantener aceptadas las dos autorizaciones obligatorias.",
      });
    } catch (err) {
      setMessage({
        kind: 'error',
        text: apiErrorMessage(err) ?? 'No se pudieron guardar las respuestas.',
      });
    } finally {
      setSaving(false);
    }
  };

  const answered = CONSENT_CATALOG.filter(def => selection[def.kind] !== undefined).length;
  const changes = changedDecisions(block.consents, selection).length;

  return (
    <div className="card familyConsents">
      <button
        type="button"
        className="familyConsents-toggle"
        aria-expanded={open}
        aria-label={`Autorizaciones de ${firstName(childName)}`}
        onClick={() => setOpen(v => !v)}
      >
        <span>{showDojo ? block.dojoName : 'Autorizaciones'}</span>
        <span className="familyConsents-status">
          {block.pendingCount ? (
            <span className="pill pill-consent-PENDING">{block.pendingCount} por responder</span>
          ) : (
            <span className="pill pill-consent-GRANTED">
              {block.consents.some(
                (c) =>
                  ["PARTICIPATION", "RISK_ACK"].includes(c.kind) &&
                  c.state === "DENIED",
              )
                ? "Participación suspendida"
                : "Al día"}
            </span>
          )}
          <span className="familyConsents-chevron" aria-hidden="true">
            {open ? '▴' : '▾'}
          </span>
        </span>
      </button>
      {open ? (
        <div className="stack" style={{ marginTop: 12 }}>
          <p className="muted">
            Participación y lesiones son obligatorias. El uso de imagen es
            opcional y puedes cambiarlo en cualquier momento. Retirar una
            obligatoria suspende la participación.
          </p>
          <ConsentChoiceList
            idPrefix={`${studentId}-${block.dojoId}`}
            current={block.consents}
            selection={selection}
            onChange={(kind, granted) => {
              setSelection(prev => ({ ...prev, [kind]: granted }));
              setMessage(null);
            }}
            disabled={saving}
          />
          <div className="consentSaveBar">
            <span className="muted">
              {answered} de {CONSENT_CATALOG.length} respondidas
            </span>
            <button
              className="button"
              type="button"
              disabled={saving || !changes}
              onClick={() => void save()}
            >
              {saving ? 'Guardando…' : 'Guardar como apoderado/a'}
            </button>
          </div>
        </div>
      ) : null}
      {message ? (
        <div className={`alert ${message.kind}`} style={{ marginTop: 12 }}>
          {message.text}
        </div>
      ) : null}
    </div>
  );
}

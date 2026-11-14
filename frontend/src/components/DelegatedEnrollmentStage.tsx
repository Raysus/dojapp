import { useState, type FormEvent } from 'react';
import { api } from '../api/axios';
import { ENROLLMENT_STAGES } from '../platform/enrollmentStage';
import { apiErrorMessage } from '../utils/apiError';
import { todayInChile } from '../utils/eventFormat';

export type DelegatedEnrollment = {
  id: string;
  name: string;
  reviewStage: string;
  stageUpdatedAt: string | null;
  trialDate: string | null;
  trialReserved: boolean;
  verifiedAt: string;
};

type CoordinationStage = 'DOCUMENTS' | 'TRIAL' | 'READY';

export default function DelegatedEnrollmentStage({ dojoId, row, onSaved }: {
  dojoId: string;
  row: DelegatedEnrollment;
  onSaved: () => void;
}) {
  const [stage, setStage] = useState<CoordinationStage | ''>('');
  const [trialDate, setTrialDate] = useState(row.trialDate?.slice(0, 10) ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!stage || busy) return;
    setBusy(true);
    setError('');
    try {
      await api.patch(`/authorization/dojos/${dojoId}/management/enrollments/${row.id}/stage`, {
        stage, trialDate: stage === 'TRIAL' ? trialDate : undefined, expectedStageUpdatedAt: row.stageUpdatedAt,
      });
      onSaved();
    } catch (reason) {
      setError(apiErrorMessage(reason) ?? 'No se pudo guardar la etapa.');
    } finally {
      setBusy(false);
    }
  }

  return <form className="stack" onSubmit={save}>
    <label className="fieldLabel">Cambiar etapa
      <select className="input" value={stage} disabled={busy} required onChange={event => setStage(event.target.value as typeof stage)}>
        <option value="">Elegir etapa</option>
        {(['DOCUMENTS', 'TRIAL', 'READY'] as const).map(value => <option key={value} value={value}>{ENROLLMENT_STAGES[value]}</option>)}
      </select>
    </label>
    {stage === 'TRIAL' && <>
      <label className="fieldLabel">Fecha de clase de prueba
        <input className="input" type="date" value={trialDate} min={todayInChile()} required readOnly={row.trialReserved} disabled={busy}
          onChange={event => setTrialDate(event.target.value)} />
      </label>
      <p className="muted">{row.trialReserved ? 'El cupo ya está reservado. El profesor puede modificar la reserva.' : 'La fecha sirve para coordinar la prueba. El profesor confirma el cupo.'}</p>
    </>}
    {stage === 'READY' && <p className="muted">Dojirapp comprobará los documentos y autorizaciones. El profesor conserva la decisión de matrícula.</p>}
    {error && <p className="alert error" role="alert">{error}</p>}
    <button type="submit" className="button secondary" disabled={!stage || busy}>{busy ? 'Guardando…' : 'Guardar etapa'}</button>
  </form>;
}

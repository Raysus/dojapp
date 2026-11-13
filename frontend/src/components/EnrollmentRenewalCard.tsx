import { useCallback, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAsyncResource } from '../hooks/useAsyncResource';
import { getCurrentRenewal, respondToRenewal, renewalDecisionLabel, type CurrentRenewal, type RenewalDecision } from '../services/enrollmentRenewals.service';
import { apiErrorMessage } from '../utils/apiError';
import { formatEventDay } from '../utils/eventFormat';

type Props = {
  dojoId: string;
  studentId: string;
  schoolName: string;
  documentsPath: string;
  consentsPath: string;
};

export default function EnrollmentRenewalCard(props: Props) {
  const { dojoId, studentId, schoolName } = props;
  const [revision, setRevision] = useState(0);
  const load = useCallback(() => getCurrentRenewal(dojoId, studentId), [dojoId, studentId]);
  const { data, error } = useAsyncResource(load, !!dojoId && !!studentId, revision);
  if (error) return <section className="card stack">
    <h3>Renovación de matrícula · {schoolName}</h3>
    <p role="alert">No se pudo consultar la renovación.</p>
    <button type="button" className="button secondary" onClick={() => setRevision(value => value + 1)}>Reintentar renovación</button>
  </section>;
  if (!data) return null;

  return <section className="card stack">
    <h3>Renovación de matrícula · {schoolName}</h3>
    <p>{data.title} · Puedes responder hasta el {formatEventDay(data.endsOn)}.</p>
    {!data.canRespond && <p>Tu apoderado puede responder desde Mi familia.</p>}
    <RenewalResponse key={data.id} {...props} renewal={data} refresh={() => setRevision(value => value + 1)} />
  </section>;
}

function RenewalResponse({ dojoId, studentId, documentsPath, consentsPath, renewal, refresh }: Props & {
  renewal: CurrentRenewal;
  refresh: () => void;
}) {
  const [saved, setSaved] = useState(renewal.decision);
  const [choice, setChoice] = useState<RenewalDecision | ''>('');
  const [reviewed, setReviewed] = useState(false);
  const [editing, setEditing] = useState(!saved);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const missing = renewal.needsConsents || renewal.missingDocuments.length > 0;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!choice) return;
    setPending(true);
    setError('');
    try {
      await respondToRenewal(dojoId, studentId, renewal.id, choice, reviewed);
      setSaved(choice);
      setEditing(false);
      setChoice('');
      setReviewed(false);
    } catch (reason) {
      setError(apiErrorMessage(reason) ?? 'No se pudo guardar tu respuesta.');
    } finally {
      setPending(false);
    }
  }

  return <>
    {saved && <p role="status">Respuesta registrada: {renewalDecisionLabel[saved]}.</p>}
    {renewal.canRespond && !editing && <button type="button" className="button secondary" onClick={() => setEditing(true)}>Cambiar respuesta</button>}
    {renewal.canRespond && editing && <form className="formGrid" onSubmit={submit}>
      <label className="fieldLabel">¿Continuará la próxima temporada?
        <select className="input" value={choice} required onChange={event => { setChoice(event.target.value as typeof choice); setReviewed(false); }}>
          <option value="">Elige una respuesta</option>
          <option value="CONTINUE">Sí, continuará</option>
          <option value="DECLINE">No continuará</option>
        </select>
      </label>
      {choice === 'CONTINUE' && <>
        {renewal.needsConsents && <p><Link to={consentsPath}>Revisar autorizaciones vigentes</Link></p>}
        {renewal.missingDocuments.length > 0 && <div>
          <Link to={documentsPath}>Revisar documentos obligatorios</Link>
          <ul>{renewal.missingDocuments.map((title, index) => <li key={`${index}:${title}`}>{title}</li>)}</ul>
        </div>}
        <Link to="/account">Revisar datos de contacto en Mi cuenta</Link>
        <label><input type="checkbox" checked={reviewed} onChange={event => setReviewed(event.target.checked)} /> Revisé que mis datos de contacto estén al día.</label>
      </>}
      {choice === 'DECLINE' && <p>La escuela recibirá tu respuesta. Si necesitas solicitar el retiro, comunícate con ella.</p>}
      {error && <p className="alert error" role="alert">{error}</p>}
      <div className="actionList">
        <button className="button" disabled={pending || !choice || (choice === 'CONTINUE' && (!reviewed || missing))}>Guardar respuesta</button>
        {error && <button type="button" className="button secondary" onClick={refresh}>Actualizar requisitos</button>}
      </div>
    </form>}
  </>;
}

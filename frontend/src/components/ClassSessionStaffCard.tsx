import { useEffect, useState } from 'react';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { apiErrorMessage } from '../utils/apiError';
import { createClassQr, reviewClassSession, type ClassSessionReview } from '../services/classParticipation.service';
export default function ClassSessionStaffCard({
  dojoId,
  date,
  slotId,
  onIncorporate,
}: {
  dojoId: string;
  date: string;
  slotId: string;
  onIncorporate: (id: string) => void;
}) {
  return (
    <Session
      key={`${dojoId}:${date}:${slotId}`}
      dojoId={dojoId}
      date={date}
      slotId={slotId}
      onIncorporate={onIncorporate}
    />
  );
}
function Session({
  dojoId,
  date,
  slotId,
  onIncorporate,
}: {
  dojoId: string;
  date: string;
  slotId: string;
  onIncorporate: (id: string) => void;
}) {
  const online = useNetworkStatus();
  const [data, setData] = useState<ClassSessionReview | null>(null),
    [qr, setQr] = useState<{ svg: string; expiresAt: string } | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!online || !slotId) return;
    let mounted = true;
    void reviewClassSession(dojoId, date, slotId)
      .then((value) => {
        if (mounted) {
          setData(value);
          setError('');
        }
      })
      .catch((e) => {
        if (mounted) setError(apiErrorMessage(e) ?? 'No se pudo consultar la sesión.');
      });
    return () => {
      mounted = false;
    };
  }, [dojoId, date, slotId, online, revision]);
  if (!slotId) return null;
  return (
    <section className="card stack">
      <h2>Confirmaciones y llegada con QR</h2>
      <p>
        Las confirmaciones son intenciones. Los registros QR requieren revisión presencial; incorpóralos al borrador y
        guarda la asistencia habitual. El código vence a los dos minutos y solo está disponible cerca de la clase.
      </p>
      {!online && <p>La consulta y el QR necesitan conexión.</p>}
      {error && <p role="alert">{error}</p>}
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <button className="button" type="button" disabled={!online || busy} onClick={() => setRevision((v) => v + 1)}>
          Actualizar registros
        </button>
        <button
          type="button"
          className="button"
          disabled={!online || busy}
          onClick={async () => {
            setBusy(true);
            setError('');
            try {
              setQr(await createClassQr(dojoId, date, slotId));
            } catch (e) {
              setError(apiErrorMessage(e) ?? 'No se pudo generar el QR.');
            } finally {
              setBusy(false);
            }
          }}
        >
          Generar o renovar QR de llegada
        </button>
      </div>
      {qr && (
        <div>
          <img
            alt="QR de llegada a esta clase"
            src={`data:image/svg+xml;base64,${btoa(qr.svg)}`}
            style={{ width: 250, maxWidth: '100%' }}
          />
          <p>Vence a las {new Date(qr.expiresAt).toLocaleTimeString('es-CL')}.</p>
        </div>
      )}
      {data && (
        <>
          <h3>Confirmaciones previas ({data.confirmations.length})</h3>
          <ul>
            {data.confirmations.map((c) => (
              <li key={c.studentId}>
                {c.name}: {c.stale ? 'horario cambiado, revisar' : c.attending ? 'asistirá' : 'no asistirá'}
              </li>
            ))}
          </ul>
          <h3>Registros QR por revisar ({data.checkins.length})</h3>
          {data.checkins.map((c) => (
            <div className="row" key={c.studentId}>
              <span>{c.name}</span>
              <button
                className="button"
                type="button"
                disabled={!online || busy}
                onClick={() => onIncorporate(c.studentId)}
              >
                Incorporar al borrador de presentes
              </button>
            </div>
          ))}
        </>
      )}
    </section>
  );
}

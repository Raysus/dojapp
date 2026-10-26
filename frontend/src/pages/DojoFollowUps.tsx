import { useSelectionReset } from '../hooks/useSelectionReset';
import { useClock } from '../hooks/useClock';
import {CareBoard} from '../components/ContinuityTools';
import AttendanceAlerts from '../components/AttendanceAlerts';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import EmptyState from '../components/ui/EmptyState';
import LoadingCard from '../components/ui/LoadingCard';
import PageHeader from '../components/ui/PageHeader';
import StatCard from '../components/ui/StatCard';
import { IconUser } from '../components/icons';
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus';
import { schoolBack } from '../platform/routes';
import { weekdayLabel } from '../platform/schedule';
import { followUpMessage, whatsappLink } from '../platform/whatsapp';
import {
  getFollowUps,
  recordFollowUp,
  type FollowUpBoard,
  type FollowUpItem,
  type TrialLead,
} from '../services/studentCare.service';
import { apiErrorMessage } from '../utils/apiError';

function TrialRow({ trial }: { trial: TrialLead }) {
  const who = trial.forChild ? `para un niño${trial.age ? ` de ${trial.age}` : ''}` : 'para sí';
  const wa = whatsappLink(trial.phone, `¡Hola ${trial.name.split(' ')[0]}! Te escribo por la clase de prueba.`);
  return (
    <li className="followUpItem">
      <div className="followUpMain">
        <strong>{trial.name}</strong>
        <p className="muted">
          {who}
          {trial.slotLabel ? ` · ${trial.slotLabel}` : ''}
          {trial.status === 'NEW' ? ' · nueva' : ' · contactada'}
        </p>
        {trial.message ? <p className="muted">{trial.message}</p> : null}
      </div>
      <div className="followUpActions">
        {wa ? (
          <a className="button" href={wa} target="_blank" rel="noreferrer">
            WhatsApp
          </a>
        ) : trial.email ? (
          <a className="button secondary" href={`mailto:${trial.email}`}>
            Correo
          </a>
        ) : null}
      </div>
    </li>
  );
}

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

function relativeDays(days: number) {
  if (days === 0) return 'hoy';
  if (days === 1) return 'ayer';
  return `hace ${days} días`;
}

function statusLine(item: FollowUpItem) {
  if (item.kind === 'beginner') {
    const start = `Empezó ${relativeDays(item.daysSinceJoined)}`;
    if (item.daysSincePresent === null) return `${start} · aún no viene a clases`;
    return `${start} · ${plural(item.presentLast14, 'clase', 'clases')} en los últimos 14 días sin contar cierres`;
  }
  if (item.daysSincePresent === null) return 'No tiene clases registradas';
  const elapsed = item.effectiveDaysSincePresent ?? item.daysSincePresent;
  return elapsed < item.daysSincePresent
    ? `Última clase ${relativeDays(item.daysSincePresent)} · ${elapsed} días sin contar cierres`
    : `Última clase ${relativeDays(item.daysSincePresent)}`;
}

export default function DojoFollowUps() {
  const now = useClock();
  const { dojoId } = useParams();
  const [board, setBoard] = useState<FollowUpBoard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!dojoId) return;
    try {

      { const loadedValue = await getFollowUps(dojoId); setBoard(loadedValue); }
    } catch (e) {
      setError(getNetworkErrorMessage(e) ?? 'No se pudo cargar el seguimiento.');
    } finally {
      setLoading(false);
    }
  }, [dojoId]);

  useSelectionReset([load], () => {
    setError(null);
  });
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const markContacted = async (item: FollowUpItem, note?: string) => {
    if (!dojoId) return;
    setBusy(item.userId);
    setError(null);
    try {
      const contact = await recordFollowUp(dojoId, item.userId, note);
      setBoard(prev => {
        if (!prev) return prev;
        const update = (list: FollowUpItem[]) =>
          list.map(x => (x.userId === item.userId ? { ...x, recentlyContacted: true, lastContact: contact } : x));
        return { ...prev, beginners: update(prev.beginners), inactive: update(prev.inactive) };
      });
    } catch (err) {
      setError(apiErrorMessage(err) ?? getNetworkErrorMessage(err) ?? 'No se pudo registrar el contacto.');
    } finally {
      setBusy(null);
    }
  };

  const onManualContact = (item: FollowUpItem) => {
    const note = window.prompt(`¿Cómo contactaste a ${item.name}? (opcional)`, 'Hablamos en persona');
    if (note === null) return;
    void markContacted(item, note);
  };

  const renderItem = (item: FollowUpItem) => {
    const message = board
      ? followUpMessage({
          kind: item.kind,
          studentName: item.name,
          toGuardian: item.phoneIsEmergency,
          dojoName: board.dojoName,
          nextClass: board.nextClass,
        })
      : '';
    const wa = whatsappLink(item.phone, message);
    return (
      <li key={item.userId} className={`followUpItem${item.recentlyContacted ? ' is-done' : ''}`}>
        <div className="followUpMain">
          <Link className="followUpName" to={`/dojos/${dojoId}/students/${item.userId}`}>
            <IconUser aria-hidden /> {item.name}
          </Link>
          <p className="muted">{statusLine(item)}</p>
          <div className="student-pills">
            {item.atRisk && !item.recentlyContacted ? <span className="pill followUpRisk">Escríbele</span> : null}
            {item.lastContact ? (
              <span className="pill" title={item.lastContact.note ?? undefined}>
                Contactado {relativeDays(Math.max(0, Math.floor((now - new Date(item.lastContact.at).getTime()) / 86_400_000)))} por {item.lastContact.by}
              </span>
            ) : null}
            {item.phoneIsEmergency ? (
              <span className="pill">Teléfono de {item.emergencyName || 'emergencia'}</span>
            ) : null}
          </div>
        </div>
        <div className="followUpActions">
          {wa ? (
            <a
              className="button"
              href={wa}
              target="_blank"
              rel="noreferrer"
            >
              WhatsApp
            </a>
          ) : (
            <Link className="button secondary" to={`/dojos/${dojoId}/students/${item.userId}`}>
              Agregar teléfono
            </Link>
          )}
          <button
            className="button ghost"
            type="button"
            disabled={busy === item.userId}
            onClick={() => onManualContact(item)}
          >
            Marcar contactado
          </button>
        </div>
      </li>
    );
  };

  const beginnersAtRisk = board?.beginners.filter(x => x.atRisk && !x.recentlyContacted).length ?? 0;
  const inactivePending = board?.inactive.filter(x => !x.recentlyContacted).length ?? 0;
  const contactedWeek =
    (board?.beginners.filter(x => x.recentlyContacted).length ?? 0) +
    (board?.inactive.filter(x => x.recentlyContacted).length ?? 0);

  return (
    <div className="stack">
      <PageHeader
        title="Seguimiento"
        subtitle="Revisa ausencias y organiza el acompañamiento de los alumnos. Las vacaciones y suspensiones de toda la escuela no cuentan para determinar inactividad."
        back={schoolBack(dojoId)}
      />

      {dojoId ? <><CareBoard dojoId={dojoId} /><AttendanceAlerts dojoId={dojoId} /></> : null}
      {error ? (
        <div className="alert error" role="alert">
          {error}
        </div>
      ) : null}

      {loading ? (
        <LoadingCard message="Revisando quién falta…" />
      ) : board ? (
        <>
          <div className="stat-grid">
            <StatCard
              label="Principiantes por contactar"
              value={beginnersAtRisk}
              hint={plural(board.beginners.length, 'principiante', 'principiantes')}
              accent={beginnersAtRisk ? 'warning' : 'success'}
            />
            <StatCard
              label="Inactivos sin contactar"
              value={inactivePending}
              hint="14 días sin contar cierres de la escuela"
              accent={inactivePending ? 'warning' : 'success'}
            />
            <StatCard label="Contactados esta semana" value={contactedWeek} accent="success" />
          </div>

          {!board.hasAttendance ? (
            <div className="alert warning">
              Aún no hay asistencia registrada.{' '}
              <Link className="link" to={`/dojos/${dojoId}/attendance`}>
                Registra la asistencia
              </Link>{' '}
              durante las próximas semanas para identificar ausencias y organizar el seguimiento de los alumnos.
            </div>
          ) : null}

          {board.nextClass ? (
            <p className="muted">
              El mensaje invita a la próxima clase: {weekdayLabel(board.nextClass.weekday).toLowerCase()}{' '}
              {board.nextClass.startTime} · {board.nextClass.name}. Puedes editarlo en WhatsApp antes de enviarlo.
            </p>
          ) : (
            <p className="muted">
              Con el <Link className="link" to={`/dojos/${dojoId}/horario`}>horario semanal</Link> el mensaje
              invita directo a la próxima clase.
            </p>
          )}

          {board.trials?.length ? (
            <div className="card">
              <h3>Clases de prueba</h3>
              <ul className="followUpList">
                {board.trials.map(trial => (
                  <TrialRow key={trial.id} trial={trial} />
                ))}
              </ul>
            </div>
          ) : null}

          <div className="card">
            <h3>Principiantes · primeros 90 días</h3>
            {board.beginners.length ? (
              <ul className="followUpList">{board.beginners.map(renderItem)}</ul>
            ) : (
              <p className="muted" style={{ marginTop: 10 }}>
                No hay alumnos nuevos en los últimos 90 días.
              </p>
            )}
          </div>

          <div className="card">
            <h3>Inactivos</h3>
            {board.inactive.length ? (
              <ul className="followUpList">{board.inactive.map(renderItem)}</ul>
            ) : (
              <EmptyState
                icon={<IconUser />}
                title="Sin alumnos inactivos"
                description="Todos los alumnos inscritos hace más de 90 días tienen asistencia registrada en las últimas dos semanas."
              />
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}

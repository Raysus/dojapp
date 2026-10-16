import { useState } from 'react';
import { BLOCK_LABEL, fitText, timeline } from '../platform/lessonPlan';
import type { ClassPlan } from '../services/lessonPlans.service';

type TatamiRow = {
  participation?: "ACTIVE" | "PENDING_CONSENTS" | "SUSPENDED";
  userId: string;
  name: string;
  present: boolean;
  late: boolean;
  medicalNotes?: string | null;
  justified?: boolean;
  makeup?: boolean;
  emergencyName?: string | null;
  emergencyPhone?: string | null;
};

function telHref(phone: string) {
  return `tel:${phone.replace(/[^\d+]/g, '')}`;
}

export default function TatamiBoard({
  date,
  className,
  items,
  loading,
  error,
  online,
  pendingSync,
  onMark,
  onExit,
  classPlan,
  readOnly = false,
}: {
  date: string;
  className?: string | null;
  items: TatamiRow[];
  loading: boolean;
  error: string | null;
  online: boolean;
  pendingSync: boolean;
  onMark: (userId: string, status: 'present' | 'absent' | 'late') => void;
  onExit: () => void;
  classPlan?: ClassPlan | null;
  readOnly?: boolean;
}) {
  const present = items.filter(item => item.present || item.late).length;
  const [safetyFor, setSafetyFor] = useState<TatamiRow | null>(null);
  const [showPlan, setShowPlan] = useState(false);
  const plan = classPlan?.plan ?? null;

  return (
    <div className="tatamiBoard">
      <header className="tatamiHead">
        <div>
          <p className="muted">Lista de hoy</p>
          <h1>{className || 'Asistencia'}</h1>
          <p>
            {date} · {present}/{items.length} presentes
          </p>
        </div>
        <div className="tatamiHeadActions">
          {plan ? (
            <button className="button secondary" type="button" onClick={() => setShowPlan(true)}>
              Plan
            </button>
          ) : null}
          <button className="button secondary" type="button" onClick={onExit}>
            Salir
          </button>
        </div>
      </header>

      {!online ? (
        <p className="pill">Sin conexión. La lista queda en el teléfono y se envía al volver.</p>
      ) : null}
      {readOnly ? <p className="pill">Modo de solo lectura. La escuela de ejemplo no guarda asistencia.</p> : null}
      {pendingSync ? <p className="pill">Borrador pendiente de sincronizar</p> : null}
      {error ? (
        <p className="alert error" role="alert">
          {error}
        </p>
      ) : null}
      {loading ? <p>Cargando alumnos…</p> : null}
      {!loading && items.length === 0 ? (
        <p>No hay alumnos en esta lista. Sal con el código para volver.</p>
      ) : null}

      <ul className="tatamiGrid">
        {items.map(item => {
          const hasSafety = Boolean(item.medicalNotes || item.emergencyPhone);
          return (
            <li key={item.userId} className="tatamiCard">
              <div className="tatamiNameRow">
                <p className="tatamiName">{item.name}</p>
                {item.participation && item.participation !== "ACTIVE" ? (
                  <span className="pill">
                    Faltan autorizaciones obligatorias
                  </span>
                ) : null}
                {item.justified ? (
                  <span className="pill">Ausencia justificada</span>
                ) : null}
                {item.makeup ? (
                  <span className="pill">Recuperación</span>
                ) : null}
                {hasSafety ? (
                  <button
                    type="button"
                    className={`tatamiSafety ${item.medicalNotes ? 'has-health' : ''}`}
                    onClick={() => setSafetyFor(item)}
                    aria-label={`Salud y contacto de emergencia de ${item.name}`}
                  >
                    {item.medicalNotes ? 'Salud' : 'Contacto'}
                  </button>
                ) : null}
              </div>
              <div className="tatamiActions">
                <button
                  type="button"
                  className="tatamiBtn is-present"
                  disabled={
                    readOnly ||
                    (item.participation != null &&
                      item.participation !== "ACTIVE")
                  }
                  aria-pressed={item.present && !item.late}
                  onClick={() => onMark(item.userId, 'present')}
                >
                  Presente
                </button>
                <button
                  type="button"
                  className="tatamiBtn is-absent"
                  disabled={readOnly}
                  aria-pressed={!item.present && !item.late}
                  onClick={() => onMark(item.userId, 'absent')}
                >
                  Ausente
                </button>
              </div>
              <button
                type="button"
                className="tatamiLate"
                disabled={
                  readOnly ||
                  (item.participation != null &&
                    item.participation !== "ACTIVE")
                }
                aria-pressed={item.late}
                onClick={() => onMark(item.userId, 'late')}
              >
                Tarde
              </button>
            </li>
          );
        })}
      </ul>

      {showPlan && plan ? (
        <div
          className="tatamiPin"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tatami-plan-title"
          onClick={() => setShowPlan(false)}
        >
          <div className="tatamiPinCard" onClick={e => e.stopPropagation()}>
            <h2 id="tatami-plan-title">{plan.title}</h2>
            <p className="muted">{fitText(plan.totalMinutes, classPlan?.classMinutes ?? null)}</p>
            <ol className="lessonTimeline">
              {timeline(plan.blocks).map((b, i) => (
                <li key={i} className={`lessonBlock--${b.kind}`}>
                  <span className="lessonTimeline-time">
                    {b.from}–{b.to}′
                  </span>
                  <span>
                    <strong>{BLOCK_LABEL[b.kind]}</strong>
                    {b.notes ? <span className="muted"> · {b.notes}</span> : null}
                  </span>
                </li>
              ))}
            </ol>
            <button className="button secondary" type="button" onClick={() => setShowPlan(false)}>
              Cerrar
            </button>
          </div>
        </div>
      ) : null}

      {safetyFor ? (
        <div
          className="tatamiPin"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tatami-safety-title"
          onClick={() => setSafetyFor(null)}
        >
          <div className="tatamiPinCard" onClick={e => e.stopPropagation()}>
            <h2 id="tatami-safety-title">{safetyFor.name}</h2>
            {safetyFor.medicalNotes ? (
              <div className="tatamiSafetyNotes">
                <p className="muted">Salud y lesiones</p>
                <p>{safetyFor.medicalNotes}</p>
              </div>
            ) : null}
            {safetyFor.emergencyPhone ? (
              <a className="button tatamiCall" href={telHref(safetyFor.emergencyPhone)}>
                Llamar a {safetyFor.emergencyName || 'contacto de emergencia'} · {safetyFor.emergencyPhone}
              </a>
            ) : (
              <p className="muted">Sin contacto de emergencia registrado.</p>
            )}
            <button className="button secondary" type="button" onClick={() => setSafetyFor(null)}>
              Cerrar
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

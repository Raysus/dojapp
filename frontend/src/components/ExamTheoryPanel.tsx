import { useSelectionReset } from '../hooks/useSelectionReset';
import { useClock } from '../hooks/useClock';
import { useEffect, useState } from "react";
import { useAuth } from '../auth/AuthContext';
import { Link } from 'react-router-dom';
import { prepareTheoryShell } from '../platform/offlineShell';
import { loadTheoryWorkspace, saveTheoryWorkspace, loadLocalTheoryDraft, saveLocalTheoryDraft, clearLocalTheoryDraft } from '../platform/theoryDraft';
import { useNetworkStatus } from "../hooks/useNetworkStatus";
import { familyError } from "../services/family-operations.service";
import {
  getStudentTheory,
  saveTheoryAttempt,
  startTheoryAttempt,
  type TheoryAttempt,
  type TheoryCall,
  type TheoryStudent,
} from "../services/examTheory.service";
const formatDate = (value: string) =>
  new Intl.DateTimeFormat("es-CL", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Santiago",
  }).format(new Date(value));
export function ExamTheoryPanel({
  dojoId,
  studentId,
}: {
  dojoId: string;
  studentId: string;
}) {
  const { user } = useAuth();
  if (!user) return null;
  return (
    <TheoryStudentContent
      key={`${user.sub}-${dojoId}-${studentId}`}
      actorId={user.sub}
      dojoId={dojoId}
      studentId={studentId}
    />
  );
}
function TheoryStudentContent({
  actorId,
  dojoId,
  studentId,
}: {
  actorId: string;
  dojoId: string;
  studentId: string;
}) {
  const now = useClock();
  const online = useNetworkStatus();
  const [data, setData] = useState<TheoryStudent | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [revision, setRevision] = useState(0);
  const refresh = () => setRevision((v) => v + 1);
  useEffect(() => {
    let alive = true;
    if (!online) void loadTheoryWorkspace(actorId, dojoId, studentId).then(cached => {
      if (alive && cached) setData(cached);
    }).catch(() => { if (alive) setError('No se pudo abrir el cuestionario guardado.'); });
    if (online)
      getStudentTheory(dojoId, studentId)
        .then((r) => {
          if (alive) {
            setData(r);
            setError("");
            void saveTheoryWorkspace(actorId, dojoId, studentId, r).catch(() => {
              if (alive) setNotice('No se pudo preparar la copia sin conexión en este dispositivo.');
            });
          }
        })
        .catch((e) => {
          if (alive) setError(familyError(e));
        });
    return () => {
      alive = false;
    };
  }, [actorId, dojoId, studentId, online, revision]);
  const active = data?.calls.find((c) => c.status === "PENDING");
  const history =
    data?.calls.filter((c) => c.required && c.status !== "PENDING") ?? [];
  if (data && !data.calls.some(c => c.required) && !error) return null;
  return (
    <section className="card stack">
      <h2>Evaluación teórica</h2>
      {data?.canAnswer && active?.questionnaire && <div className="stack">
        <Link className="button secondary" to={`/evaluacion?${new URLSearchParams({dojo: dojoId, alumno: studentId})}`}>Abrir evaluación y borrador sin conexión</Link>
        <button className="button" type="button" disabled={!online || busy} onClick={async () => {
          setBusy(true); setError('');
          try {
            const fresh = await getStudentTheory(dojoId, studentId);
            await saveTheoryWorkspace(actorId, dojoId, studentId, fresh);
            await import('../pages/TheoryDraftPage');
            await prepareTheoryShell();
            setData(fresh);
            setNotice('Evaluación preparada. Abre el enlace de evaluación para continuar sin conexión con esta cuenta.');
          } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo preparar la evaluación.'); }
          finally { setBusy(false); }
        }}>Preparar evaluación sin conexión</button>
      </div>}
      {!online && (
        <p role="status">
          Puedes continuar el borrador preparado en este dispositivo sin conexión.
          Iniciar un intento, guardar en el servidor y entregar necesitan Internet.
          Las respuestas locales no se entregan automáticamente.
        </p>
      )}
      {error && (
        <p className="alert error" role="alert">
          {error}{" "}
          <button
            type="button"
            className="button"
            disabled={!online || busy}
            onClick={refresh}
          >
            Actualizar
          </button>
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {!data && online && !error && <p role="status">Cargando evaluaciones…</p>}
      {data && !active && <p>No hay una convocatoria a examen pendiente.</p>}
      {active && !active.required && (
        <p>Esta convocatoria no exige una evaluación teórica.</p>
      )}
      {active?.required && !active.questionnaire && (
        <p role="alert">
          No se pudo recuperar el cuestionario de esta convocatoria. Consulta al
          profesor.
        </p>
      )}
      {data && active?.questionnaire && (
        <>
          <h3>
            {active.questionnaire.title}
            {active.targetGrade ? ` · ${active.targetGrade}` : ""}
          </h3>
          <p>
            {active.questionnaire.questions.length} preguntas. Se aprueba con{" "}
            {active.questionnaire.minimumPercent}%. Hasta{" "}
            {active.questionnaire.maxAttempts}{" "}
            {active.questionnaire.maxAttempts === 1 ? "intento" : "intentos"}.
          </p>
          {active.deadline && <p>Plazo: {formatDate(active.deadline)}.</p>}
          {data.staff ? (
            <p className="muted">
              Al abrir o entregar desde esta cuenta se registra una rendición
              supervisada por el instructor. Las respuestas debe darlas el
              alumno.
            </p>
          ) : (
            <p className="muted">
              El apoderado puede abrir el cuestionario para su hijo. Las
              respuestas debe darlas el alumno. La teoría y la práctica se
              evalúan por separado.
            </p>
          )}
          <AttemptHistory call={active} />
          {!data.canAnswer && (
            <p>
              El apoderado debe abrir la evaluación desde su cuenta, o el alumno
              puede rendirla con un instructor en el dojo.
            </p>
          )}
          {(() => {
            const draft = active.attempts.find((a) => !a.submittedAt),
              passed = active.attempts.some((a) => a.passed),
              expired = Boolean(
                active.deadline &&
                new Date(active.deadline).getTime() < now,
              ),
              supervisedLocked = Boolean(draft?.supervised && !data.staff);
            if (passed)
              return (
                <p role="status">
                  Teoría aprobada. El profesor puede continuar con el resultado
                  práctico.
                </p>
              );
            if (expired)
              return (
                <p>
                  El plazo terminó. Consulta al profesor para una nueva
                  convocatoria.
                </p>
              );
            if (draft && supervisedLocked)
              return (
                <p>
                  Hay un intento supervisado abierto. Debe completarse con el
                  instructor.
                </p>
              );
            if (draft && data.canAnswer)
              return (
                <AttemptForm
                  key={draft.id}
                  actorId={actorId}
                  online={online}
                  dojoId={dojoId}
                  studentId={studentId}
                  call={active}
                  attempt={draft}
                  disabled={busy}
                  onError={setError}
                  onNotice={setNotice}
                  onSubmitted={refresh}
                />
              );
            if (active.attempts.length >= active.questionnaire!.maxAttempts)
              return (
                <p>
                  Se agotaron los intentos. Consulta al profesor para reforzar
                  los contenidos y revisar una nueva convocatoria.
                </p>
              );
            if (!data.canAnswer) return null;
            return (
              <div>
                <button
                  className="button primary"
                  type="button"
                  disabled={!online || busy}
                  onClick={async () => {
                    setBusy(true);
                    setError("");
                    setNotice("");
                    try {
                      await startTheoryAttempt(dojoId, studentId, active.id);
                      refresh();
                    } catch (e) {
                      setError(familyError(e));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  {busy
                    ? "Abriendo…"
                    : data.staff
                      ? "Abrir intento supervisado"
                      : "Comenzar evaluación"}
                </button>
              </div>
            );
          })()}
        </>
      )}
      {history.length > 0 && (
        <details>
          <summary>Evaluaciones anteriores (últimas 30 convocatorias)</summary>
          <div className="stack">
            {history.map((call) => (
              <div key={call.id}>
                <h3>
                  {call.targetGrade ?? "Examen"} · {formatDate(call.calledAt)}
                </h3>
                <p>
                  {call.status === "PASSED"
                    ? "Examen aprobado"
                    : call.status === "CANCELLED"
                      ? "Convocatoria cancelada"
                      : call.status === "FAILED"
                        ? "Examen no aprobado"
                        : "Convocatoria cerrada"}
                </p>
                <AttemptHistory call={call} />
              </div>
            ))}
          </div>
        </details>
      )}
    </section>
  );
}
function AttemptHistory({ call }: { call: TheoryCall }) {
  const submitted = call.attempts.filter((a) => a.submittedAt);
  return submitted.length ? (
    <ul>
      {submitted.map((a) => (
        <li key={a.id}>
          Intento {a.number}: {a.score}% ·{" "}
          {a.passed ? "Aprobado" : "Por reforzar"}
          {a.supervised ? " · Supervisado" : ""}
          {a.submittedAt ? ` · ${formatDate(a.submittedAt)}` : ""}
        </li>
      ))}
    </ul>
  ) : (
    <p className="muted">Todavía no hay intentos entregados.</p>
  );
}
function AttemptForm({
  actorId,
  online,
  dojoId,
  studentId,
  call,
  attempt,
  disabled,
  onError,
  onNotice,
  onSubmitted,
}: {
  dojoId: string;
  studentId: string;
  call: TheoryCall;
  attempt: TheoryAttempt;
  disabled: boolean;
  onError: (message: string) => void;
  onNotice: (message: string) => void;
  onSubmitted: () => void;
  actorId: string;
  online: boolean;
}) {
  const [answers, setAnswers] = useState<Record<string, number>>(
      attempt.answers,
    ),
    [version, setVersion] = useState(attempt.updatedAt),
    [busy, setBusy] = useState(false),
    [dirty, setDirty] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    let alive = true;
    void loadLocalTheoryDraft(actorId, dojoId, studentId, attempt.id).then(local => {
      if (alive && local) { setAnswers(local.answers); setVersion(local.version); setDirty(true); }
    }).catch(() => { if (alive) onError('No se pudo recuperar el borrador de este dispositivo.'); })
      .finally(() => { if (alive) setHydrated(true); });
    return () => { alive = false; };
  }, [actorId, dojoId, studentId, attempt.id, onError]);
  useEffect(() => {
    if (!dirty || !hydrated) return;
    void saveLocalTheoryDraft(actorId, dojoId, studentId, attempt.id, { answers, version })
      .catch(() => onError('No se pudo guardar el borrador local. No cierres la página hasta guardarlo en el servidor.'));
  }, [actorId, dojoId, studentId, attempt.id, answers, version, dirty, hydrated, onError]);
  useSelectionReset([attempt.answers, attempt.updatedAt, hydrated], () => {
    if (hydrated && !dirty && new Date(attempt.updatedAt).getTime() > new Date(version).getTime()) {
      setAnswers(attempt.answers);
      setVersion(attempt.updatedAt);
    }
  });
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const newerServerDraft =
    new Date(attempt.updatedAt).getTime() > new Date(version).getTime();
  const act = async (submit: boolean) => {
    if (busy || disabled || !hydrated) return;
    if (!online) {
      if (submit) { onError('Recupera la conexión para entregar.'); return; }
      try { await saveLocalTheoryDraft(actorId, dojoId, studentId, attempt.id, { answers, version }); onNotice('Borrador guardado en este dispositivo; aún no está enviado al servidor.'); }
      catch { onError('No se pudo guardar el borrador local.'); }
      return;
    }
    setBusy(true);
    onError("");
    onNotice("");
    try {
      const result = await saveTheoryAttempt(
        dojoId,
        studentId,
        attempt.id,
        { answers, expectedUpdatedAt: version },
        submit,
      );
      await clearLocalTheoryDraft(actorId, dojoId, studentId, attempt.id);
      setDirty(false);
      if (result.updatedAt) setVersion(result.updatedAt);
      if (submit) {
        onNotice(
          `Evaluación entregada: ${result.score}%. ${result.passed ? "Teoría aprobada." : "Revisa con el profesor los contenidos que necesitas reforzar."}`,
        );
        onSubmitted();
      } else
        onNotice(
          "Borrador guardado. Puedes continuar este intento más adelante desde tu cuenta.",
        );
    } catch (e) {
      onError(familyError(e));
    } finally {
      setBusy(false);
    }
  };
  const answered = Object.keys(answers).length,
    total = call.questionnaire!.questions.length;
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        void act(true);
      }}
    >
      <h3>Intento {attempt.number}</h3>
      {newerServerDraft && dirty && (
        <div role="alert">
          <p>
            Hay respuestas guardadas desde otra sesión. Tus cambios actuales
            siguen en pantalla. Para continuar con la versión del servidor,
            carga esas respuestas.
          </p>
          <button
            type="button"
            className="button"
            disabled={disabled || busy}
            onClick={() => {
              setAnswers(attempt.answers);
              setVersion(attempt.updatedAt);
              setDirty(false);
              void clearLocalTheoryDraft(actorId, dojoId, studentId, attempt.id).catch(() => onError("No se pudo limpiar el borrador local."));
              onError("");
              onNotice(
                "Se cargaron las respuestas guardadas. Los cambios locales se descartaron.",
              );
            }}
          >
            Cargar respuestas guardadas y descartar cambios locales
          </button>
        </div>
      )}
      <p>
        Respondidas: {answered} de {total}. Puedes guardar el borrador antes de
        salir. Entregar cierra este intento y corrige las respuestas.
      </p>
      <fieldset
        disabled={disabled || busy || !hydrated}
        className="stack"
        style={{ minWidth: 0, border: 0, padding: 0 }}
      >
        {call.questionnaire!.questions.map((q, i) => (
          <fieldset
            className="stack"
            key={q.id}
            style={{
              minWidth: 0,
              border: "1px solid var(--border, #555)",
              borderRadius: 8,
              padding: 12,
            }}
          >
            <legend style={{ overflowWrap: "anywhere", maxWidth: "100%" }}>
              {i + 1}. {q.text}
            </legend>
            {q.options.map((option, index) => (
              <label
                key={index}
                style={{
                  display: "flex",
                  gap: 10,
                  alignItems: "center",
                  minHeight: 44,
                  overflowWrap: "anywhere",
                }}
              >
                <input
                  type="radio"
                  name={`answer-${attempt.id}-${q.id}`}
                  checked={answers[q.id] === index}
                  onChange={() => {
                    setAnswers((current) => ({ ...current, [q.id]: index }));
                    setDirty(true);
                    onNotice("");
                  }}
                  required
                />
                <span style={{ minWidth: 0 }}>{option}</span>
              </label>
            ))}
          </fieldset>
        ))}
        <div className="row" style={{ flexWrap: "wrap" }}>
          <button
            type="button"
            className="button"
            onClick={() => void act(false)}
          >
            {busy ? "Guardando…" : "Guardar borrador"}
          </button>
          <button
            className="button primary"
            type="submit"
            disabled={!online || answered !== total}
          >
            {busy ? "Procesando…" : "Entregar y corregir"}
          </button>
        </div>
      </fieldset>
      {dirty && <p className="muted">Respuestas guardadas localmente; pendientes de guardar en el servidor. Una entrega requiere conexión y tu confirmación.</p>}
    </form>
  );
}

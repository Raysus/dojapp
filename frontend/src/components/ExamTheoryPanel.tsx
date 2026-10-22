import { useEffect, useState } from "react";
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
  return (
    <TheoryStudentContent
      key={`${dojoId}-${studentId}`}
      dojoId={dojoId}
      studentId={studentId}
    />
  );
}
function TheoryStudentContent({
  dojoId,
  studentId,
}: {
  dojoId: string;
  studentId: string;
}) {
  const online = useNetworkStatus();
  const [data, setData] = useState<TheoryStudent | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [revision, setRevision] = useState(0);
  const refresh = () => setRevision((v) => v + 1);
  useEffect(() => {
    let alive = true;
    if (online)
      getStudentTheory(dojoId, studentId)
        .then((r) => {
          if (alive) {
            setData(r);
            setError("");
          }
        })
        .catch((e) => {
          if (alive) setError(familyError(e));
        });
    return () => {
      alive = false;
    };
  }, [dojoId, studentId, online, revision]);
  const active = data?.calls.find((c) => c.status === "PENDING");
  const history =
    data?.calls.filter((c) => c.required && c.status !== "PENDING") ?? [];
  if (data && !data.calls.some(c => c.required) && !error) return null;
  return (
    <section className="card stack">
      <h2>Evaluación teórica</h2>
      {!online && (
        <p role="status">
          Necesitas conexión para iniciar, guardar o entregar la evaluación. Si
          ya estás respondiendo, conserva esta página abierta hasta recuperar la
          conexión.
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
                new Date(active.deadline).getTime() < Date.now(),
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
                  dojoId={dojoId}
                  studentId={studentId}
                  call={active}
                  attempt={draft}
                  disabled={!online || busy}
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
}) {
  const [answers, setAnswers] = useState<Record<string, number>>(
      attempt.answers,
    ),
    [version, setVersion] = useState(attempt.updatedAt),
    [busy, setBusy] = useState(false),
    [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (
      !dirty &&
      new Date(attempt.updatedAt).getTime() > new Date(version).getTime()
    ) {
      setAnswers(attempt.answers);
      setVersion(attempt.updatedAt);
    }
  }, [attempt.answers, attempt.updatedAt, dirty, version]);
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
    if (busy || disabled) return;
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
        disabled={disabled || busy}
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
            disabled={answered !== total}
          >
            {busy ? "Procesando…" : "Entregar y corregir"}
          </button>
        </div>
      </fieldset>
      {dirty && <p className="muted">Hay respuestas sin guardar.</p>}
    </form>
  );
}

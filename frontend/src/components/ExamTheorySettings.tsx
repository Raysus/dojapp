import TheoryInsights from './TheoryInsights';
import { useEffect, useState, type FormEvent } from "react";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
import { familyError } from "../services/family-operations.service";
import QuestionBankPanel from "./QuestionBankPanel";
import {
  getTheorySettings,
  saveTheoryQuestionnaire,
  setTheoryEnabled,
  type TheoryContent,
  type TheorySettings,
} from "../services/examTheory.service";
const newQuestion = () => ({
  id: crypto.randomUUID(),
  text: "",
  options: ["", "", "", ""],
  correctIndex: 0,
});
const emptyContent = (): TheoryContent => ({
  title: "Evaluación teórica",
  minimumPercent: 70,
  maxAttempts: 2,
  daysToComplete: 14,
  questions: [newQuestion()],
});
export function ExamTheorySettingsPanel({
  dojoId,
  canEdit = false,
}: {
  dojoId: string;
  canEdit?: boolean;
}) {
  return (
    <TheorySettingsContent key={dojoId} dojoId={dojoId} canEdit={canEdit} />
  );
}
function TheorySettingsContent({
  dojoId,
  canEdit,
}: {
  dojoId: string;
  canEdit: boolean;
}) {
  const online = useNetworkStatus();
  const [data, setData] = useState<TheorySettings | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [revision, setRevision] = useState(0),
    [gradeId, setGradeId] = useState("");
  useEffect(() => {
    let alive = true;
    if (online)
      getTheorySettings(dojoId)
        .then((r) => {
          if (alive) {
            setData(r);
            setGradeId((id) => id || r.grades[0]?.id || "");
            setError("");
          }
        })
        .catch((e) => {
          if (alive) setError(familyError(e));
        });
    return () => {
      alive = false;
    };
  }, [dojoId, online, revision]);
  const grade = data?.grades.find((g) => g.id === gradeId);
  const refresh = () => setRevision((v) => v + 1);
  return (
    <details className="card">
      <summary>Configurar evaluación teórica por grado</summary>
      <TheoryInsights dojoId={dojoId} />
      <div className="stack" style={{ marginTop: 16 }}>
        <p>
          Opcional para cada escuela. Crea preguntas por grado y decide dónde se
          exige aprobar teoría antes del ascenso. El examen práctico conserva su
          resultado separado.
        </p>
        <p className="muted">
          Los cambios se aplican a convocatorias nuevas. Las convocatorias ya
          enviadas conservan sus preguntas, plazo e intentos, aunque desactives
          esta opción.
        </p>
        {!online && (
          <p role="status">
            Necesitas conexión para configurar las evaluaciones.
          </p>
        )}
        {error && (
          <p role="alert" className="alert error">
            {error}{" "}
            <button
              className="button"
              type="button"
              disabled={!online || busy}
              onClick={refresh}
            >
              Actualizar
            </button>
          </p>
        )}
        {notice && <p role="status">{notice}</p>}
        {!data && online && !error && (
          <p role="status">Cargando configuración…</p>
        )}
        {data && (
          <>
            <label className="fieldLabel">
              <span>
                <input
                  type="checkbox"
                  checked={data.enabled}
                  disabled={!canEdit || busy || !online}
                  onChange={async (e) => {
                    const enabled = e.target.checked;
                    setBusy(true);
                    setError("");
                    setNotice("");
                    try {
                      await setTheoryEnabled(dojoId, enabled);
                      setData({ ...data, enabled });
                      setNotice(
                        enabled
                          ? "Teoría activada para nuevas convocatorias en los grados configurados."
                          : "Teoría desactivada para nuevas convocatorias.",
                      );
                    } catch (err) {
                      setError(familyError(err));
                    } finally {
                      setBusy(false);
                    }
                  }}
                />{" "}
                Activar teoría en esta escuela
              </span>
            </label>
            <label className="fieldLabel">
              Grado al que se postula
              <select
                className="input"
                value={gradeId}
                onChange={(e) => {
                  setGradeId(e.target.value);
                  setNotice("");
                }}
                disabled={busy || !online}
              >
                {data.grades.map((g) => (
                  <option value={g.id} key={g.id}>
                    {g.name}
                    {g.questionnaire?.required ? " · configurado" : ""}
                  </option>
                ))}
              </select>
            </label>
            {!data.grades.length && (
              <p>No hay grados disponibles para el estilo de esta escuela.</p>
            )}
            {grade && (
              <QuestionnaireEditor
                key={`${grade.id}-${grade.questionnaire?.version ?? 0}`}
                grade={grade}
                dojoId={dojoId}
                disabled={!online || busy || !canEdit}
                onSave={async (content, required) => {
                  setBusy(true);
                  setError("");
                  setNotice("");
                  try {
                    await saveTheoryQuestionnaire(dojoId, grade.id, {
                      content,
                      required,
                      expectedVersion: grade.questionnaire?.version ?? null,
                    });
                    setNotice(
                      "Nueva versión guardada. Se usará en las próximas convocatorias para este grado.",
                    );
                    refresh();
                  } catch (e) {
                    setError(familyError(e));
                  } finally {
                    setBusy(false);
                  }
                }}
              />
            )}
            {!canEdit && (
              <p className="muted">
                Solo el profesor puede cambiar las preguntas y los requisitos.
              </p>
            )}
          </>
        )}
      </div>
    </details>
  );
}
function QuestionnaireEditor({
  dojoId,
  grade,
  disabled,
  onSave,
}: {
  dojoId: string;
  grade: TheorySettings["grades"][number];
  disabled: boolean;
  onSave: (content: TheoryContent, required: boolean) => Promise<void>;
}) {
  const [content, setContent] = useState<TheoryContent>(
      grade.questionnaire?.content ?? emptyContent(),
    ),
    [required, setRequired] = useState(grade.questionnaire?.required ?? true),
    [dirty, setDirty] = useState(false);
  const update = (patch: Partial<TheoryContent>) => {
    setContent((c) => ({ ...c, ...patch }));
    setDirty(true);
  };
  const changeQuestion = (
    index: number,
    patch: Partial<TheoryContent["questions"][number]>,
  ) =>
    update({
      questions: content.questions.map((q, i) =>
        i === index ? { ...q, ...patch } : q,
      ),
    });
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    await onSave(content, required);
  };
  return (
    <form className="stack" onSubmit={submit}>
      <QuestionBankPanel
        dojoId={dojoId}
        gradeId={grade.id}
        questions={content.questions}
        disabled={disabled}
        onApply={(questions) => update({ questions })}
      />
      <p>
        {grade.questionnaire
          ? `Versión actual: ${grade.questionnaire.version}. Guardar crea una versión nueva.`
          : "Este grado todavía no tiene un cuestionario guardado."}
      </p>
      <fieldset
        disabled={disabled}
        className="stack"
        style={{ minWidth: 0, border: 0, padding: 0 }}
      >
        <label>
          <input
            type="checkbox"
            checked={required}
            onChange={(e) => {
              setRequired(e.target.checked);
              setDirty(true);
            }}
          />{" "}
          Exigir teoría al convocar a este grado
        </label>
        <label className="fieldLabel">
          Nombre del cuestionario
          <input
            className="input"
            required
            maxLength={150}
            value={content.title}
            onChange={(e) => update({ title: e.target.value })}
          />
        </label>
        <div className="formGrid">
          <label className="fieldLabel">
            Mínimo para aprobar (%)
            <input
              className="input"
              type="number"
              min={1}
              max={100}
              required
              value={content.minimumPercent}
              onChange={(e) =>
                update({ minimumPercent: Number(e.target.value) })
              }
            />
          </label>
          <label className="fieldLabel">
            Intentos permitidos
            <input
              className="input"
              type="number"
              min={1}
              max={10}
              required
              value={content.maxAttempts}
              onChange={(e) => update({ maxAttempts: Number(e.target.value) })}
            />
          </label>
          <label className="fieldLabel">
            Días para responder desde la convocatoria
            <input
              className="input"
              type="number"
              min={1}
              max={365}
              required
              value={content.daysToComplete}
              onChange={(e) =>
                update({ daysToComplete: Number(e.target.value) })
              }
            />
          </label>
        </div>
        <details className="stack"><summary>Variantes por alumno</summary><p>Las variantes se generan al convocar y se mantienen durante todos los intentos de esa convocatoria. Las evaluaciones anteriores conservan su versión.</p><label className="recordImport-confirm"><input type="checkbox" checked={content.randomizeQuestions??false} onChange={e=>update({randomizeQuestions:e.target.checked})}/><span>Mezclar el orden de las preguntas</span></label><label className="recordImport-confirm"><input type="checkbox" checked={content.randomizeOptions??false} onChange={e=>update({randomizeOptions:e.target.checked})}/><span>Mezclar las alternativas de cada pregunta</span></label><label className="fieldLabel">Preguntas por alumno<input className="input" type="number" min={1} max={content.questions.length} value={content.questionCount??content.questions.length} onChange={e=>update({questionCount:Number(e.target.value)})}/></label><p className="muted">Una cantidad menor selecciona preguntas al azar sin repetición. Guarda esta configuración para las próximas convocatorias.</p></details>
        {content.questions.map((q, i) => (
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
            <legend>Pregunta {i + 1}</legend>
            <label className="fieldLabel">
              Enunciado
              <textarea
                className="input"
                required
                maxLength={1000}
                value={q.text}
                rows={2}
                onChange={(e) => changeQuestion(i, { text: e.target.value })}
              />
            </label>
            <p className="muted">Marca una sola alternativa correcta.</p>
            {q.options.map((option, index) => (
              <label className="fieldLabel" key={index}>
                <span>
                  <input
                    type="radio"
                    name={`correct-${q.id}`}
                    checked={q.correctIndex === index}
                    onChange={() => changeQuestion(i, { correctIndex: index })}
                  />{" "}
                  Alternativa {index + 1}
                  {q.correctIndex === index ? " · correcta" : ""}
                </span>
                <input
                  className="input"
                  aria-label={`Pregunta ${i + 1}, alternativa ${index + 1}`}
                  required
                  maxLength={500}
                  value={option}
                  onChange={(e) =>
                    changeQuestion(i, {
                      options: q.options.map((o, n) =>
                        n === index ? e.target.value : o,
                      ),
                    })
                  }
                />
              </label>
            ))}
            <div className="row" style={{ flexWrap: "wrap" }}>
              <button
                className="button"
                type="button"
                disabled={q.options.length >= 6}
                onClick={() =>
                  changeQuestion(i, { options: [...q.options, ""] })
                }
              >
                Agregar alternativa
              </button>
              <button
                className="button"
                type="button"
                disabled={q.options.length <= 2}
                onClick={() =>
                  changeQuestion(i, {
                    options: q.options.slice(0, -1),
                    correctIndex: Math.min(
                      q.correctIndex,
                      q.options.length - 2,
                    ),
                  })
                }
              >
                Quitar última alternativa
              </button>
              <button
                className="button"
                type="button"
                disabled={content.questions.length <= 1}
                onClick={() =>
                  update({
                    questions: content.questions.filter((_, n) => n !== i),
                  })
                }
              >
                Eliminar pregunta {i + 1}
              </button>
            </div>
          </fieldset>
        ))}
        <div className="row" style={{ flexWrap: "wrap" }}>
          <button
            type="button"
            className="button"
            disabled={content.questions.length >= 100}
            onClick={() =>
              update({ questions: [...content.questions, newQuestion()] })
            }
          >
            Agregar pregunta
          </button>
          <button className="button primary" type="submit">
            Guardar cuestionario para {grade.name}
          </button>
        </div>
      </fieldset>
      {dirty && (
        <p className="muted">
          Hay cambios sin guardar. Guarda el cuestionario antes de cambiar de
          grado o salir.
        </p>
      )}
    </form>
  );
}

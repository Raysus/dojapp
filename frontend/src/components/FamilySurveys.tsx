import { useOperation } from "../hooks/useOperation";
import { useState, type FormEvent } from "react";
import { OperationStatus } from "./ContinuityTools";
import {
  familySurveysPath,
  surveyManagementPath,
  type FamilySurvey,
  type SurveyBoard,
  type SurveyQuestion,
  type SurveyResults,
} from "../services/surveys.service";
import { todayInChile } from "../utils/eventFormat";
import { AnnouncementPreferences } from "./AnnouncementChannels";
import type { SurveyNoticeReport } from "../services/surveys.service";

const day = (value: string | null) =>
  value
    ? value.slice(0, 10).split("-").reverse().join("/")
    : "Sin fecha límite";
const state = (survey: FamilySurvey) =>
  survey.status === "DRAFT"
    ? "Borrador"
    : survey.status === "ARCHIVED"
      ? "Archivada"
      : survey.acceptingResponses
        ? "Abierta"
        : "Cerrada";
type DraftQuestion = {
  title: string;
  type: "CHOICE" | "TEXT";
  required: boolean;
  options: { label: string }[];
};
type Draft = {
  title: string;
  description: string;
  closesOn: string;
  questions: DraftQuestion[];
  notifyOnPublish: boolean;
  reminderDaysBefore: number | null;
  noticeChannels: string[];
};
const newQuestion = (): DraftQuestion => ({
  title: "",
  type: "CHOICE",
  required: true,
  options: [{ label: "" }, { label: "" }],
});
const newDraft = (): Draft => ({
  title: "",
  description: "",
  closesOn: "",
  questions: [newQuestion()],
  notifyOnPublish: false,
  reminderDaysBefore: null,
  noticeChannels: [],
});

function SurveyPreview({
  title,
  description,
  questions,
}: {
  title: string;
  description: string;
  questions: (Pick<SurveyQuestion, "title" | "type" | "required"> & {
    options: { label: string }[];
  })[];
}) {
  return (
    <section className="card stack" aria-label="Vista previa de la encuesta">
      <h3>{title || "Título de la encuesta"}</h3>
      {description && (
        <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
          {description}
        </p>
      )}
      <ol className="stack">
        {questions.map((question, index) => (
          <li key={index}>
            <p>
              <strong>{question.title || "Pregunta sin título"}</strong>{" "}
              {question.required ? "(obligatoria)" : "(opcional)"}
            </p>
            {question.type === "CHOICE" ? (
              <ul>
                {question.options.map((option, optionIndex) => (
                  <li key={optionIndex}>
                    {option.label || "Alternativa sin texto"}
                  </li>
                ))}
              </ul>
            ) : (
              <p>Comentario opcional de hasta 500 caracteres.</p>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

function Results({ dojoId, surveyId }: { dojoId: string; surveyId: string }) {
  const r = useOperation<SurveyResults>(
    `${surveyManagementPath(dojoId)}/${surveyId}/results`,
  );
  return (
    <section className="card stack" aria-label="Resultados de la encuesta">
      <h3>Resultados</h3>
      <OperationStatus r={r} />
      {r.data && (
        <>
          <p>
            <strong>{r.data.responseCount}</strong> respuestas recibidas. Una
            por cuenta, aunque tenga varios hijos.
          </p>
          <p className="muted">{r.data.privacyNote}</p>
          {r.data.questions.map((question) => (
            <section className="stack" key={question.id}>
              <h4>{question.title}</h4>
              <p>{question.answeredCount} respuestas a esta pregunta.</p>
              {!question.visible ? (
                <p className="muted">
                  El detalle se mostrará al recibir al menos tres respuestas a
                  esta pregunta.
                </p>
              ) : question.type === "CHOICE" ? (
                <ul className="stack">
                  {question.options.map((option) => (
                    <li key={option.id}>
                      <span>
                        {option.label}: <strong>{option.count}</strong> (
                        {Math.round(
                          ((option.count ?? 0) * 100) / question.answeredCount,
                        )}{" "}
                        %)
                      </span>
                      <progress
                        aria-label={`${option.label}: ${option.count} respuestas`}
                        value={option.count ?? 0}
                        max={question.answeredCount}
                        style={{
                          display: "block",
                          width: "100%",
                          accentColor: "var(--primary)",
                        }}
                      />
                    </li>
                  ))}
                </ul>
              ) : (
                <>
                  <ul className="stack">
                    {question.comments.map((comment, index) => (
                      <li
                        key={index}
                        style={{
                          whiteSpace: "pre-wrap",
                          overflowWrap: "anywhere",
                        }}
                      >
                        {comment}
                      </li>
                    ))}
                  </ul>
                  {question.answeredCount > question.comments.length && (
                    <p>
                      Se muestran los primeros {question.comments.length}{" "}
                      comentarios.
                    </p>
                  )}
                </>
              )}
            </section>
          ))}
          <button type="button" className="button" onClick={r.refresh}>
            Actualizar resultados
          </button>
        </>
      )}
    </section>
  );
}

function SurveyNotices({
  dojoId,
  surveyId,
}: {
  dojoId: string;
  surveyId: string;
}) {
  const r = useOperation<SurveyNoticeReport>(
    `${surveyManagementPath(dojoId)}/${surveyId}/notices`,
  );
  const states: Record<string, string> = {
    PENDING: "En cola para reintento",
    SENDING: "En proceso",
    SENT: "Aceptado por el canal",
    SKIPPED: "Omitido por preferencias, respuesta o acceso",
    FAILED: "Fallido o sin confirmación",
  };
  return (
    <section className="stack" aria-label="Estado de avisos de encuesta">
      <h4>Estado de los avisos</h4>
      <OperationStatus r={r} />
      {r.data ? (
        <>
          <p>
            Los avisos solo se solicitan en los canales permitidos por cada
            cuenta. La aceptación del proveedor no acredita entrega ni lectura
            en el teléfono.
          </p>
          {!r.data.counts.length ? (
            <p>No hay avisos registrados para esta encuesta.</p>
          ) : (
            <ul className="content-list">
              {r.data.counts.map((row) => (
                <li key={`${row.kind}-${row.channel}-${row.status}`}>
                  {row.kind === "REMINDER" ? "Recordatorio" : "Publicación"} ·{" "}
                  {row.channel === "EMAIL" ? "Correo" : "Notificación"} ·{" "}
                  {states[row.status] ?? row.status}: {row.count}
                </li>
              ))}
            </ul>
          )}
          <button
            className="button secondary"
            type="button"
            disabled={r.busy || !r.online}
            onClick={r.refresh}
          >
            Actualizar estado de avisos
          </button>
        </>
      ) : null}
    </section>
  );
}

function SurveyManagerBody({ dojoId }: { dojoId: string }) {
  const base = surveyManagementPath(dojoId);
  const r = useOperation<SurveyBoard>(base);
  const [editor, setEditor] = useState<{
    id: string | null;
    version?: string;
    draft: Draft;
  } | null>(null);
  const [preview, setPreview] = useState(false);
  const [resultsId, setResultsId] = useState<string | null>(null);
  const [noticesId, setNoticesId] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{
    survey: FamilySurvey;
    action: "publish" | "close" | "archive";
  } | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const change = (patch: Partial<Draft>) =>
    setEditor(
      (previous) =>
        previous && { ...previous, draft: { ...previous.draft, ...patch } },
    );
  const changeQuestion = (index: number, patch: Partial<DraftQuestion>) => {
    if (editor)
      change({
        questions: editor.draft.questions.map((q, i) =>
          i === index ? { ...q, ...patch } : q,
        ),
      });
  };
  const edit = (survey: FamilySurvey) => {
    setEditor({
      id: survey.id,
      version: survey.updatedAt,
      draft: {
        title: survey.title,
        description: survey.description,
        closesOn: survey.closesOn?.slice(0, 10) ?? "",
        questions: survey.questions.map((q) => ({
          title: q.title,
          type: q.type,
          required: q.required,
          options: q.options.map((o) => ({ label: o.label })),
        })),
        notifyOnPublish: survey.notifyOnPublish ?? false,
        reminderDaysBefore: survey.reminderDaysBefore ?? null,
        noticeChannels: survey.noticeChannels ?? [],
      },
    });
    setPreview(false);
    setConfirmation(null);
    setResultsId(null);
  };
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editor) return;
    if (
      (editor.draft.notifyOnPublish ||
        editor.draft.reminderDaysBefore != null) &&
      !editor.draft.noticeChannels.length
    ) {
      r.setError(
        "Selecciona al menos un canal para los avisos de la encuesta.",
      );
      return;
    }
    if (
      await r.act(
        editor.id ? `${base}/${editor.id}` : base,
        {
          ...editor.draft,
          closesOn: editor.draft.closesOn || null,
          expectedUpdatedAt: editor.version,
        },
        editor.id ? "put" : "post",
      )
    ) {
      setEditor(null);
      setPreview(false);
    }
  };
  const transition = async () => {
    if (!confirmation) return;
    if (
      await r.act(`${base}/${confirmation.survey.id}/${confirmation.action}`, {
        expectedUpdatedAt: confirmation.survey.updatedAt,
      })
    ) {
      setConfirmation(null);
      setResultsId(null);
    }
  };
  return (
    <section className="stack" aria-label="Encuestas a las familias">
      <section className="card stack">
        <h2>Escucha a las familias</h2>
        <p>
          Consulta opiniones sobre horarios, clases o actividades. Cada encuesta
          admite hasta 5.000 respuestas. Las encuestas son voluntarias y
          responden los apoderados adultos y los alumnos adultos con acceso
          independiente.
        </p>
        <p className="muted">
          {r.data?.privacyNote ??
            "El sistema registra la cuenta para impedir duplicados. Los resultados se muestran agrupados y sin nombre desde tres respuestas por pregunta."}
        </p>
        <OperationStatus r={r} />
        <button
          type="button"
          className="button primary"
          disabled={r.busy || !r.online}
          onClick={() => {
            setEditor({ id: null, draft: newDraft() });
            setPreview(false);
            setConfirmation(null);
            setResultsId(null);
          }}
        >
          Crear encuesta
        </button>
      </section>
      {editor && (
        <form className="card stack" onSubmit={save}>
          <h3>{editor.id ? "Editar borrador" : "Nueva encuesta"}</h3>
          <p>
            Las preguntas, alternativas y fecha límite quedarán fijas cuando
            publiques. Podrás cerrar la encuesta antes del plazo.
          </p>
          <fieldset
            className="stack"
            disabled={r.busy || !r.online}
            style={{ minWidth: 0, padding: 0, border: 0 }}
          >
            <label className="stack">
              Título
              <input
                className="input"
                autoFocus
                required
                minLength={3}
                maxLength={160}
                value={editor.draft.title}
                onChange={(e) => change({ title: e.target.value })}
              />
            </label>
            <label className="stack">
              Descripción opcional
              <textarea
                className="input"
                maxLength={1500}
                rows={3}
                value={editor.draft.description}
                onChange={(e) => change({ description: e.target.value })}
              />
            </label>
            <label className="stack">
              Fecha límite opcional
              <input
                className="input"
                type="date"
                min={todayInChile()}
                value={editor.draft.closesOn}
                onChange={(e) =>
                  change({
                    closesOn: e.target.value,
                    ...(!e.target.value ? { reminderDaysBefore: null } : {}),
                  })
                }
              />
            </label>
            <p className="muted">
              Se aceptan respuestas hasta el final de ese día en Chile. Sin
              fecha, permanecerá abierta hasta que la cierres.
            </p>
            <details className="stack">
              <summary>
                Avisos de publicación y vencimiento (opcionales)
              </summary>
              <div className="stack" style={{ marginTop: 12 }}>
                <p>
                  Los avisos están desactivados al crear una encuesta. Se
                  respetan los canales elegidos por cada adulto en las
                  preferencias de esta escuela. No se envían a quienes ya
                  respondieron ni a familias sin vínculo vigente.
                </p>
                <label>
                  <input
                    type="checkbox"
                    checked={editor.draft.notifyOnPublish}
                    onChange={(event) =>
                      change({ notifyOnPublish: event.target.checked })
                    }
                  />{" "}
                  Avisar al publicar esta encuesta
                </label>
                <label className="fieldLabel">
                  Recordatorio antes del cierre
                  <select
                    className="input"
                    disabled={!editor.draft.closesOn}
                    value={editor.draft.reminderDaysBefore ?? ""}
                    onChange={(event) =>
                      change({
                        reminderDaysBefore: event.target.value
                          ? Number(event.target.value)
                          : null,
                      })
                    }
                  >
                    <option value="">Sin recordatorio</option>
                    <option value="1">1 día antes</option>
                    <option value="2">2 días antes</option>
                    <option value="3">3 días antes</option>
                    <option value="7">7 días antes</option>
                  </select>
                </label>
                {!editor.draft.closesOn ? (
                  <p className="muted">
                    Define una fecha límite para habilitar el recordatorio.
                  </p>
                ) : null}
                <fieldset className="stack">
                  <legend>Canales para los avisos seleccionados</legend>
                  {[
                    ["EMAIL", "Correo electrónico"],
                    ["PUSH", "Notificación de la app"],
                  ].map(([channel, label]) => (
                    <label key={channel}>
                      <input
                        type="checkbox"
                        checked={editor.draft.noticeChannels.includes(channel)}
                        onChange={(event) =>
                          change({
                            noticeChannels: event.target.checked
                              ? [...editor.draft.noticeChannels, channel]
                              : editor.draft.noticeChannels.filter(
                                  (value) => value !== channel,
                                ),
                          })
                        }
                      />{" "}
                      {label}
                    </label>
                  ))}
                </fieldset>
                <p className="muted">
                  El recordatorio se intenta una vez por cuenta y canal antes
                  del cierre. Los fallos temporales se reintentan; consulta su
                  estado después de publicar.
                </p>
              </div>
            </details>
            {editor.draft.questions.map((question, index) => (
              <section className="card stack" key={index}>
                <h4>Pregunta {index + 1}</h4>
                <label className="stack">
                  Pregunta
                  <input
                    className="input"
                    required
                    minLength={3}
                    maxLength={300}
                    value={question.title}
                    onChange={(e) =>
                      changeQuestion(index, { title: e.target.value })
                    }
                  />
                </label>
                <label className="stack">
                  Tipo
                  <select
                    className="input"
                    value={question.type}
                    onChange={(e) =>
                      changeQuestion(
                        index,
                        e.target.value === "TEXT"
                          ? { type: "TEXT", required: false, options: [] }
                          : {
                              type: "CHOICE",
                              required: true,
                              options: [{ label: "" }, { label: "" }],
                            },
                      )
                    }
                  >
                    <option value="CHOICE">Una alternativa</option>
                    <option value="TEXT">Comentario corto opcional</option>
                  </select>
                </label>
                {question.type === "CHOICE" && (
                  <>
                    <label>
                      <input
                        type="checkbox"
                        checked={question.required}
                        onChange={(e) =>
                          changeQuestion(index, { required: e.target.checked })
                        }
                      />{" "}
                      Pregunta obligatoria al responder
                    </label>
                    {question.options.map((option, optionIndex) => (
                      <div className="stack" key={optionIndex}>
                        <label className="stack">
                          Alternativa {optionIndex + 1}
                          <input
                            className="input"
                            required
                            maxLength={150}
                            value={option.label}
                            onChange={(e) =>
                              changeQuestion(index, {
                                options: question.options.map((o, i) =>
                                  i === optionIndex
                                    ? { label: e.target.value }
                                    : o,
                                ),
                              })
                            }
                          />
                        </label>
                        {question.options.length > 2 && (
                          <button
                            type="button"
                            className="button"
                            onClick={() =>
                              changeQuestion(index, {
                                options: question.options.filter(
                                  (_, i) => i !== optionIndex,
                                ),
                              })
                            }
                          >
                            Quitar alternativa {optionIndex + 1}
                          </button>
                        )}
                      </div>
                    ))}
                    {question.options.length < 10 && (
                      <button
                        type="button"
                        className="button"
                        onClick={() =>
                          changeQuestion(index, {
                            options: [...question.options, { label: "" }],
                          })
                        }
                      >
                        Agregar alternativa
                      </button>
                    )}
                  </>
                )}
                {editor.draft.questions.length > 1 && (
                  <button
                    type="button"
                    className="button"
                    onClick={() =>
                      change({
                        questions: editor.draft.questions.filter(
                          (_, i) => i !== index,
                        ),
                      })
                    }
                  >
                    Quitar pregunta {index + 1}
                  </button>
                )}
              </section>
            ))}
            {editor.draft.questions.length < 20 && (
              <button
                type="button"
                className="button"
                onClick={() =>
                  change({
                    questions: [...editor.draft.questions, newQuestion()],
                  })
                }
              >
                Agregar pregunta
              </button>
            )}
            <div className="row" style={{ flexWrap: "wrap" }}>
              <button
                type="button"
                className="button"
                onClick={() => setPreview(!preview)}
              >
                {preview ? "Ocultar vista previa" : "Vista previa"}
              </button>
              <button className="button primary" type="submit">
                Guardar borrador
              </button>
              <button
                className="button"
                type="button"
                onClick={() => setEditor(null)}
              >
                Cancelar
              </button>
            </div>
          </fieldset>
          {preview && <SurveyPreview {...editor.draft} />}
        </form>
      )}
      {confirmation && (
        <section
          className="card stack"
          role="region"
          aria-label="Confirmar cambio de encuesta"
        >
          <h3>
            {confirmation.action === "publish"
              ? "Publicar encuesta"
              : confirmation.action === "close"
                ? "Cerrar encuesta"
                : "Archivar encuesta"}
          </h3>
          <p>
            <strong>{confirmation.survey.title}</strong>
          </p>
          <p>
            {confirmation.action === "publish"
              ? "Los adultos vinculados a esta escuela podrán responder. Las preguntas, el plazo y los avisos quedarán fijos al publicar."
              : confirmation.action === "close"
                ? "Dejará de recibir respuestas. Conservarás los resultados y no se podrá reabrir."
                : "Se ocultará a las familias. Conservarás la encuesta y sus resultados en el archivo."}
          </p>
          {confirmation.action === "publish" ? (
            <p>
              {confirmation.survey.notifyOnPublish
                ? "Se solicitará un aviso de publicación en los canales configurados y permitidos por cada cuenta."
                : "No se enviará un aviso de publicación."}{" "}
              {confirmation.survey.reminderDaysBefore
                ? `Recordatorio configurado: ${confirmation.survey.reminderDaysBefore} día(s) antes del cierre, solo para quienes no hayan respondido.`
                : "Sin recordatorio de vencimiento."}
            </p>
          ) : null}
          {confirmation.action === "publish" && (
            <SurveyPreview {...confirmation.survey} />
          )}
          <div className="row" style={{ flexWrap: "wrap" }}>
            <button
              type="button"
              className="button primary"
              disabled={r.busy || !r.online}
              onClick={() => void transition()}
            >
              Confirmar
            </button>
            <button
              type="button"
              className="button"
              disabled={r.busy}
              onClick={() => setConfirmation(null)}
            >
              Cancelar
            </button>
          </div>
        </section>
      )}
      {r.data && (
        <section className="card stack">
          <h3>Encuestas de la escuela</h3>
          <label>
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
            />{" "}
            Mostrar archivadas
          </label>
          {showArchived && (r.data.archivedTotal ?? 0) > 100 && (
            <p className="muted">
              Se muestran las 100 encuestas archivadas más recientes de{" "}
              {r.data.archivedTotal}. Las anteriores se conservan en el registro
              de la escuela.
            </p>
          )}
          {!r.data.surveys.filter(
            (s) => showArchived || s.status !== "ARCHIVED",
          ).length && (
            <p>
              Todavía no hay encuestas. Crea una y revisa la vista previa antes
              de publicarla.
            </p>
          )}
          {r.data.surveys
            .filter((s) => showArchived || s.status !== "ARCHIVED")
            .map((survey) => (
              <article className="card stack" key={survey.id}>
                <h4 style={{ overflowWrap: "anywhere" }}>{survey.title}</h4>
                <p>
                  {state(survey)} · {survey.questions.length} preguntas ·{" "}
                  {survey.responseCount ?? 0} respuestas
                </p>
                <p>Plazo: {day(survey.closesOn)}</p>
                <p className="muted">
                  Aviso de publicación:{" "}
                  {survey.notifyOnPublish ? "activado" : "desactivado"} ·
                  Recordatorio:{" "}
                  {survey.reminderDaysBefore
                    ? `${survey.reminderDaysBefore} día(s) antes`
                    : "desactivado"}
                  .
                </p>
                <div className="row" style={{ flexWrap: "wrap" }}>
                  {survey.status === "DRAFT" && (
                    <>
                      <button
                        type="button"
                        className="button"
                        disabled={r.busy || !r.online}
                        onClick={() => edit(survey)}
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        className="button primary"
                        disabled={r.busy || !r.online}
                        onClick={() => {
                          setConfirmation({ survey, action: "publish" });
                          setEditor(null);
                        }}
                      >
                        Revisar y publicar
                      </button>
                    </>
                  )}
                  {survey.status === "PUBLISHED" && (
                    <button
                      type="button"
                      className="button"
                      disabled={r.busy || !r.online}
                      onClick={() =>
                        setConfirmation({ survey, action: "close" })
                      }
                    >
                      Cerrar encuesta
                    </button>
                  )}
                  {survey.status !== "DRAFT" && (
                    <button
                      type="button"
                      className="button"
                      onClick={() =>
                        setResultsId(resultsId === survey.id ? null : survey.id)
                      }
                    >
                      {resultsId === survey.id
                        ? "Ocultar resultados"
                        : "Ver resultados"}
                    </button>
                  )}
                  {survey.status !== "DRAFT" && (
                    <button
                      type="button"
                      className="button"
                      onClick={() =>
                        setNoticesId(noticesId === survey.id ? null : survey.id)
                      }
                    >
                      {noticesId === survey.id
                        ? "Ocultar estado de avisos"
                        : "Consultar avisos"}
                    </button>
                  )}
                  {survey.status !== "ARCHIVED" &&
                    !survey.acceptingResponses && (
                      <button
                        type="button"
                        className="button"
                        disabled={r.busy || !r.online}
                        onClick={() =>
                          setConfirmation({ survey, action: "archive" })
                        }
                      >
                        Archivar
                      </button>
                    )}
                </div>
                {resultsId === survey.id && (
                  <Results
                    key={survey.id}
                    dojoId={dojoId}
                    surveyId={survey.id}
                  />
                )}
                {noticesId === survey.id && (
                  <SurveyNotices
                    key={`notices-${survey.id}`}
                    dojoId={dojoId}
                    surveyId={survey.id}
                  />
                )}
              </article>
            ))}
        </section>
      )}
    </section>
  );
}

function FamilySurveysBody({ dojoId }: { dojoId: string }) {
  const base = familySurveysPath(dojoId);
  const r = useOperation<SurveyBoard>(base);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [review, setReview] = useState(false);
  const selected = r.data?.surveys.find((s) => s.id === selectedId);
  const start = (id: string) => {
    setSelectedId(id);
    setAnswers({});
    setReview(false);
  };
  const submit = async () => {
    if (!selected) return;
    const payload = selected.questions.flatMap((question) => {
      const value = answers[question.id]?.trim();
      return value
        ? [
            {
              questionId: question.id,
              ...(question.type === "CHOICE"
                ? { optionId: value }
                : { text: value }),
            },
          ]
        : [];
    });
    if (await r.act(`${base}/${selected.id}/responses`, { answers: payload })) {
      setSelectedId(null);
      setAnswers({});
      setReview(false);
    }
  };
  const reviewAnswers = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!Object.values(answers).some((answer) => answer.trim())) {
      r.setError("Contesta al menos una pregunta para enviar la encuesta.");
      return;
    }
    setReview(true);
  };
  return (
    <section className="card stack" aria-label="Encuestas de tu escuela">
      <h2>Tu opinión ayuda a mejorar</h2>
      <p>
        Responder es voluntario. Cada cuenta puede responder una vez por
        encuesta, aunque tenga varios hijos en la escuela.
      </p>
      <p className="muted">
        {r.data?.privacyNote ??
          "Las encuestas están disponibles para apoderados adultos y alumnos adultos con acceso independiente. Necesitas conexión para responder."}
      </p>
      {r.data?.eligible !== false ? (
        <AnnouncementPreferences dojoId={dojoId} />
      ) : null}
      <OperationStatus r={r} />
      {r.data && r.data.eligible !== false && !r.data.surveys.length && (
        <p>No hay encuestas disponibles por ahora.</p>
      )}
      {r.data?.surveys.map((survey) => (
        <article className="card stack" key={survey.id}>
          <h3 style={{ overflowWrap: "anywhere" }}>{survey.title}</h3>
          {survey.description && (
            <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
              {survey.description}
            </p>
          )}
          <p>
            {survey.submittedAt
              ? `Respuesta recibida el ${day(survey.submittedAt)}.`
              : survey.acceptingResponses
                ? `Disponible · ${survey.questions.length} preguntas`
                : "Esta encuesta ya no recibe respuestas."}
          </p>
          <p>Plazo: {day(survey.closesOn)}</p>
          {!survey.submittedAt &&
            survey.acceptingResponses &&
            selectedId !== survey.id && (
              <button
                type="button"
                className="button primary"
                disabled={r.busy || !r.online}
                onClick={() => start(survey.id)}
              >
                Responder encuesta
              </button>
            )}
          {selectedId === survey.id && !survey.submittedAt && (
            <form className="stack" onSubmit={reviewAnswers}>
              <fieldset
                className="stack"
                disabled={r.busy || !r.online}
                style={{ minWidth: 0, border: 0, padding: 0 }}
              >
                {!review ? (
                  <>
                    {survey.questions.map((question, index) => (
                      <fieldset
                        key={question.id}
                        className="stack"
                        style={{ minWidth: 0 }}
                      >
                        <legend
                          style={{ overflowWrap: "anywhere", maxWidth: "100%" }}
                        >
                          {index + 1}. {question.title}{" "}
                          {question.required ? "(obligatoria)" : "(opcional)"}
                        </legend>
                        {question.type === "CHOICE" ? (
                          <>
                            {question.options.map((option) => (
                              <label
                                key={option.id}
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: "0.5rem",
                                  minHeight: 44,
                                  overflowWrap: "anywhere",
                                }}
                              >
                                <input
                                  type="radio"
                                  name={`survey-${survey.id}-${question.id}`}
                                  value={option.id}
                                  required={question.required}
                                  checked={answers[question.id] === option.id}
                                  onChange={() =>
                                    setAnswers({
                                      ...answers,
                                      [question.id]: option.id,
                                    })
                                  }
                                />
                                {option.label}
                              </label>
                            ))}
                            {!question.required && (
                              <label
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: "0.5rem",
                                  minHeight: 44,
                                }}
                              >
                                <input
                                  type="radio"
                                  name={`survey-${survey.id}-${question.id}`}
                                  checked={!answers[question.id]}
                                  onChange={() =>
                                    setAnswers({
                                      ...answers,
                                      [question.id]: "",
                                    })
                                  }
                                />
                                Omitir esta pregunta
                              </label>
                            )}
                          </>
                        ) : (
                          <label className="stack">
                            Comentario opcional
                            <textarea
                              className="input"
                              rows={3}
                              maxLength={500}
                              value={answers[question.id] ?? ""}
                              onChange={(e) =>
                                setAnswers({
                                  ...answers,
                                  [question.id]: e.target.value,
                                })
                              }
                            />
                            <span className="muted">
                              {answers[question.id]?.length ?? 0}/500
                              caracteres. Evita datos personales o sensibles.
                            </span>
                          </label>
                        )}
                      </fieldset>
                    ))}
                    <p>Podrás revisar las respuestas antes de enviarlas.</p>
                    <button type="submit" className="button primary">
                      Revisar respuestas
                    </button>
                  </>
                ) : (
                  <section className="stack" aria-label="Revisa tus respuestas">
                    <h4>Revisa antes de enviar</h4>
                    <p>Una vez enviadas, las respuestas no se pueden editar.</p>
                    <ol className="stack">
                      {survey.questions.map((question) => (
                        <li key={question.id}>
                          <strong>{question.title}</strong>
                          <p
                            style={{
                              whiteSpace: "pre-wrap",
                              overflowWrap: "anywhere",
                            }}
                          >
                            {question.type === "CHOICE"
                              ? (question.options.find(
                                  (o) => o.id === answers[question.id],
                                )?.label ?? "Sin respuesta")
                              : answers[question.id]?.trim() || "Sin respuesta"}
                          </p>
                        </li>
                      ))}
                    </ol>
                    <div className="row" style={{ flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className="button"
                        onClick={() => setReview(false)}
                      >
                        Volver a editar
                      </button>
                      <button
                        type="button"
                        className="button primary"
                        disabled={!survey.acceptingResponses}
                        onClick={() => void submit()}
                      >
                        Enviar respuestas
                      </button>
                    </div>
                  </section>
                )}
                <button
                  type="button"
                  className="button"
                  onClick={() => {
                    setSelectedId(null);
                    setAnswers({});
                    setReview(false);
                  }}
                >
                  Cancelar
                </button>
              </fieldset>
            </form>
          )}
        </article>
      ))}
    </section>
  );
}

export function SurveyManager({ dojoId }: { dojoId: string }) {
  return <SurveyManagerBody key={dojoId} dojoId={dojoId} />;
}

export function FamilySurveys({ dojoId }: { dojoId: string }) {
  return <FamilySurveysBody key={dojoId} dojoId={dojoId} />;
}

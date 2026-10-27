import { useEffect, useState, type FormEvent } from "react";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
import { familyError } from "../services/family-operations.service";
import type { TheoryQuestion } from "../services/examTheory.service";
import {
  archiveBankQuestion,
  createBankQuestion,
  readQuestionBank,
  sampleQuestionBank,
  saveQuestionsToBank,
  updateBankQuestion,
  type BankQuestion,
} from "../services/questionBank.service";

const empty = () => ({
  text: "",
  options: ["", ""],
  correctIndex: 0,
  shared: false,
});

export default function QuestionBankPanel({
  dojoId,
  gradeId,
  questions,
  disabled,
  onApply,
}: {
  dojoId: string;
  gradeId: string;
  questions: TheoryQuestion[];
  disabled: boolean;
  onApply: (questions: TheoryQuestion[]) => void;
}) {
  const online = useNetworkStatus();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<BankQuestion[] | null>(null);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [count, setCount] = useState(5);
  const [editing, setEditing] = useState<BankQuestion | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(empty);
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const filtered =
    rows?.filter((row) =>
      row.text
        .toLocaleLowerCase("es")
        .includes(search.trim().toLocaleLowerCase("es")),
    ) ?? [];
  const locked = busy || disabled || !online;
  useEffect(() => {
    let live = true;
    if (open && online)
      readQuestionBank(dojoId, gradeId)
        .then((data) => {
          if (live) {
            setRows(data.questions);
            setError("");
          }
        })
        .catch((e) => {
          if (live) setError(familyError(e));
        });
    return () => {
      live = false;
    };
  }, [dojoId, gradeId, open, online, revision]);
  const run = async (action: () => Promise<void>) => {
    if (locked) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (e) {
      setError(familyError(e));
    } finally {
      setBusy(false);
    }
  };
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!form.text.trim() || form.options.some((option) => !option.trim())) {
      setError(
        "Completa la pregunta y todas sus alternativas antes de guardar.",
      );
      return;
    }
    void run(async () => {
      const payload = {
        text: form.text,
        options: form.options,
        correctIndex: form.correctIndex,
        gradeId: form.shared ? null : gradeId,
      };
      if (editing)
        await updateBankQuestion(dojoId, editing.id, payload, editing.version);
      else await createBankQuestion(dojoId, payload);
      setShowForm(false);
      setEditing(null);
      setForm(empty());
      setRevision((value) => value + 1);
      setNotice(
        "Pregunta guardada en el banco. Los cuestionarios y convocatorias anteriores no se modifican.",
      );
    });
  };
  const apply = (items: TheoryQuestion[]) => {
    if (
      questions.some((question) => question.text.trim()) &&
      !window.confirm(
        "¿Reemplazar las preguntas del borrador por esta selección? El cuestionario guardado no cambia hasta que guardes una versión nueva.",
      )
    )
      return;
    onApply(items);
    setNotice(
      "Preguntas copiadas al borrador. Revisa el cuestionario y guarda una nueva versión para utilizarlo.",
    );
  };
  return (
    <details
      className="card stack"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>Banco de preguntas y selección aleatoria</summary>
      {open ? (
        <div className="stack" style={{ marginTop: 16 }}>
          <p>
            Reutiliza preguntas del grado seleccionado y preguntas comunes a
            todos los grados. La clave de respuestas es privada del equipo
            docente.
          </p>
          <p className="muted">
            Copiar o generar una selección solo cambia este borrador. Las
            convocatorias existentes conservan su evaluación.
          </p>
          {!online ? (
            <p role="status">
              Necesitas conexión para consultar y administrar el banco.
            </p>
          ) : null}
          {error ? (
            <p role="alert" className="alert error">
              {error}
            </p>
          ) : null}
          {notice ? <p role="status">{notice}</p> : null}
          {!rows && online && !error ? (
            <p>Cargando banco de preguntas…</p>
          ) : null}
          <div className="actionBar">
            <button
              className="button secondary"
              type="button"
              disabled={busy || !online}
              onClick={() => {
                if (
                  showForm &&
                  !window.confirm(
                    "¿Descartar la edición y actualizar el banco?",
                  )
                )
                  return;
                setShowForm(false);
                setEditing(null);
                setForm(empty());
                setRows(null);
                setSelected([]);
                setRevision((value) => value + 1);
              }}
            >
              Actualizar banco
            </button>
            <button
              className="button secondary"
              type="button"
              disabled={locked}
              onClick={() => {
                setEditing(null);
                setForm(empty());
                setShowForm(true);
                setError("");
              }}
            >
              Agregar pregunta al banco
            </button>
            <button
              className="button secondary"
              type="button"
              disabled={locked || !questions.length}
              onClick={() =>
                void run(async () => {
                  const saved = await saveQuestionsToBank(
                    dojoId,
                    gradeId,
                    questions,
                  );
                  setRevision((value) => value + 1);
                  setNotice(
                    `${saved.added} preguntas agregadas al banco; ${saved.skipped} ya estaban registradas.`,
                  );
                })
              }
            >
              Guardar preguntas del borrador en el banco
            </button>
          </div>
          {showForm ? (
            <section
              className="stack"
              aria-label="Editor de pregunta del banco"
            >
              <h4>
                {editing
                  ? "Editar pregunta del banco"
                  : "Nueva pregunta del banco"}
              </h4>
              <fieldset
                className="stack"
                disabled={locked}
                style={{ border: 0, padding: 0, minWidth: 0 }}
              >
                <label className="fieldLabel">
                  Texto de la pregunta
                  <input
                    className="input"
                    maxLength={1000}
                    value={form.text}
                    onChange={(event) =>
                      setForm((previous) => ({
                        ...previous,
                        text: event.target.value,
                      }))
                    }
                  />
                </label>
                {form.options.map((option, index) => (
                  <label className="fieldLabel" key={index}>
                    Opción {index + 1}
                    <input
                      className="input"
                      maxLength={500}
                      value={option}
                      onChange={(event) =>
                        setForm((previous) => ({
                          ...previous,
                          options: previous.options.map((text, position) =>
                            position === index ? event.target.value : text,
                          ),
                        }))
                      }
                    />
                  </label>
                ))}
                <div className="actionBar">
                  <button
                    className="button ghost small"
                    type="button"
                    disabled={form.options.length >= 6}
                    onClick={() =>
                      setForm((previous) => ({
                        ...previous,
                        options: [...previous.options, ""],
                      }))
                    }
                  >
                    Agregar opción
                  </button>
                  <button
                    className="button ghost small"
                    type="button"
                    disabled={form.options.length <= 2}
                    onClick={() =>
                      setForm((previous) => ({
                        ...previous,
                        options: previous.options.slice(0, -1),
                        correctIndex: Math.min(
                          previous.correctIndex,
                          previous.options.length - 2,
                        ),
                      }))
                    }
                  >
                    Quitar última opción
                  </button>
                </div>
                <label className="fieldLabel">
                  Respuesta correcta
                  <select
                    className="input"
                    value={form.correctIndex}
                    onChange={(event) =>
                      setForm((previous) => ({
                        ...previous,
                        correctIndex: Number(event.target.value),
                      }))
                    }
                  >
                    {form.options.map((_, index) => (
                      <option key={index} value={index}>
                        Opción {index + 1}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={form.shared}
                    onChange={(event) =>
                      setForm((previous) => ({
                        ...previous,
                        shared: event.target.checked,
                      }))
                    }
                  />{" "}
                  Disponible para todos los grados de esta escuela
                </label>
                <div className="actionBar">
                  <button className="button" type="button" onClick={save}>
                    Guardar pregunta del banco
                  </button>
                  <button
                    className="button ghost"
                    type="button"
                    onClick={() => {
                      setShowForm(false);
                      setEditing(null);
                      setForm(empty());
                    }}
                  >
                    Cancelar edición de pregunta
                  </button>
                </div>
              </fieldset>
            </section>
          ) : null}
          {rows ? (
            <>
              <p>{rows.length} preguntas disponibles para este grado.</p>
              <label className="fieldLabel">
                Cantidad para la selección aleatoria
                <input
                  className="input"
                  type="number"
                  min={1}
                  max={100}
                  value={count}
                  disabled={locked}
                  onChange={(event) => setCount(Number(event.target.value))}
                />
              </label>
              <button
                className="button secondary"
                type="button"
                disabled={locked || !rows.length}
                onClick={() =>
                  void run(async () => {
                    const sample = await sampleQuestionBank(
                      dojoId,
                      gradeId,
                      count,
                    );
                    apply(sample.questions);
                  })
                }
              >
                Generar selección aleatoria para este grado
              </button>
              <label className="fieldLabel">
                Buscar pregunta
                <input
                  className="input"
                  type="search"
                  maxLength={1000}
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(0);
                  }}
                />
              </label>
              <ul className="content-list">
                {filtered.slice(page * 20, (page + 1) * 20).map((row) => (
                  <li key={row.id}>
                    <label>
                      <input
                        type="checkbox"
                        disabled={locked}
                        checked={selected.includes(row.id)}
                        onChange={(event) =>
                          setSelected((previous) =>
                            event.target.checked
                              ? [...previous, row.id]
                              : previous.filter((id) => id !== row.id),
                          )
                        }
                      />{" "}
                      <strong>{row.text}</strong>
                    </label>
                    <p className="muted">
                      {row.gradeId
                        ? "Pregunta del grado"
                        : "Común a todos los grados"}
                    </p>
                    <details>
                      <summary>Consultar alternativas y respuesta</summary>
                      <ol>
                        {row.options.map((option, index) => (
                          <li key={index}>
                            {option}
                            {index === row.correctIndex ? " · Correcta" : ""}
                          </li>
                        ))}
                      </ol>
                    </details>
                    <div className="actionBar">
                      <button
                        className="button ghost small"
                        type="button"
                        disabled={locked}
                        onClick={() => {
                          setEditing(row);
                          setForm({
                            text: row.text,
                            options: [...row.options],
                            correctIndex: row.correctIndex,
                            shared: !row.gradeId,
                          });
                          setShowForm(true);
                          setError("");
                        }}
                      >
                        Editar pregunta
                      </button>
                      <button
                        className="button ghost small"
                        type="button"
                        disabled={locked}
                        onClick={() => {
                          if (
                            window.confirm(
                              "¿Archivar esta pregunta? Se conservará en los cuestionarios y convocatorias que ya la utilizan.",
                            )
                          )
                            void run(async () => {
                              await archiveBankQuestion(
                                dojoId,
                                row.id,
                                row.version,
                              );
                              setSelected((previous) =>
                                previous.filter((id) => id !== row.id),
                              );
                              setRevision((value) => value + 1);
                              setNotice(
                                "Pregunta archivada. Los cuestionarios anteriores se conservan.",
                              );
                            });
                        }}
                      >
                        Archivar pregunta
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
              {!filtered.length ? (
                <p>No hay preguntas que coincidan con la búsqueda.</p>
              ) : (
                <p>
                  Mostrando {page * 20 + 1}–
                  {Math.min((page + 1) * 20, filtered.length)} de{" "}
                  {filtered.length} preguntas.
                </p>
              )}
              <div className="actionBar">
                <button
                  className="button ghost small"
                  type="button"
                  disabled={busy || page === 0}
                  onClick={() => setPage((value) => value - 1)}
                >
                  Preguntas anteriores
                </button>
                <button
                  className="button ghost small"
                  type="button"
                  disabled={busy || (page + 1) * 20 >= filtered.length}
                  onClick={() => setPage((value) => value + 1)}
                >
                  Preguntas siguientes
                </button>
              </div>
              <button
                className="button secondary"
                type="button"
                disabled={
                  locked || selected.length === 0 || selected.length > 100
                }
                onClick={() =>
                  apply(
                    rows
                      .filter((row) => selected.includes(row.id))
                      .map((row) => ({
                        id: crypto.randomUUID(),
                        text: row.text,
                        options: [...row.options],
                        correctIndex: row.correctIndex,
                      })),
                  )
                }
              >
                Copiar selección al borrador ({selected.length})
              </button>
            </>
          ) : null}
        </div>
      ) : null}
    </details>
  );
}

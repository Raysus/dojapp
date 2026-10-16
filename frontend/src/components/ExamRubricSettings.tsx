import { useEffect, useState } from "react";
import { getDojoGrades } from "../services/dojos.service";
import { getExamRubrics, saveExamRubric } from "../services/professor.service";
import { RUBRIC_PARTS, type ExamRubric } from "../platform/examRubric";
import { apiErrorMessage } from "../utils/apiError";
const initial = (): ExamRubric => ({
  title: "Pauta de examen",
  passingScore: 4,
  parts: RUBRIC_PARTS.map((p) => ({
    key: p.key,
    weight: 25,
    minimum: 1,
    guidance: "",
  })),
});
export default function ExamRubricSettings({ dojoId }: { dojoId: string }) {
  const [grades, setGrades] = useState<Array<{ id: string; name: string }>>([]);
  const [rubrics, setRubrics] = useState<Record<string, ExamRubric>>({});
  const [gradeId, setGradeId] = useState("");
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let alive = true;
    void Promise.all([getDojoGrades(dojoId), getExamRubrics(dojoId)])
      .then(([g, r]) => {
        if (alive) {
          setGrades(g);
          setRubrics(r);
        }
      })
      .catch(() => {
        if (alive)
          setMessage("No se pudieron cargar las pautas. Necesitas conexión.");
      });
    return () => {
      alive = false;
    };
  }, [dojoId]);
  return (
    <details className="card">
      <summary>Configurar pautas por grado</summary>
      <div className="stack" style={{ marginTop: 12 }}>
        <p>
          La pauta se copia al convocar. Los cambios se aplican a convocatorias
          nuevas; las existentes conservan su pauta. Para un examen ya
          convocado, vuelve a convocarlo y descarga nuevamente su lista.
        </p>
        <label>
          Grado objetivo
          <select
            className="input"
            value={gradeId}
            disabled={busy}
            onChange={(e) => {
              setGradeId(e.target.value);
              setValue(rubrics[e.target.value] ?? initial());
              setMessage("");
            }}
          >
            <option value="">Selecciona un grado</option>
            {grades.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
        {gradeId ? (
          <>
            <label>
              Nombre de la pauta
              <input
                className="input"
                maxLength={100}
                value={value.title}
                disabled={busy}
                onChange={(e) => setValue({ ...value, title: e.target.value })}
              />
            </label>
            <label>
              Nota final mínima
              <input
                className="input"
                type="number"
                min={1}
                max={7}
                step={0.1}
                value={value.passingScore}
                disabled={busy}
                onChange={(e) =>
                  setValue({ ...value, passingScore: Number(e.target.value) })
                }
              />
            </label>
            {RUBRIC_PARTS.map((part) => {
              const p = value.parts.find((v) => v.key === part.key);
              return (
                <fieldset key={part.key} disabled={busy}>
                  <legend>{part.label}</legend>
                  <label>
                    <input
                      type="checkbox"
                      checked={!!p}
                      onChange={(e) =>
                        setValue({
                          ...value,
                          parts: e.target.checked
                            ? [
                                ...value.parts,
                                {
                                  key: part.key,
                                  weight: 25,
                                  minimum: 1,
                                  guidance: "",
                                },
                              ]
                            : value.parts.filter((v) => v.key !== part.key),
                        })
                      }
                    />{" "}
                    Evaluar este criterio
                  </label>
                  {p ? (
                    <div className="stack">
                      <label>
                        Ponderación (%)
                        <input
                          className="input"
                          type="number"
                          min={1}
                          max={100}
                          value={p.weight}
                          onChange={(e) =>
                            setValue({
                              ...value,
                              parts: value.parts.map((v) =>
                                v.key === part.key
                                  ? { ...v, weight: Number(e.target.value) }
                                  : v,
                              ),
                            })
                          }
                        />
                      </label>
                      <label>
                        Nota mínima del criterio
                        <input
                          className="input"
                          type="number"
                          min={1}
                          max={7}
                          step={0.1}
                          value={p.minimum}
                          onChange={(e) =>
                            setValue({
                              ...value,
                              parts: value.parts.map((v) =>
                                v.key === part.key
                                  ? { ...v, minimum: Number(e.target.value) }
                                  : v,
                              ),
                            })
                          }
                        />
                      </label>
                      <label>
                        Qué evaluar
                        <textarea
                          className="input"
                          maxLength={500}
                          value={p.guidance}
                          onChange={(e) =>
                            setValue({
                              ...value,
                              parts: value.parts.map((v) =>
                                v.key === part.key
                                  ? { ...v, guidance: e.target.value }
                                  : v,
                              ),
                            })
                          }
                        />
                      </label>
                    </div>
                  ) : null}
                </fieldset>
              );
            })}
            <p>
              Ponderación total:{" "}
              {value.parts.reduce((sum, p) => sum + p.weight, 0)}%. Debe sumar
              100%.
            </p>
            <button
              type="button"
              className="button"
              disabled={
                busy ||
                !value.title.trim() ||
                !value.parts.length ||
                Math.abs(
                  value.parts.reduce((sum, p) => sum + p.weight, 0) - 100,
                ) > 0.001
              }
              onClick={() => {
                setBusy(true);
                setMessage("");
                void saveExamRubric(dojoId, gradeId, value)
                  .then(() => {
                    setRubrics((prev) => ({ ...prev, [gradeId]: value }));
                    setMessage(
                      "Pauta guardada para las próximas convocatorias.",
                    );
                  })
                  .catch((e) =>
                    setMessage(
                      apiErrorMessage(e) ?? "No se pudo guardar la pauta.",
                    ),
                  )
                  .finally(() => setBusy(false));
              }}
            >
              {busy ? "Guardando…" : "Guardar pauta"}
            </button>
          </>
        ) : null}
        {message ? <p role="status">{message}</p> : null}
      </div>
    </details>
  );
}

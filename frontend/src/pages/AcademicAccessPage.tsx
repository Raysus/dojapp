import { useEffect, useRef, useState } from "react";
import { api } from "../api/axios";
import PageHeader from "../components/ui/PageHeader";
import LoadingCard from "../components/ui/LoadingCard";
import ExamRubricForm from "../components/ExamRubricForm";
import {
  emptyRubric,
  rubricToEvaluation,
  type RubricDraft,
} from "../platform/examRubric";
import type {
  ExamBoardPending,
  ExamResult,
} from "../services/professor.service";
import { apiErrorMessage } from "../utils/apiError";

type School = {
  id: string;
  name: string;
  organization: { name: string } | null;
  style: { name: string };
};
type AcademicCall = Omit<ExamBoardPending, "email" | "notes"> & {
  canResolve?: boolean;
};
type Board = {
  key: string;
  permissions: Record<string, boolean>;
  rows: AcademicCall[];
  error?: string;
};
const resultLabels: Record<ExamResult, string> = {
  PASSED: "Aprobar",
  FAILED: "No aprobó",
  DEFERRED: "Aplazar",
};

export default function AcademicAccessPage() {
  const [schools, setSchools] = useState<School[]>([]);
  const [directoryLoading, setDirectoryLoading] = useState(true);
  const [directoryError, setDirectoryError] = useState("");
  const [dojo, setDojo] = useState("");
  const [revision, setRevision] = useState(0);
  const [board, setBoard] = useState<Board | null>(null);
  const [drafts, setDrafts] = useState<Record<string, RubricDraft>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const requestIds = useRef<Record<string, string>>({});
  const submitting = useRef(false);
  const key = `${dojo}:${revision}`;
  const current = board?.key === key ? board : null;

  useEffect(() => {
    let active = true;
    void api
      .get<School[]>("/authorization/directory")
      .then((response) => {
        if (active) setSchools(response.data);
      })
      .catch((error) => {
        if (active)
          setDirectoryError(
            apiErrorMessage(error) ||
              "No se pudo consultar el directorio académico."
          );
      })
      .finally(() => {
        if (active) setDirectoryLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!dojo) return;
    let active = true;
    const load = async () => {
      const checks = await api.get<{ permissions: Record<string, boolean> }>(
        `/authorization/dojos/${dojo}/checks`
      );
      if (!active) return;
      const result = checks.data.permissions["exam.board.read"]
        ? await api.get<{ pending: AcademicCall[] }>(
            `/authorization/dojos/${dojo}/exam-board`
          )
        : null;
      if (active)
        setBoard({
          key,
          permissions: checks.data.permissions,
          rows: result?.data.pending ?? [],
        });
    };
    void load().catch((error) => {
      if (active)
        setBoard({
          key,
          permissions: {},
          rows: [],
          error:
            apiErrorMessage(error) || "No se pudo consultar la mesa de examen.",
        });
    });
    return () => {
      active = false;
    };
  }, [dojo, key]);

  async function resolve(row: AcademicCall, result: ExamResult) {
    if (
      submitting.current ||
      !(row.canResolve ?? current?.permissions["exam.result.write"])
    )
      return;
    setActionError("");
    setNotice("");
    const value = rubricToEvaluation(drafts[row.id] || emptyRubric());
    if (!value.ok) {
      setActionError(value.error);
      return;
    }
    const decision =
      result === "PASSED"
        ? "la aprobación"
        : result === "FAILED"
        ? "la reprobación"
        : "el aplazamiento";
    if (!window.confirm(`¿Confirmar ${decision} de ${row.name}?`)) return;
    const requestKey = `${dojo}:${row.id}:${
      row.updatedAt
    }:${result}:${JSON.stringify(value)}`;
    requestIds.current[requestKey] ??= crypto.randomUUID();
    submitting.current = true;
    setBusy(true);
    try {
      await api.post(
        `/authorization/dojos/${dojo}/students/${row.studentId}/exam-result`,
        {
          result,
          callId: row.id,
          expectedUpdatedAt: row.updatedAt,
          requestId: requestIds.current[requestKey],
          scores: value.scores,
          notes: value.notes,
        }
      );
      setNotice(`Resultado de ${row.name} registrado correctamente.`);
      setRevision((previous) => previous + 1);
    } catch (error) {
      setActionError(
        apiErrorMessage(error) ||
          "No se pudo confirmar el resultado. Actualiza la mesa antes de reintentar."
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <PageHeader
        title="Espacio académico"
        subtitle="Consulta las escuelas y los exámenes incluidos en tus permisos."
        back={{ to: "/funciones", label: "Mis funciones" }}
      />
      <p>
        Estos permisos académicos no conceden acceso a finanzas, documentos ni
        gestión privada de las escuelas.
      </p>
      {directoryLoading && (
        <LoadingCard message="Cargando escuelas autorizadas…" />
      )}
      {directoryError && (
        <p className="alert error" role="alert">
          {directoryError}
        </p>
      )}
      {!directoryLoading && !directoryError && schools.length === 0 && (
        <p>
          No tienes escuelas disponibles mediante una función docente o una
          asignación académica vigente.
        </p>
      )}
      {schools.length > 0 && (
        <section className="card stack">
          <label className="fieldLabel">
            Escuela
            <select
              className="input"
              value={dojo}
              disabled={busy}
              onChange={(event) => {
                setDojo(event.target.value);
                setRevision(0);
                setDrafts({});
                setNotice("");
                setActionError("");
              }}
            >
              <option value="">Selecciona una escuela</option>
              {schools.map((school) => (
                <option key={school.id} value={school.id}>
                  {school.name} ·{" "}
                  {school.organization?.name || school.style.name}
                </option>
              ))}
            </select>
          </label>
          {dojo && (
            <button
              className="button secondary"
              disabled={busy || !current}
              onClick={() => {
                setActionError("");
                setNotice("");
                setRevision((previous) => previous + 1);
              }}
            >
              Actualizar mesa
            </button>
          )}
        </section>
      )}
      {notice && (
        <p className="alert success" role="status">
          {notice}
        </p>
      )}
      {actionError && (
        <p className="alert error" role="alert">
          {actionError}
        </p>
      )}
      {dojo && !current && (
        <LoadingCard message="Consultando permisos y convocatorias…" />
      )}
      {current?.error && (
        <p className="alert error" role="alert">
          {current.error}
        </p>
      )}
      {current && !current.error && !current.permissions["exam.board.read"] && (
        <p>
          Tu permiso permite consultar el directorio de esta escuela, pero no su
          mesa de examen.
        </p>
      )}
      {current?.permissions["exam.board.read"] && current.rows.length === 0 && (
        <p>No hay convocatorias pendientes en esta escuela.</p>
      )}
      {current?.rows.map((row) => (
        <section className="card stack" key={row.id}>
          <h2>{row.name}</h2>
          <p>
            {row.currentGrade?.name || "Sin grado"} →{" "}
            {row.targetGrade?.name || "Siguiente grado"}
          </p>
          {row.theory?.required && (
            <p>
              Evaluación teórica: {row.theory.passed ? "aprobada" : "pendiente"}
              .
            </p>
          )}
          {row.canResolve ?? current.permissions["exam.result.write"] ? (
            <>
              <ExamRubricForm
                idPrefix={`academic-${row.id}`}
                value={drafts[row.id] || emptyRubric()}
                rubric={row.rubric}
                disabled={busy}
                onChange={(value) =>
                  setDrafts((previous) => ({ ...previous, [row.id]: value }))
                }
              />
              <div className="actionBar">
                {(["PASSED", "FAILED", "DEFERRED"] as const).map((result) => (
                  <button
                    key={result}
                    className="button secondary"
                    disabled={busy}
                    onClick={() => void resolve(row, result)}
                  >
                    {resultLabels[result]}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p>
              Acceso de observación. No tienes permiso para registrar
              resultados.
            </p>
          )}
        </section>
      ))}
    </div>
  );
}

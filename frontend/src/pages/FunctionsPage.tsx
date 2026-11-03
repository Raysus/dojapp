import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import PageHeader from "../components/ui/PageHeader";
import {
  functionLabels,
  getMyFunctions,
  type MyFunctions,
} from "../services/schoolFunctions.service";
import { apiErrorMessage } from "../utils/apiError";
export default function FunctionsPage() {
  const [data, setData] = useState<MyFunctions | null>(null),
    [error, setError] = useState(""),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    let live = true;
    getMyFunctions()
      .then((result) => {
        if (live) {
          setData(result);
          setError("");
        }
      })
      .catch((e) => {
        if (live)
          setError(
            apiErrorMessage(e) ?? "No se pudieron consultar las funciones."
          );
      });
    return () => {
      live = false;
    };
  }, [retry]);
  return (
    <div className="stack">
      <PageHeader
        title="Mis funciones"
        subtitle="Una misma cuenta puede tener funciones distintas en cada escuela, sin cambiar sus vínculos familiares."
        back={{ to: "/account", label: "Mi cuenta" }}
      />
      <Link className="button secondary" to="/academico">
        Abrir espacio académico
      </Link>
      <Link className="button secondary" to="/gestion-delegada">
        Abrir gestión delegada por permisos
      </Link>
      {error ? (
        <p role="alert" className="alert error">
          {error}
        </p>
      ) : null}
      <button
        className="button ghost"
        type="button"
        onClick={() => setRetry((n) => n + 1)}
      >
        Actualizar funciones
      </button>
      {data?.requiresAgreement &&
      (data.assignments.length || data.academicAssignments) ? (
        <section className="card stack">
          <h2>Acuerdo de gestión</h2>
          <p>
            Antes de utilizar una función asignada, revisa y acepta el acuerdo
            con la escuela.
          </p>
          <Link className="button" to="/acuerdo-dojo">
            Revisar acuerdo
          </Link>
        </section>
      ) : null}
      {(data?.academicAssignments ?? 0) > 0 && (
        <section className="card stack">
          <h2>Permisos adicionales</h2>
          <p>
            Tienes {data!.academicAssignments} asignaciones vigentes. Usa el
            espacio académico o la gestión delegada según las acciones
            autorizadas.
          </p>
        </section>
      )}
      {data ? (
        data.assignments.length ? (
          data.assignments.map((row, i) => (
            <section
              className="card stack"
              key={row.id ?? `${row.dojo.id}-${i}`}
            >
              <h2>{row.dojo.name}</h2>
              <p>
                <strong>{functionLabels[row.kind]}</strong>
                {row.endDate ? ` · Hasta ${row.endDate}` : ""}
              </p>
              {row.kind === "TOURNAMENT_JUDGE" ? (
                <>
                  <p>
                    {row.tournament?.title} ·{" "}
                    {row.tatami
                      ? `Tatami ${row.tatami}`
                      : "Todos los tatamis del torneo"}
                  </p>
                  {row.tournament ? (
                    <Link
                      className="button"
                      to={`/funciones/escuelas/${row.dojo.id}/torneos/${row.tournament.id}`}
                    >
                      Abrir mesa de arbitraje
                    </Link>
                  ) : null}
                </>
              ) : (
                <div className="actionBar">
                  <Link
                    className="button secondary"
                    to={`/dojos/${row.dojo.id}/reportes`}
                  >
                    Reportes y continuidad
                  </Link>
                  <Link
                    className="button ghost"
                    to={`/funciones/escuelas/${row.dojo.id}/revision`}
                  >
                    Revisión de caja y actividad
                  </Link>
                  {row.kind !== "AUDITOR" ? (
                    <Link
                      className="button ghost"
                      to={`/funciones/escuelas/${row.dojo.id}/calendario`}
                    >
                      Calendario y equipo
                    </Link>
                  ) : null}
                  {["OWNER", "COORDINATOR"].includes(row.kind) ? (
                    <Link
                      className="button ghost"
                      to={`/dojos/${row.dojo.id}/funciones`}
                    >
                      Funciones de la escuela
                    </Link>
                  ) : null}
                  {["OWNER", "TEACHING"].includes(row.kind) ? (
                    <Link to={`/professor/dojos/${row.dojo.id}`}>
                      Panel de la escuela
                    </Link>
                  ) : null}
                </div>
              )}
            </section>
          ))
        ) : (
          <p className="card">
            No tienes funciones de coordinación, auditoría o arbitraje
            asignadas. El responsable de una escuela puede asignarte
            coordinación, auditoría o arbitraje mediante tu correo verificado.
          </p>
        )
      ) : !error ? (
        <p>Cargando funciones…</p>
      ) : null}
    </div>
  );
}

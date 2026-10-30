import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  getSchoolSetup,
  type SchoolSetup,
} from "../services/dojoSetup.service";
import { ActionRow } from "./AppUi";
import { IconDojo } from "./icons";

function useSetup(dojoId: string, retry = 0) {
  const [result, setResult] = useState<{
    dojoId: string;
    data: SchoolSetup | null;
    error: boolean;
  } | null>(null);
  useEffect(() => {
    let live = true;
    getSchoolSetup(dojoId)
      .then((data) => {
        if (live) setResult({ dojoId, data, error: false });
      })
      .catch(() => {
        if (live) setResult({ dojoId, data: null, error: true });
      });
    return () => {
      live = false;
    };
  }, [dojoId, retry]);
  return result?.dojoId === dojoId ? result : null;
}

/** Always recoverable from the school home, including after initial completion. */
export function SchoolSetupEntry({ dojoId }: { dojoId: string }) {
  const result = useSetup(dojoId);
  return (
    <ActionRow
      to={`/dojos/${dojoId}/configuracion`}
      icon={<IconDojo />}
      title={
        result?.data?.ready && result.data.completedAt
          ? "Configuración de la escuela"
          : "Continuar configuración"
      }
      detail={
        result?.error
          ? "Consulta los pasos guardados para preparar tu escuela."
          : result?.data?.ready && result.data.completedAt
            ? "Revisa los datos, horarios y herramientas opcionales."
            : "Prepara tu escuela paso a paso. Tu avance se conserva."
      }
      tone="gold"
    />
  );
}

export default function SetupChecklist({ dojoId }: { dojoId: string }) {
  const [retry, setRetry] = useState(0);
  const result = useSetup(dojoId, retry);
  if (!result) return <p>Cargando configuración…</p>;
  if (result.error || !result.data)
    return (
      <div className="stack">
        <p role="alert">
          No se pudo comprobar la configuración. Actualiza antes de continuar.
        </p>
        <button
          className="button secondary"
          type="button"
          onClick={() => setRetry((v) => v + 1)}
        >
          Reintentar
        </button>
      </div>
    );
  const data = result.data;
  const items = [
    { title: "Escuela y responsable", done: data.detailsReviewed },
    { title: "Grupos y horarios", done: data.classes.length > 0 },
    { title: "Modalidad de cobro", done: !!data.plan },
    { title: "Incorporación de alumnos", done: !!data.studentApproach },
    { title: "Revisión final", done: data.ready && !!data.completedAt },
  ];
  const doneCount = items.filter((item) => item.done).length;
  return (
    <section className="stack" aria-label="Puesta en marcha">
      <h3>
        {data.ready && data.completedAt
          ? "Configuración de tu escuela"
          : "Pon en marcha tu escuela"}
      </h3>
      <p>{doneCount} de 5 pasos completados</p>
      <progress
        max={5}
        value={doneCount}
        aria-label="Avance de configuración"
        style={{ width: "100%" }}
      />
      <ul className="content-list">
        {items.map((item) => (
          <li key={item.title}>
            {item.title}: <strong>{item.done ? "Listo" : "Pendiente"}</strong>
          </li>
        ))}
      </ul>
      <Link className="button" to={`/dojos/${dojoId}/configuracion`}>
        {data.ready && data.completedAt
          ? "Revisar configuración"
          : "Continuar configuración"}
      </Link>
      <p className="muted">
        La escuela puede prepararse antes de tener alumnos. Las autorizaciones
        se revisan por alumno; imagen es opcional.
      </p>
      <details>
        <summary>Herramientas opcionales</summary>
        <ul className="content-list">
          <li>
            <Link to={`/dojos/${dojoId}/pagina`}>Página pública</Link>
          </li>
          <li>
            <Link to={`/dojos/${dojoId}/inscripciones`}>Inscripciones</Link>
          </li>
          <li>
            <Link to={`/dojos/${dojoId}/mensualidades`}>Pagos en línea</Link>
          </li>
        </ul>
      </details>
    </section>
  );
}

import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";

export default function SetupReturnLink() {
  const { pathname, search } = useLocation();
  const { user } = useAuth();
  const dojoId = /^\/dojos\/([^/]+)\//.exec(pathname)?.[1];
  if (
    user?.role !== "PROFESSOR" ||
    !dojoId ||
    new URLSearchParams(search).get("configuracion") !== "1"
  )
    return null;
  return (
    <aside className="card">
      <Link to={`/dojos/${dojoId}/configuracion`}>
        ← Continuar configuración de la escuela
      </Link>
      <p className="muted">
        Guarda los cambios de esta herramienta antes de volver al asistente.
      </p>
    </aside>
  );
}

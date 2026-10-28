import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import PageHeader from "../components/ui/PageHeader";
import {
  searchEverything,
  type SearchResult,
} from "../services/workflow.service";
import { apiErrorMessage } from "../utils/apiError";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
export default function GlobalSearchPage() {
  const [params, setParams] = useSearchParams(),
    q = params.get("q") ?? "",
    [input, setInput] = useState(q),
    [results, setResults] = useState<SearchResult[] | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [retry, setRetry] = useState(0),
    online = useNetworkStatus();
  useEffect(() => {
    let live = true;
    if (q.trim().length >= 2 && online)
      searchEverything(q)
        .then((data) => {
          if (live) {
            setResults(data.results);
            setError("");
            setBusy(false);
          }
        })
        .catch((e) => {
          if (live) {
            setResults(null);
            setBusy(false);
            setError(apiErrorMessage(e) ?? "No se pudo completar la búsqueda.");
          }
        });
    return () => {
      live = false;
    };
  }, [q, online, retry]);
  const search = (e: FormEvent) => {
    e.preventDefault();
    if (!online || busy || input.trim().length < 2) return;
    setBusy(true);
    setError("");
    setResults(null);
    setParams({ q: input.trim() });
    setRetry((n) => n + 1);
  };
  return (
    <div className="stack">
      <PageHeader
        title="Buscar en Dojirapp"
        subtitle="Encuentra información de las escuelas y familias a las que tienes acceso."
      />
      <form className="card stack" onSubmit={(e) => void search(e)}>
        <label className="fieldLabel">
          Nombre, correo, RUT o concepto
          <input
            className="input"
            type="search"
            minLength={2}
            maxLength={80}
            required
            value={input}
            onChange={(e) => setInput(e.target.value)}
            autoComplete="off"
          />
        </label>
        <button className="button" type="submit" disabled={busy || !online}>
          {busy ? "Buscando…" : "Buscar"}
        </button>
      </form>
      {!online ? (
        <p role="status">
          Necesitas conexión para consultar resultados actuales.
        </p>
      ) : null}
      {error ? <p role="alert">{error}</p> : null}
      {results ? (
        <section className="card stack">
          <h2>Resultados</h2>
          <p className="muted">
            Hasta 40 resultados. Las fichas de alumnos y apoderados se muestran
            solo al equipo docente.
          </p>
          {results.length ? (
            <ul className="content-list">
              {results.map((row) => (
                <li key={row.id}>
                  <Link to={row.to}>{row.label}</Link>
                  <p className="muted">
                    {row.type} · {row.school}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p>
              No se encontraron coincidencias dentro de tus accesos actuales.
            </p>
          )}
          <Link to="/funciones">Consultar mis funciones asignadas</Link>
        </section>
      ) : null}
    </div>
  );
}

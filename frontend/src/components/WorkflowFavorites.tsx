import { useState } from "react";
import { Link } from "react-router-dom";
import { getSchoolTools } from "../platform/schoolTools";
import { useWorkflowPreference } from "../hooks/useWorkflowPreference";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
export default function WorkflowFavorites({
  dojoId,
  canManage,
}: {
  dojoId: string;
  canManage: boolean;
}) {
  const pref = useWorkflowPreference(dojoId, "FAVORITES", {
      keys: [] as string[],
    }),
    [editing, setEditing] = useState(false),
    [draft, setDraft] = useState<string[]>([]),
    [notice, setNotice] = useState(""),
    online = useNetworkStatus(),
    tools = getSchoolTools(dojoId, canManage),
    favorites = tools.filter((t) => pref.data.keys.includes(t.key));
  return (
    <section className="card stack">
      <h2>Mis accesos rápidos</h2>
      {favorites.length ? (
        <div className="actionBar">
          {favorites.map((tool) => (
            <Link className="button secondary" key={tool.key} to={tool.to}>
              {tool.label}
            </Link>
          ))}
        </div>
      ) : (
        <p className="muted">
          Elige hasta seis tareas para abrirlas directamente desde Inicio.
        </p>
      )}
      <div className="actionBar">
        <Link className="button ghost" to="/buscar">
          Buscar alumnos, pagos y actividades
        </Link>
        <button
          className="button ghost"
          type="button"
          disabled={!pref.ready || !online}
          onClick={() => {
            setDraft(pref.data.keys);
            setEditing(!editing);
            setNotice("");
          }}
        >
          {editing ? "Cerrar configuración" : "Elegir favoritos"}
        </button>
      </div>
      {notice ? <p role="status">{notice}</p> : null}
      {editing ? (
        <div className="stack">
          {pref.error ? <p role="alert">{pref.error}</p> : null}
          {tools.map((tool) => (
            <label key={tool.key} className="recordImport-confirm">
              <input
                type="checkbox"
                checked={draft.includes(tool.key)}
                disabled={
                  pref.saving ||
                  (!draft.includes(tool.key) && draft.length >= 6)
                }
                onChange={(e) =>
                  setDraft(
                    e.target.checked
                      ? [...draft, tool.key]
                      : draft.filter((k) => k !== tool.key),
                  )
                }
              />
              <span>{tool.label}</span>
            </label>
          ))}
          <button
            className="button"
            type="button"
            disabled={pref.saving || !online}
            onClick={() =>
              void pref.save({ keys: draft }).then((ok) => {
                if (ok) {
                  setEditing(false);
                  setNotice("Accesos guardados en tu cuenta.");
                }
              })
            }
          >
            Guardar accesos
          </button>
        </div>
      ) : null}
      {!pref.ready ? (
        <button
          className="button ghost"
          type="button"
          disabled={!online}
          onClick={pref.reload}
        >
          Actualizar accesos personales
        </button>
      ) : null}
    </section>
  );
}

import { useState } from "react";
import { useWorkflowPreference } from "../hooks/useWorkflowPreference";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
type Template = { id: string; title: string; text: string; kind: string };
export default function NoteTemplates({
  dojoId,
  kind,
  onInsert,
}: {
  dojoId: string;
  kind: string;
  onInsert: (value: string) => void;
}) {
  const pref = useWorkflowPreference(dojoId, "NOTES", {
      templates: [] as Template[],
    }),
    [title, setTitle] = useState(""),
    [text, setText] = useState(""),
    [notice, setNotice] = useState(""),
    online = useNetworkStatus();
  const rows = pref.data.templates.filter((t) => t.kind === kind);
  return (
    <details className="stack">
      <summary>Mis textos reutilizables</summary>
      <p className="muted">
        Guarda textos generales para tu cuenta, sin nombres ni antecedentes
        clínicos.
      </p>
      {notice ? <p role="status">{notice}</p> : null}
      {pref.error ? <p role="alert">{pref.error}</p> : null}
      {rows.map((t) => (
        <article key={t.id}>
          <strong>{t.title}</strong>
          <p>{t.text}</p>
          <div className="actionBar">
            <button
              className="button ghost"
              type="button"
              onClick={() => onInsert(t.text)}
            >
              Usar {t.title}
            </button>
            <button
              className="button ghost"
              type="button"
              disabled={!online || pref.saving}
              onClick={() => {
                if (window.confirm("¿Eliminar esta plantilla personal?"))
                  void pref.save({
                    templates: pref.data.templates.filter(
                      (row) => row.id !== t.id,
                    ),
                  });
              }}
            >
              Eliminar plantilla {t.title}
            </button>
          </div>
        </article>
      ))}
      {!rows.length ? <p>No tienes plantillas de este tipo.</p> : null}
      <label className="fieldLabel">
        Nombre de la plantilla
        <input
          className="input"
          maxLength={60}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label className="fieldLabel">
        Texto reutilizable
        <textarea
          className="input"
          maxLength={500}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <button
        className="button secondary"
        type="button"
        disabled={
          !pref.ready ||
          !online ||
          pref.saving ||
          !title.trim() ||
          text.trim().length < 3 ||
          pref.data.templates.length >= 30
        }
        onClick={() =>
          void pref
            .save({
              templates: [
                ...pref.data.templates,
                {
                  id: crypto.randomUUID(),
                  title: title.trim(),
                  text: text.trim(),
                  kind,
                },
              ],
            })
            .then((ok) => {
              if (ok) {
                setTitle("");
                setText("");
                setNotice("Plantilla personal guardada.");
              }
            })
        }
      >
        Guardar plantilla
      </button>
      <button
        className="button ghost"
        type="button"
        disabled={!online || pref.saving}
        onClick={pref.reload}
      >
        Actualizar plantillas
      </button>
    </details>
  );
}

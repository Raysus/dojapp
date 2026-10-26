import { useSelectionReset } from '../hooks/useSelectionReset';
import { useEffect, useState } from "react";
import { api } from "../api/axios";
import { familyError } from "../services/family-operations.service";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
type Subscription = { id: string; createdAt: string; expiresAt: string };
export default function CalendarSubscription() {
  const online = useNetworkStatus(),
    [open, setOpen] = useState(false),
    [rows, setRows] = useState<Subscription[] | null>(null),
    [url, setUrl] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [retry, setRetry] = useState(0);
  useSelectionReset([open, online, retry], () => {
    setRows(null);
    setError('');
  });
  useEffect(() => {
    let live = true;

    if (open && online)
      api
        .get<Subscription[]>("/calendar-subscriptions")
        .then((r) => {
          if (live) setRows(r.data);
        })
        .catch((e) => {
          if (live) setError(familyError(e));
        });
    return () => {
      live = false;
    };
  }, [open, online, retry]);
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Suscribir mi calendario con actualizaciones</summary>
      {open ? (
        <div className="stack">
          <p>
            Puedes agregar la agenda familiar como calendario por URL en Google
            Calendar, Apple Calendar u otra aplicación compatible. La frecuencia
            de actualización la decide esa aplicación.
          </p>
          <p>
            El enlace es privado: quien lo tenga puede consultar la agenda,
            incluidos nombres y vencimientos. Compártelo solo con tu propio
            calendario. Puedes revocarlo cuando quieras.
          </p>
          {!online ? (
            <p role="status">Necesitas conexión para administrar el enlace.</p>
          ) : null}
          {error ? <p role="alert">{error}</p> : null}
          {notice ? <p role="status">{notice}</p> : null}
          <button
            className="button secondary"
            disabled={busy || !online}
            onClick={async () => {
              if (
                rows?.length &&
                !window.confirm(
                  "¿Crear un enlace nuevo? El anterior dejará de actualizarse.",
                )
              )
                return;
              setBusy(true);
              setError("");
              try {
                const r = await api.post<{ url: string }>(
                  "/calendar-subscriptions",
                );
                setUrl(r.data.url);
                setRetry((n) => n + 1);
                setNotice(
                  "Enlace creado. Cópialo y usa la opción de suscribir o agregar por URL en tu calendario.",
                );
              } catch (e) {
                setError(familyError(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            {rows?.length ? "Crear un enlace nuevo" : "Crear enlace privado"}
          </button>
          {url ? (
            <>
              <label className="fieldLabel">
                Enlace para suscribir
                <input
                  className="input"
                  readOnly
                  value={url}
                  onFocus={(e) => e.target.select()}
                />
              </label>
              <button
                className="button ghost"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(url);
                    setNotice("Enlace copiado.");
                  } catch {
                    setNotice("Selecciona y copia el enlace desde el campo.");
                  }
                }}
              >
                Copiar enlace privado
              </button>
            </>
          ) : null}
          {rows?.map((s) => (
            <div key={s.id}>
              <p>
                Enlace vigente hasta{" "}
                {new Date(s.expiresAt).toLocaleDateString("es-CL")}.
              </p>
              <button
                className="button ghost"
                disabled={busy || !online}
                onClick={async () => {
                  if (
                    !window.confirm(
                      "¿Revocar el enlace? Las copias ya guardadas por tu calendario pueden conservar datos anteriores.",
                    )
                  )
                    return;
                  setBusy(true);
                  try {
                    await api.post(`/calendar-subscriptions/${s.id}/revoke`);
                    setUrl("");
                    setRetry((n) => n + 1);
                    setNotice("Enlace revocado.");
                  } catch (e) {
                    setError(familyError(e));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Revocar enlace
              </button>
            </div>
          ))}
          <p className="muted">
            Incluye la agenda familiar completa de próximas actividades; los
            filtros de esta pantalla solo afectan la copia descargada. El enlace
            se muestra al crearlo y caduca en un año.
          </p>
        </div>
      ) : null}
    </details>
  );
}

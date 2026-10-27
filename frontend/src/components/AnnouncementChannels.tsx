import { useSelectionReset } from "../hooks/useSelectionReset";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/axios";
import { familyError } from "../services/family-operations.service";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
type Preference = {
  emailOn: boolean;
  pushOn: boolean;
  emailAvailable: boolean;
  pushDevices: number;
};
export function AnnouncementPreferences({ dojoId }: { dojoId: string }) {
  const online = useNetworkStatus(),
    [data, setData] = useState<Preference | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [open, setOpen] = useState(false),
    [retry, setRetry] = useState(0),
    path = `/dojos/${dojoId}/operations/notice-preferences`;
  useSelectionReset([open, online, path, retry], () => {
    setData(null);
  });
  useEffect(() => {
    let live = true;

    if (open && online)
      api
        .get<Preference>(path)
        .then((r) => {
          if (live) setData(r.data);
        })
        .catch((e) => {
          if (live) setError(familyError(e));
        });
    return () => {
      live = false;
    };
  }, [open, online, path, retry]);
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Cómo quiero recibir avisos de comunicados y encuestas</summary>
      {open ? (
        <div className="stack">
          <p>
            Los comunicados y las encuestas siempre se consultan en Dojirapp.
            Puedes permitir avisos adicionales para esta escuela y cambiar tu
            elección cuando quieras.
          </p>
          {error ? <p role="alert">{error}</p> : null}
          {notice ? <p role="status">{notice}</p> : null}
          {!online ? (
            <p role="status">
              Necesitas conexión para cambiar tus preferencias.
            </p>
          ) : data ? (
            <form
              className="stack"
              onSubmit={async (e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                setBusy(true);
                setError("");
                try {
                  await api.put(path, {
                    emailOn: f.get("email") === "on",
                    pushOn: f.get("push") === "on",
                  });
                  setRetry((n) => n + 1);
                  setNotice("Preferencias guardadas.");
                } catch (e) {
                  setError(familyError(e));
                } finally {
                  setBusy(false);
                }
              }}
            >
              <label>
                <input
                  type="checkbox"
                  name="email"
                  defaultChecked={data.emailOn}
                  disabled={!data.emailAvailable}
                />{" "}
                Avisarme por correo
              </label>
              {!data.emailAvailable ? (
                <p className="muted">
                  Necesitas correo propio confirmado y que el envío de correo
                  esté disponible.
                </p>
              ) : null}
              <label>
                <input
                  type="checkbox"
                  name="push"
                  defaultChecked={data.pushOn}
                />{" "}
                Avisarme por notificación de la app
              </label>
              {data.pushDevices === 0 ? (
                <p className="muted">
                  Aún no tienes dispositivos registrados para notificaciones.
                  Puedes habilitarlas desde <Link to="/account">Mi cuenta</Link>
                  .
                </p>
              ) : null}
              <button className="button secondary" disabled={busy}>
                Guardar preferencias
              </button>
            </form>
          ) : (
            <p>Cargando preferencias…</p>
          )}
          <p className="muted">
            El aviso no incluye el texto del comunicado ni preguntas o
            respuestas de encuestas. Recibirlo no confirma su lectura ni
            registra una respuesta. Solo se enviarán avisos dirigidos a tu
            cuenta, mientras mantengas acceso a esta escuela.
          </p>
        </div>
      ) : null}
    </details>
  );
}
type Report = {
  mailAvailable: boolean;
  optedEmail: number;
  optedPush: number;
  counts: Array<{ channel: string; status: string; count: number }>;
};
const STATE: Record<string, string> = {
  PENDING: "En cola",
  SENDING: "Enviando",
  SENT: "Aceptados por el canal",
  FAILED: "Fallidos o sin confirmación",
  SKIPPED: "Omitidos",
};
export function AnnouncementDelivery({
  dojoId,
  id,
  active,
}: {
  dojoId: string;
  id: string;
  active: boolean;
}) {
  const online = useNetworkStatus(),
    [open, setOpen] = useState(false),
    [data, setData] = useState<Report | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [retry, setRetry] = useState(0),
    path = `/dojos/${dojoId}/operations/announcements/${id}/delivery`;
  useSelectionReset([open, online, path, retry], () => {
    setData(null);
  });
  useEffect(() => {
    let live = true;

    if (open && online)
      api
        .get<Report>(path)
        .then((r) => {
          if (live) setData(r.data);
        })
        .catch((e) => {
          if (live) setError(familyError(e));
        });
    return () => {
      live = false;
    };
  }, [open, online, path, retry]);
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Avisar por correo o notificación</summary>
      {open ? (
        <div className="stack">
          <p>
            Envía un aviso para que revisen este comunicado en Dojirapp. Se
            respetan las preferencias y vínculos vigentes de cada destinatario.
          </p>
          {error ? <p role="alert">{error}</p> : null}
          {notice ? <p role="status">{notice}</p> : null}
          {!online ? (
            <p role="status">Necesitas conexión para administrar los envíos.</p>
          ) : null}
          {data ? (
            <>
              <p>
                Preferencias actuales: {data.optedEmail} cuentas permiten
                correo; {data.optedPush} permiten notificaciones.
              </p>
              {active ? (
                <form
                  className="stack"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget),
                      channels = ["EMAIL", "PUSH"].filter(
                        (c) => f.get(c) === "on",
                      );
                    if (!channels.length) {
                      setError("Elige al menos un canal.");
                      return;
                    }
                    if (
                      !window.confirm(
                        "¿Enviar el aviso a las cuentas destinatarias que permiten estos canales?",
                      )
                    )
                      return;
                    setBusy(true);
                    setError("");
                    try {
                      const r = await api.post<Report>(path, {
                        channels,
                        retryFailures: f.get("retry") === "on",
                      });
                      setData(r.data);
                      setNotice(
                        "Avisos puestos en cola. Actualiza el estado después de unos minutos.",
                      );
                    } catch (e) {
                      setError(familyError(e));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <label>
                    <input
                      type="checkbox"
                      name="EMAIL"
                      disabled={!data.mailAvailable}
                    />{" "}
                    Correo
                  </label>
                  {!data.mailAvailable ? (
                    <p>El correo no está disponible por ahora.</p>
                  ) : null}
                  <label>
                    <input type="checkbox" name="PUSH" /> Notificación de la app
                  </label>
                  <label>
                    <input type="checkbox" name="retry" /> Reintentar fallidos
                    recientes (hasta cinco intentos en las primeras 20 horas)
                  </label>
                  <button
                    className="button secondary"
                    disabled={busy || !online}
                  >
                    Enviar avisos
                  </button>
                </form>
              ) : (
                <p>
                  El comunicado está retirado; no se pueden iniciar nuevos
                  envíos.
                </p>
              )}
              <ul>
                {data.counts.map((c) => (
                  <li key={`${c.channel}:${c.status}`}>
                    {c.channel === "EMAIL" ? "Correo" : "Notificación"} ·{" "}
                    {STATE[c.status] ?? c.status}: {c.count}
                  </li>
                ))}
              </ul>
              {!data.counts.length ? (
                <p>Aún no se han solicitado envíos por otros canales.</p>
              ) : null}
              <button
                className="button ghost"
                disabled={busy || !online}
                onClick={() => setRetry((n) => n + 1)}
              >
                Actualizar estado de los avisos
              </button>
              <p className="muted">
                Aceptado por el canal no significa recibido ni leído. Las
                confirmaciones de lectura se consultan por separado. No se
                envían SMS ni WhatsApp.
              </p>
            </>
          ) : online ? (
            <p>Cargando estado…</p>
          ) : null}
        </div>
      ) : null}
    </details>
  );
}

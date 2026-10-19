import { useEffect, useState } from "react";
import { api } from "../../api/axios";
import { getMyDojos } from "../../services/dojos.service";
import { familyError } from "../../services/family-operations.service";
export default function PublicScreenControls({
  dojoId,
  tournamentId,
}: {
  dojoId: string;
  tournamentId: string;
}) {
  const [allowed, setAllowed] = useState(false),
    [link, setLink] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  useEffect(() => {
    let live = true;
    getMyDojos()
      .then((rows: Array<{ id: string; myRole: string }>) => {
        if (live)
          setAllowed(
            rows.some((d) => d.id === dojoId && d.myRole === "PROFESSOR"),
          );
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [dojoId]);
  async function change(enabled: boolean) {
    if (
      !window.confirm(
        enabled
          ? "¿Crear un enlace de pantalla por 24 horas? Cualquier enlace anterior dejará de funcionar."
          : "¿Deshabilitar el enlace de pantalla?",
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      const r = await api.post(
        `/dojos/${dojoId}/tournaments/${tournamentId}/screen`,
        { enabled },
      );
      setLink(r.data.url);
      setMessage(
        enabled
          ? "Enlace creado. Caduca en 24 horas."
          : "Pantalla deshabilitada.",
      );
    } catch (e) {
      setError(familyError(e));
    } finally {
      setBusy(false);
    }
  }
  if (!allowed) return null;
  return (
    <details className="card">
      <summary>Pantalla para el público</summary>
      <p>
        Muestra llamados, tiempo y puntos por tatami. Usa los números que
        aparecen junto a los participantes de la mesa; no muestra sus nombres.
      </p>
      <div className="actionBar">
        <button
          className="button secondary"
          disabled={busy}
          onClick={() => void change(true)}
        >
          Crear enlace por 24 horas
        </button>
        <button
          className="button ghost"
          disabled={busy}
          onClick={() => void change(false)}
        >
          Deshabilitar pantalla
        </button>
      </div>
      {error ? <p role="alert">{error}</p> : null}
      {message ? <p role="status">{message}</p> : null}
      {link ? (
        <p>
          <a href={link} target="_blank" rel="noopener noreferrer">
            Abrir pantalla de tatami
          </a>
          <br />
          <input
            className="input"
            aria-label="Enlace de pantalla"
            readOnly
            value={link}
            onFocus={(e) => e.currentTarget.select()}
          />
        </p>
      ) : null}
    </details>
  );
}

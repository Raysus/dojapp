import { useEffect, useRef, useState } from "react";
import { api } from "../../api/axios";
import { familyError } from "../../services/family-operations.service";
import type {
  TournamentMatch,
  RefereeState,
} from "../../services/tournaments.service";
export const clockText = (ms: number) => {
  const s = Math.ceil(Math.max(0, ms) / 1000);
  return `${Math.floor(s / 60)
    .toString()
    .padStart(2, "0")}:${(s % 60).toString().padStart(2, "0")}`;
};
const initial: RefereeState = {
  durationSeconds: 120,
  remainingMs: 120000,
  runningSince: null,
  aka: 0,
  ao: 0,
  akaPenalties: 0,
  aoPenalties: 0,
  penaltyLabel: "Advertencia",
  penaltyLimit: 4,
};
const actions: Record<string, string> = {
  RESULT: "Registró resultado",
  START: "Inició tiempo",
  PAUSE: "Pausó tiempo",
  CONFIG: "Configuró mesa",
  RESET: "Reinició marcador",
  TIME: "Corrigió tiempo",
  SCORE: "Sumó puntos",
  CORRECTION: "Corrigió puntos",
  PENALTY: "Cambió advertencia",
};
type Action = {
  action: string;
  side?: "AKA" | "AO";
  value?: number;
  note?: string;
  durationSeconds?: number;
  penaltyLimit?: number;
  penaltyLabel?: string;
};
export default function RefereeDesk({
  dojoId,
  tournamentId,
  match,
  serverTime,
  aka,
  ao,
  onRefresh,
}: {
  dojoId: string;
  tournamentId: string;
  match: TournamentMatch;
  serverTime?: string;
  aka: string;
  ao: string;
  onRefresh: () => void;
}) {
  const state = match.refereeState ?? {
    ...initial,
    aka: Number(match.akaScore) || 0,
    ao: Number(match.aoScore) || 0,
  };
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [note, setNote] = useState(""),
    [duration, setDuration] = useState("120"),
    [limit, setLimit] = useState("4"),
    [label, setLabel] = useState("Advertencia"),
    [seconds, setSeconds] = useState("0"),
    [akaCorrection, setAkaCorrection] = useState("0"),
    [aoCorrection, setAoCorrection] = useState("0"),
    [history, setHistory] = useState<Array<{
      id: string;
      createdAt: string;
      action: Action;
    }> | null>(null);
  const [elapsed, setElapsed] = useState(0),
    [pending, setPending] = useState<{
      id: string;
      payload: Action;
      version: number;
    } | null>(null);
  const baseline = useRef({ at: performance.now(), ms: state.remainingMs });
  useEffect(() => {
    const s = match.refereeState ?? initial;
    baseline.current = {
      at: performance.now(),
      ms: Math.max(
        0,
        s.remainingMs -
          (s.runningSince
            ? Math.max(
                0,
                Date.parse(serverTime ?? new Date().toISOString()) -
                  Date.parse(s.runningSince),
              )
            : 0),
      ),
    };
    setElapsed(0);
    const timer = window.setInterval(
      () => setElapsed(performance.now() - baseline.current.at),
      200,
    );
    return () => clearInterval(timer);
  }, [match.refereeState, serverTime]);
  const path = `/dojos/${dojoId}/tournaments/${tournamentId}/matches/${match.id}/desk`;
  async function send(payload: Action, retry?: typeof pending) {
    const version = retry?.version ?? match.refereeVersion ?? 0;
    const id = retry?.id ?? crypto.randomUUID();
    setBusy(true);
    setError("");
    setPending({ id, payload, version });
    try {
      await api.post(path, {
        requestId: id,
        expectedVersion: version,
        ...payload,
      });
      setPending(null);
      setNote("");
      setHistory(null);
      onRefresh();
    } catch (e) {
      setError(familyError(e));
    } finally {
      setBusy(false);
    }
  }
  const blocked = busy || !!pending;
  async function loadHistory() {
    try {
      setHistory((await api.get(path)).data);
    } catch (e) {
      setError(familyError(e));
    }
  }
  return (
    <section className="card stack" aria-label="Mesa de arbitraje">
      <h4>Marcador y cronómetro</h4>
      <p className="muted">
        Configura la duración y las advertencias según el reglamento de la
        categoría. El tiempo no decide al ganador ni aplica descalificaciones
        automáticas. Requiere conexión.
      </p>
      <strong
        style={{ fontSize: "3rem", fontVariantNumeric: "tabular-nums" }}
        aria-label="Tiempo restante"
      >
        {clockText(baseline.current.ms - (state.runningSince ? elapsed : 0))}
      </strong>
      <span>{state.runningSince ? "Tiempo en marcha" : "Tiempo detenido"}</span>
      {error ? <p role="alert">{error}</p> : null}
      {pending && !busy ? (
        <div className="stack">
          <p>
            No se confirmó el envío. Reintentar utiliza el mismo identificador
            para evitar duplicados.
          </p>
          <div className="actionBar">
            <button
              className="button"
              onClick={() => void send(pending.payload, pending)}
            >
              Reintentar envío
            </button>
            <button
              className="button secondary"
              onClick={() => {
                setPending(null);
                onRefresh();
              }}
            >
              Consultar estado antes de continuar
            </button>
          </div>
        </div>
      ) : null}
      <fieldset disabled={blocked || !!match.winnerEntryId}>
        <div className="actionBar">
          <button
            className="button"
            disabled={
              !!state.runningSince || match.operationStatus !== "IN_PROGRESS"
            }
            onClick={() => void send({ action: "START" })}
          >
            Iniciar tiempo
          </button>
          <button
            className="button secondary"
            disabled={!state.runningSince}
            onClick={() => void send({ action: "PAUSE" })}
          >
            Pausar
          </button>
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(2,minmax(0,1fr))",
            gap: 12,
          }}
        >
          {(["AKA", "AO"] as const).map((side) => {
            const key = side === "AKA" ? "aka" : "ao";
            return (
              <div
                key={side}
                style={{
                  border: `2px solid ${side === "AKA" ? "#b91c1c" : "#1d4ed8"}`,
                  borderRadius: 12,
                  padding: 12,
                }}
              >
                <strong>
                  {side} · {side === "AKA" ? aka : ao}
                </strong>
                <p style={{ fontSize: "2.5rem", margin: "8px 0" }}>
                  {state[key]}
                </p>
                <div className="actionBar">
                  {[1, 2, 3].map((value) => (
                    <button
                      type="button"
                      className="button secondary"
                      disabled={match.operationStatus !== "IN_PROGRESS"}
                      key={value}
                      onClick={() =>
                        void send({ action: "SCORE", side, value })
                      }
                    >
                      +{value}
                    </button>
                  ))}
                </div>
                <p>
                  {state.penaltyLabel}:{" "}
                  {state[side === "AKA" ? "akaPenalties" : "aoPenalties"]} /{" "}
                  {state.penaltyLimit}
                </p>
                <div className="actionBar">
                  <button
                    type="button"
                    className="button ghost"
                    disabled={
                      !note.trim() || match.operationStatus !== "IN_PROGRESS"
                    }
                    onClick={() =>
                      void send({ action: "PENALTY", side, value: 1, note })
                    }
                  >
                    Añadir advertencia
                  </button>
                  <button
                    type="button"
                    className="button ghost"
                    disabled={
                      !note.trim() || match.operationStatus !== "IN_PROGRESS"
                    }
                    onClick={() =>
                      void send({ action: "PENALTY", side, value: -1, note })
                    }
                  >
                    Quitar advertencia
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        <label>
          Motivo para advertencias o correcciones
          <input
            className="input"
            maxLength={200}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <details>
          <summary>Configuración y correcciones</summary>
          <div className="stack">
            <label>
              Duración del combate (segundos)
              <input
                className="input"
                type="number"
                min={10}
                max={3600}
                step={1}
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
              />
            </label>
            <label>
              Nombre de la advertencia
              <input
                className="input"
                maxLength={60}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
              />
            </label>
            <label>
              Límite de referencia
              <input
                className="input"
                type="number"
                min={1}
                max={10}
                value={limit}
                onChange={(e) => setLimit(e.target.value)}
              />
            </label>
            <button
              className="button secondary"
              type="button"
              disabled={
                !!state.runningSince || (!note.trim() && !!match.refereeState)
              }
              onClick={() =>
                void send({
                  action: "CONFIG",
                  durationSeconds: Number(duration),
                  penaltyLabel: label,
                  penaltyLimit: Number(limit),
                  note: note || undefined,
                })
              }
            >
              Guardar configuración y restablecer tiempo
            </button>
            <label>
              Tiempo restante corregido (segundos)
              <input
                className="input"
                type="number"
                min={0}
                max={3600}
                value={seconds}
                onChange={(e) => setSeconds(e.target.value)}
              />
            </label>
            <button
              type="button"
              className="button secondary"
              disabled={!!state.runningSince || !note.trim()}
              onClick={() =>
                void send({ action: "TIME", value: Number(seconds), note })
              }
            >
              Corregir tiempo
            </button>
            <label>
              Puntos AKA
              <input
                className="input"
                type="number"
                min={0}
                max={999}
                value={akaCorrection}
                onChange={(e) => setAkaCorrection(e.target.value)}
              />
            </label>
            <button
              type="button"
              className="button secondary"
              disabled={!note.trim()}
              onClick={() =>
                void send({
                  action: "CORRECTION",
                  side: "AKA",
                  value: Number(akaCorrection),
                  note,
                })
              }
            >
              Corregir AKA
            </button>
            <label>
              Puntos AO
              <input
                className="input"
                type="number"
                min={0}
                max={999}
                value={aoCorrection}
                onChange={(e) => setAoCorrection(e.target.value)}
              />
            </label>
            <button
              type="button"
              className="button secondary"
              disabled={!note.trim()}
              onClick={() =>
                void send({
                  action: "CORRECTION",
                  side: "AO",
                  value: Number(aoCorrection),
                  note,
                })
              }
            >
              Corregir AO
            </button>
            <button
              type="button"
              className="button ghost"
              disabled={!!state.runningSince || !note.trim()}
              onClick={() => {
                if (
                  window.confirm(
                    "¿Reiniciar puntos, advertencias y tiempo? El historial se conservará.",
                  )
                )
                  void send({ action: "RESET", note });
              }}
            >
              Reiniciar marcador
            </button>
          </div>
        </details>
      </fieldset>
      <details
        onToggle={(e) => {
          if (e.currentTarget.open) void loadHistory();
        }}
      >
        <summary>Historial de decisiones</summary>
        {history ? (
          <ol>
            {history.map((h) => (
              <li key={h.id}>
                {new Date(h.createdAt).toLocaleTimeString("es-CL")} ·{" "}
                {actions[h.action.action] ?? h.action.action}{" "}
                {h.action.side ?? ""} {h.action.value ?? ""}
                {h.action.note ? ` · ${h.action.note}` : ""}
              </li>
            ))}
          </ol>
        ) : (
          <p>Abre para cargar las últimas 50 decisiones.</p>
        )}
      </details>
    </section>
  );
}

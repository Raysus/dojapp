import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { api } from "../api/axios";
import { clockText } from "../platform/tournament";
type ScreenMatch = {
  id: string;
  code: string;
  category: string;
  tatami: string;
  scheduledTime: string | null;
  status: string;
  aka: string;
  ao: string;
  akaScore: string;
  aoScore: string;
  clock: { remainingMs: number; running: boolean } | null;
};
type ScreenData = {
  title: string;
  serverTime: string;
  expiresAt: string;
  matches: ScreenMatch[];
};
export default function TournamentScreenPage() {
  const { token = "" } = useParams();
  return <TournamentScreen key={token} token={token} />;
}

function TournamentScreen({ token }: { token: string }) {
  useEffect(() => {
    const existing=document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    const previous=existing?.content;const meta=existing??document.createElement('meta');
    meta.name='robots';meta.content='noindex, nofollow';if(!existing)document.head.appendChild(meta);
    return()=>{if(existing)meta.content=previous??'';else meta.remove()};
  }, []);
  const [data, setData] = useState<ScreenData | null>(null),
    [tatami, setTatami] = useState(""),
    [error, setError] = useState(""),
    [elapsed, setElapsed] = useState(0);
  const received = useRef(0);
  useEffect(() => {
    let live = true;
    let pending = false;
    async function load() {
      if (pending) return;
      pending = true;
      try {
        const r = await api.get<ScreenData>(
          `/public/tournament-screen/${token}`,
          { timeout: 10000 },
        );
        if (live) {
          received.current = performance.now();
          setData(r.data);
          setElapsed(0);
          setError("");
        }
      } catch (e) {
        if (live) {
          const status = (e as { response?: { status?: number } }).response
            ?.status;
          if (status === 404) {
            setData(null);
            setError(
              "El enlace expiró o fue deshabilitado. Pide uno nuevo al organizador.",
            );
          } else
            setError(
              "Sin actualización. Los datos pueden haber cambiado; confirma con la mesa.",
            );
        }
      } finally {
        pending = false;
      }
    }
    void load();
    const poll = setInterval(() => void load(), 5000),
      tick = setInterval(
        () => setElapsed(performance.now() - received.current),
        200,
      );
    return () => {
      live = false;
      clearInterval(poll);
      clearInterval(tick);
    };
  }, [token]);
  const tatamis = new Set(data?.matches.map((m) => m.tatami));
  if (tatami) tatamis.add(tatami);
  const options = [...tatamis].sort();
  const stale = !!error || elapsed > 15000;
  return (
    <main
      style={{
        minHeight: "100vh",
        background: "#101827",
        color: "#fff",
        padding: "clamp(16px,3vw,48px)",
      }}
    >
      <h1>{data?.title ?? "Pantalla de tatami"}</h1>
      <p aria-live="polite">
        {error ||
          (!data
            ? "Cargando pantalla…"
            : stale
              ? "La pantalla está atrasada. Confirma con la mesa."
              : "Actualización automática cada 5 segundos")}
      </p>
      {data ? (
        <>
          <label>
            Tatami
            <select
              style={{
                marginLeft: 12,
                padding: 10,
                color: "#111",
                background: "#fff",
              }}
              value={tatami}
              onChange={(e) => setTatami(e.target.value)}
            >
              <option value="">Todos</option>
              {options.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          {!tatami && !data.matches.length ? (
            <p>No hay combates llamados o programados.</p>
          ) : null}
          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                "repeat(auto-fit,minmax(min(100%,340px),1fr))",
              gap: 24,
              marginTop: 24,
            }}
          >
            {(tatami ? [tatami] : options)
              .map((t) => {
                const rows = data.matches
                  .filter((m) => m.tatami === t)
                  .sort(
                    (a, b) =>
                      (({ IN_PROGRESS: 0, CALLED: 1, PENDING: 2 })[a.status] ??
                        3) -
                      ({ IN_PROGRESS: 0, CALLED: 1, PENDING: 2 }[b.status] ??
                        3),
                  );
                return (
                  <section
                    key={t}
                    style={{
                      border: "1px solid #64748b",
                      borderRadius: 16,
                      padding: 20,
                    }}
                  >
                    <h2>Tatami {t}</h2>
                    {!rows.length && <p>No hay combates llamados o programados en este tatami.</p>}
                    {rows.slice(0, 5).map((m, i) => (
                      <article
                        key={m.id}
                        style={{
                          borderTop: "1px solid #64748b",
                          padding: "16px 0",
                          opacity: i ? 0.8 : 1,
                        }}
                      >
                        <p>
                          {m.status === "IN_PROGRESS"
                            ? "En curso"
                            : m.status === "CALLED"
                              ? "Llamado a competir"
                              : "Próximo"}{" "}
                          · {m.scheduledTime ?? "Hora por confirmar"}
                        </p>
                        <h3>{m.code}</h3>
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "1fr 1fr",
                            gap: 12,
                          }}
                        >
                          <div
                            style={{
                              background: "#991b1b",
                              padding: 12,
                              borderRadius: 8,
                            }}
                          >
                            AKA · {m.aka}
                            <strong
                              style={{ display: "block", fontSize: "3rem" }}
                            >
                              {m.akaScore}
                            </strong>
                          </div>
                          <div
                            style={{
                              background: "#1e40af",
                              padding: 12,
                              borderRadius: 8,
                            }}
                          >
                            AO · {m.ao}
                            <strong
                              style={{ display: "block", fontSize: "3rem" }}
                            >
                              {m.aoScore}
                            </strong>
                          </div>
                        </div>
                        {m.clock ? (
                          <p
                            style={{
                              fontSize: "2.5rem",
                              fontVariantNumeric: "tabular-nums",
                              marginBottom: 0,
                            }}
                          >
                            {stale ? "—:—" : clockText(m.clock.remainingMs - (m.clock.running ? elapsed : 0))}
                            {stale
                              ? " · Sin confirmar"
                              : m.clock.running
                                ? ""
                                : " · Pausa"}
                          </p>
                        ) : null}
                      </article>
                    ))}
                  </section>
                );
              })}
          </div>
          <p style={{ marginTop: 24 }}>
            Participantes identificados por número. Los resultados se confirman
            en la mesa.
          </p>
        </>
      ) : null}
    </main>
  );
}

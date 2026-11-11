import { isAxiosError } from 'axios';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import PageHeader from '../components/ui/PageHeader';
import RefereeDesk from '../components/tournament/RefereeDesk';
import {
  getJudgeBoard,
  judgePath,
  sendJudgeResult,
  type JudgeBoard,
  type JudgeResult,
} from '../services/schoolFunctions.service';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { apiErrorMessage } from '../utils/apiError';
import type { TournamentMatch } from '../services/tournaments.service';
export default function JudgeWorkspacePage() {
  const { dojoId = '', tournamentId = '' } = useParams();
  return <JudgeWorkspace key={`${dojoId}:${tournamentId}`} dojoId={dojoId} tournamentId={tournamentId} />;
}

function JudgeWorkspace({ dojoId, tournamentId }: { dojoId: string; tournamentId: string }) {
  const online = useNetworkStatus(),
    [data, setData] = useState<JudgeBoard | null>(null),
    [selected, setSelected] = useState(''),
    [error, setError] = useState(''),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!online) return;
    const controller = new AbortController();
    let pending = false;
    async function load() {
      if (pending || controller.signal.aborted) return;
      pending = true;
      try {
        const result = await getJudgeBoard(dojoId, tournamentId, controller.signal);
        if (controller.signal.aborted) return;
        setData(result);
        setError('');
      } catch (e) {
        if (controller.signal.aborted) return;
        const status = isAxiosError(e) ? e.response?.status : undefined;
        if (status === 401 || status === 403 || status === 404) {
          setData(null);
          controller.abort();
        }
        setError(apiErrorMessage(e) ?? 'No se pudo actualizar la mesa. Los datos pueden haber cambiado.');
      } finally {
        pending = false;
      }
    }
    void load();
    const poll = window.setInterval(() => void load(), 5000);
    return () => {
      window.clearInterval(poll);
      controller.abort();
    };
  }, [dojoId, tournamentId, retry, online]);
  const discipline = data?.categories.find((category) =>
    category.matches.some((match) => match.id === selected),
  )?.discipline;
  const match = data?.categories
      .flatMap((row) => row.matches)
      .find((row) => row.id === selected),
    name = (id: string | null) =>
      data?.entries.find((row) => row.id === id)?.name ?? 'Por definir';
  return (
    <div className="stack">
      <PageHeader
        title={data?.title ?? 'Mesa de arbitraje'}
        subtitle="Solo se muestran los combates de tu asignación vigente. El organizador prepara las llaves e inicia cada combate."
        back={{ to: '/funciones', label: 'Mis funciones' }}
      />
      {error ? (
        <p role="alert" className="alert error">
          {error}
        </p>
      ) : null}
      {!online ? (
        <p role="status" className="alert">
          Sin conexión. Los resultados requieren confirmación del servidor.
        </p>
      ) : null}
      <button
        className="button secondary"
        type="button"
        disabled={!online}
        onClick={() => setRetry((n) => n + 1)}
      >
        Actualizar mesa
      </button>
      {online && data && !error && <p className="muted">Actualización automática cada 5 segundos.</p>}
      {data ? (
        <>
          <section className="card stack">
            <h2>Combates asignados</h2>
            <label className="fieldLabel">
              Categoría y combate
              <select
                className="input"
                value={selected}
                onChange={(e) => setSelected(e.target.value)}
              >
                <option value="">Seleccionar combate</option>
                {data.categories.map((category) => (
                  <optgroup key={category.id} label={category.name}>
                    {category.matches.map((row) => (
                      <option key={row.id} value={row.id}>
                        Ronda {row.round} · {name(row.akaEntryId)} /{' '}
                        {name(row.aoEntryId)} ·{' '}
                        {row.tatami ? `Tatami ${row.tatami}` : 'Sin tatami'}
                        {row.winnerEntryId ? ' · Finalizado' : ''}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            {!data.categories.length ? (
              <p>Sin combates dentro del alcance asignado.</p>
            ) : null}
          </section>
          {match ? (
            <>
              <section className="card stack">
                <h2>
                  {name(match.akaEntryId)} / {name(match.aoEntryId)}
                </h2>
                <p>
                  {match.winnerEntryId
                    ? `Ganador confirmado: ${name(match.winnerEntryId)}`
                    : match.operationStatus === 'IN_PROGRESS'
                      ? 'Combate en curso'
                      : 'Pendiente de inicio por el organizador'}
                </p>
              </section>
              {online &&
              !match.winnerEntryId &&
              match.operationStatus === 'IN_PROGRESS' ? (
                <>
                  {discipline === 'KUMITE' ? (
                    <RefereeDesk
                      key={'desk-' + match.id}
                      dojoId={dojoId}
                      tournamentId={tournamentId}
                      match={match}
                      serverTime={data.serverTime}
                      aka={name(match.akaEntryId)}
                      ao={name(match.aoEntryId)}
                      endpoint={`${judgePath(dojoId, tournamentId)}/matches/${match.id}/desk`}
                      onRefresh={() => setRetry((n) => n + 1)}
                    />
                  ) : (
                    <p className="card">
                      Confirma el ganador de kata conforme al reglamento de esta
                      categoría.
                    </p>
                  )}
                  <JudgeResultForm
                    key={'result-' + match.id}
                    dojoId={dojoId}
                    tournamentId={tournamentId}
                    match={match}
                    name={name}
                    refresh={() => setRetry((n) => n + 1)}
                  />
                </>
              ) : null}
            </>
          ) : null}
        </>
      ) : !error && online ? (
        <p>Cargando mesa…</p>
      ) : null}
    </div>
  );
}
function JudgeResultForm({
  dojoId,
  tournamentId,
  match,
  name,
  refresh,
}: {
  dojoId: string;
  tournamentId: string;
  match: TournamentMatch;
  name: (id: string | null) => string;
  refresh: () => void;
}) {
  const online = useNetworkStatus(),
    [winner, setWinner] = useState(''),
    [note, setNote] = useState(''),
    [pending, setPending] = useState<JudgeResult | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const send = async (body: JudgeResult) => {
    if (busy || !online) return;
    setBusy(true);
    setPending(body);
    setError('');
    try {
      await sendJudgeResult(dojoId, tournamentId, match.id, body);
      setPending(null);
      refresh();
    } catch (e) {
      setError(
        apiErrorMessage(e) ??
          'No se pudo confirmar el resultado. Reintenta el mismo envío.',
      );
    } finally {
      setBusy(false);
    }
  };
  const confirm = () => {
    if (
      !winner ||
      note.trim().length < 3 ||
      !window.confirm(
        `¿Confirmar a ${name(winner)} como ganador? El resultado actualizará la llave.`,
      )
    )
      return;
    void send({
      requestId: crypto.randomUUID(),
      expectedVersion: match.refereeVersion ?? 0,
      winnerEntryId: winner,
      note: note.trim(),
    });
  };
  return (
    <section className="card stack">
      <h3>Confirmar resultado del combate</h3>
      {error ? (
        <p role="alert" className="alert error">
          {error}
        </p>
      ) : null}
      <label className="fieldLabel">
        Ganador
        <select
          className="input"
          value={winner}
          disabled={busy || !!pending}
          onChange={(e) => setWinner(e.target.value)}
        >
          <option value="">Seleccionar ganador</option>
          {[match.akaEntryId, match.aoEntryId]
            .filter((id): id is string => !!id)
            .map((id) => (
              <option key={id} value={id}>
                {name(id)}
              </option>
            ))}
        </select>
      </label>
      <label className="fieldLabel">
        Fundamento del resultado
        <input
          className="input"
          maxLength={200}
          value={note}
          disabled={busy || !!pending}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      {pending ? (
        <div className="actionBar">
          <button
            className="button"
            type="button"
            disabled={busy || !online}
            onClick={() => void send(pending)}
          >
            Reintentar confirmación
          </button>
          <button
            className="button ghost"
            type="button"
            disabled={busy}
            onClick={() => {
              setPending(null);
              refresh();
            }}
          >
            Actualizar antes de otro envío
          </button>
        </div>
      ) : (
        <button
          className="button"
          type="button"
          disabled={busy || !online || !winner || note.trim().length < 3}
          onClick={confirm}
        >
          Confirmar ganador y actualizar llave
        </button>
      )}
    </section>
  );
}

import { useEffect, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import PageHeader from '../components/ui/PageHeader';
import {
  functionLabels,
  listFunctions,
  revokeFunction,
  saveFunction,
  type FunctionGrant,
  type FunctionKind,
  type FunctionList,
} from '../services/schoolFunctions.service';
import {
  listTournaments,
  type TournamentSummary,
} from '../services/tournaments.service';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { todayInChile } from '../utils/eventFormat';
import { apiErrorMessage } from '../utils/apiError';
const empty = () => ({
  email: '',
  kind: 'COORDINATOR' as FunctionKind,
  startDate: todayInChile(),
  endDate: '',
  tournamentId: '',
  tatami: '',
});
export default function SchoolFunctionsPage() {
  const { dojoId = '' } = useParams(),
    online = useNetworkStatus();
  const [data, setData] = useState<FunctionList | null>(null),
    [form, setForm] = useState(empty),
    [editing, setEditing] = useState<FunctionGrant | null>(null),
    [tournaments, setTournaments] = useState<TournamentSummary[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    let live = true;
    listFunctions(dojoId)
      .then(async (result) => {
        if (!live) return;
        setData(result);
        setError('');
        if (result.owner) {
          try {
            const rows = await listTournaments(dojoId);
            if (live) setTournaments(rows.filter((row) => row.hosted));
          } catch {
            if (live)
              setError(
                'No se pudo consultar la lista de torneos. Actualiza antes de asignar un juez.',
              );
          }
        }
      })
      .catch((e) => {
        if (live)
          setError(
            apiErrorMessage(e) ??
              'No se pudo consultar la asignación de funciones.',
          );
      });
    return () => {
      live = false;
    };
  }, [dojoId, retry]);
  const reset = () => {
    setEditing(null);
    setForm(empty());
  };
  const edit = (row: FunctionGrant) => {
    setEditing(row);
    setForm({
      email: row.user.email,
      kind: row.kind,
      startDate:
        row.startDate < todayInChile() ? todayInChile() : row.startDate,
      endDate: row.endDate ?? '',
      tournamentId: row.tournament?.id ?? '',
      tatami: row.tatami ?? '',
    });
    setNotice('');
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !online || !data?.owner) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await saveFunction(dojoId, {
        ...form,
        endDate: form.endDate || null,
        tournamentId:
          form.kind === 'TOURNAMENT_JUDGE' ? form.tournamentId : null,
        tatami: form.kind === 'TOURNAMENT_JUDGE' ? form.tatami || null : null,
        expectedVersion: editing?.version ?? null,
      });
      reset();
      setNotice(
        'Función asignada. La persona conserva su cuenta y sus vínculos familiares.',
      );
      setRetry((n) => n + 1);
    } catch (e) {
      setError(apiErrorMessage(e) ?? 'No se pudo guardar la función.');
    } finally {
      setBusy(false);
    }
  };
  const revoke = async (row: FunctionGrant) => {
    if (
      !online ||
      busy ||
      !data?.owner ||
      !window.confirm(
        `¿Retirar la función de ${row.user.name} en esta escuela?`,
      )
    )
      return;
    setBusy(true);
    setError('');
    try {
      await revokeFunction(dojoId, row.id, row.version);
      reset();
      setNotice('Función retirada.');
      setRetry((n) => n + 1);
    } catch (e) {
      setError(apiErrorMessage(e) ?? 'No se pudo retirar la función.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="stack">
      <PageHeader
        title="Asignación de funciones"
        subtitle="El responsable asigna cada función por escuela y vigencia. Las asignaciones se pueden retirar en cualquier momento."
        back={{ to: '/funciones', label: 'Mis funciones' }}
      />
      {!online ? (
        <p className="alert" role="status">
          Necesitas conexión para modificar funciones.
        </p>
      ) : null}
      {error ? (
        <p className="alert error" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? <p role="status">{notice}</p> : null}
      {data?.owner ? (
        <form className="card stack" onSubmit={(event) => void save(event)}>
          <h2>
            {editing ? 'Modificar vigencia o alcance' : 'Asignar una función'}
          </h2>
          <p>
            La persona debe tener una cuenta adulta independiente, fecha de
            nacimiento registrada y correo verificado. No necesita una segunda
            cuenta si ya es apoderado o alumno adulto.
          </p>
          <label className="fieldLabel">
            Correo de la cuenta
            <input
              className="input"
              type="email"
              required
              value={form.email}
              disabled={busy || !!editing}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </label>
          <label className="fieldLabel">
            Función
            <select
              className="input"
              value={form.kind}
              disabled={busy || !!editing}
              onChange={(e) =>
                setForm({ ...form, kind: e.target.value as FunctionKind })
              }
            >
              <option value="COORDINATOR">Coordinación</option>
              <option value="AUDITOR">
                Auditoría y contabilidad · solo consulta
              </option>
              <option value="TOURNAMENT_JUDGE">
                Juez de torneo · temporal
              </option>
            </select>
          </label>
          <div className="formGrid">
            <label className="fieldLabel">
              Desde
              <input
                className="input"
                type="date"
                required
                min={todayInChile()}
                value={form.startDate}
                onChange={(e) =>
                  setForm({ ...form, startDate: e.target.value })
                }
              />
            </label>
            <label className="fieldLabel">
              Hasta{form.kind !== 'TOURNAMENT_JUDGE' ? ' (opcional)' : ''}
              <input
                className="input"
                type="date"
                min={form.startDate}
                required={form.kind === 'TOURNAMENT_JUDGE'}
                value={form.endDate}
                onChange={(e) => setForm({ ...form, endDate: e.target.value })}
              />
            </label>
          </div>
          {form.kind === 'TOURNAMENT_JUDGE' ? (
            <>
              <label className="fieldLabel">
                Torneo organizado por esta escuela
                <select
                  className="input"
                  required
                  disabled={!!editing}
                  value={form.tournamentId}
                  onChange={(e) =>
                    setForm({ ...form, tournamentId: e.target.value })
                  }
                >
                  <option value="">Seleccionar torneo</option>
                  {tournaments.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.title}
                    </option>
                  ))}
                </select>
              </label>
              <label className="fieldLabel">
                Tatami (vacío: todos los del torneo)
                <input
                  className="input"
                  maxLength={40}
                  value={form.tatami}
                  onChange={(e) => setForm({ ...form, tatami: e.target.value })}
                />
              </label>
              <p>
                Puede operar el marcador y confirmar ganadores de los combates
                asignados. El organizador prepara las categorías e inicia los
                combates.
              </p>
            </>
          ) : form.kind === 'AUDITOR' ? (
            <p>
              Acceso de consulta a informes, movimientos de caja y actividad
              administrativa. No permite modificar datos ni consultar
              observaciones privadas.
            </p>
          ) : (
            <p>
              Consulta informes, calendario y equipo de las escuelas asignadas.
              La asignación de funciones y las decisiones docentes siguen a
              cargo del responsable.
            </p>
          )}
          <div className="actionBar">
            <button className="button" disabled={busy || !online} type="submit">
              {busy ? 'Guardando…' : 'Guardar asignación'}
            </button>
            {editing ? (
              <button
                className="button ghost"
                type="button"
                disabled={busy}
                onClick={reset}
              >
                Cancelar edición
              </button>
            ) : null}
          </div>
        </form>
      ) : data ? (
        <p className="card">
          Consulta de funciones. La asignación y el retiro corresponden al
          responsable de la escuela.
        </p>
      ) : null}
      <section className="card stack">
        <h2>Funciones registradas</h2>
        <button
          className="button ghost"
          type="button"
          disabled={busy || !online}
          onClick={() => setRetry((n) => n + 1)}
        >
          Actualizar lista
        </button>
        {data?.grants.length ? (
          data.grants.map((row) => (
            <article className="stack" key={row.id}>
              <h3>{row.user.name}</h3>
              <p>
                {row.user.email} · {functionLabels[row.kind]}
              </p>
              <p>
                {row.startDate} a {row.endDate ?? 'sin fecha de término'}
                {row.revokedAt ? ' · Retirada' : ''}
                {row.tournament ? ` · ${row.tournament.title}` : ''}
                {row.tatami ? ` · Tatami ${row.tatami}` : ''}
              </p>
              {data.owner ? (
                <div className="actionBar">
                  <button
                    className="button ghost"
                    type="button"
                    disabled={busy || !online}
                    onClick={() => edit(row)}
                  >
                    {row.revokedAt ? 'Volver a asignar' : 'Editar'}
                  </button>
                  {!row.revokedAt ? (
                    <button
                      className="button secondary"
                      type="button"
                      disabled={busy || !online}
                      onClick={() => void revoke(row)}
                    >
                      Retirar función
                    </button>
                  ) : null}
                </div>
              ) : null}
            </article>
          ))
        ) : (
          <p>{data ? 'Sin funciones adicionales registradas.' : 'Cargando…'}</p>
        )}
      </section>
    </div>
  );
}

import { useCallback, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import LoadingCard from '../components/ui/LoadingCard';
import PageHeader from '../components/ui/PageHeader';
import { useAsyncResource } from '../hooks/useAsyncResource';
import { schoolBack } from '../platform/routes';
import { normalizeToolSearch } from '../platform/schoolTools';
import {
  closeRenewalSeason, createRenewalSeason, getRenewalSeason, listRenewalSeasons, renewalDecisionLabel,
  type RenewalDecision, type RenewalSeason,
} from '../services/enrollmentRenewals.service';
import { apiErrorMessage } from '../utils/apiError';
import { formatEventDay, todayInChile } from '../utils/eventFormat';

const seasonStatus: Record<RenewalSeason['status'], string> = {
  OPEN: 'Abierta', SCHEDULED: 'Programada', CLOSED: 'Cerrada',
};

export default function RenewalSeasonsPage() {
  const { dojoId = '' } = useParams();
  return <RenewalSeasons key={dojoId} dojoId={dojoId} />;
}

function RenewalSeasons({ dojoId }: { dojoId: string }) {
  const today = todayInChile();
  const [formOpen, setFormOpen] = useState(false);
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState('');
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [actionError, setActionError] = useState('');
  const [filter, setFilter] = useState<RenewalDecision | 'PENDING' | 'ALL'>('ALL');
  const [search, setSearch] = useState('');
  const loadSeasons = useCallback(() => listRenewalSeasons(dojoId), [dojoId]);
  const seasons = useAsyncResource(loadSeasons, !!dojoId, revision);
  const active = seasons.data?.find(season => season.id === selected)
    ?? seasons.data?.find(season => season.status === 'OPEN')
    ?? seasons.data?.[0];
  const activeId = active?.id ?? '';
  const loadSeason = useCallback(() => getRenewalSeason(dojoId, activeId), [dojoId, activeId]);
  const detail = useAsyncResource(loadSeason, !!activeId, revision);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setPending(true);
    setActionError('');
    setMessage('');
    try {
      const season = await createRenewalSeason(dojoId, {
        title: String(fields.get('title')).trim(),
        startsOn: String(fields.get('startsOn')),
        endsOn: String(fields.get('endsOn')),
      });
      setSelected(season.id);
      setFormOpen(false);
      setMessage('Temporada guardada.');
      setRevision(value => value + 1);
    } catch (error) {
      setActionError(apiErrorMessage(error) ?? 'No se pudo crear la temporada.');
    } finally {
      setPending(false);
    }
  }

  async function close() {
    if (!active || !window.confirm(`¿Cerrar «${active.title}»? Ya no se podrán enviar ni cambiar respuestas.`)) return;
    setPending(true);
    setActionError('');
    setMessage('');
    try {
      await closeRenewalSeason(dojoId, active.id);
      setMessage('Temporada cerrada.');
      setRevision(value => value + 1);
    } catch (error) {
      setActionError(apiErrorMessage(error) ?? 'No se pudo cerrar la temporada.');
    } finally {
      setPending(false);
    }
  }

  const responses = detail.data?.responses ?? [];
  const confirmed = responses.filter(row => row.decision === 'CONTINUE').length;
  const declined = responses.filter(row => row.decision === 'DECLINE').length;
  const filtered = responses.filter(row =>
    (filter === 'ALL' || (row.decision ?? 'PENDING') === filter) &&
    normalizeToolSearch(row.name).includes(normalizeToolSearch(search)),
  );

  return <div className="screen stack">
    <PageHeader title="Renovación de matrícula" back={schoolBack(dojoId)}
      subtitle="Consulta quién continuará en la escuela la próxima temporada."
      action={!formOpen && <button className="button" type="button" onClick={() => setFormOpen(true)}>Nueva temporada</button>} />
    {formOpen && <form className="card formGrid" onSubmit={create}>
      <h2>Crear temporada</h2>
      <p>Durante el plazo indicado, la solicitud aparecerá en el inicio de quienes estén matriculados al guardar la temporada.</p>
      <label className="fieldLabel">Nombre de la temporada
        <input className="input" name="title" required maxLength={100} placeholder="Temporada 2027" />
      </label>
      <label className="fieldLabel">Primer día para responder
        <input className="input" name="startsOn" type="date" required min={today} defaultValue={today} />
      </label>
      <label className="fieldLabel">Último día para responder
        <input className="input" name="endsOn" type="date" required min={today} />
      </label>
      <div className="actionList">
        <button className="button" disabled={pending}>Guardar temporada</button>
        <button className="button secondary" type="button" disabled={pending} onClick={() => { setFormOpen(false); setActionError(''); }}>Cancelar</button>
      </div>
    </form>}
    {message && <p className="alert" role="status">{message}</p>}
    {actionError && <p className="alert error" role="alert">{actionError}</p>}
    {seasons.loading && <LoadingCard message="Cargando temporadas…" />}
    {(seasons.error || detail.error) && <div className="alert error" role="alert">
      {apiErrorMessage(seasons.error || detail.error) ?? 'No se pudo cargar la renovación.'}
      <button className="button secondary" type="button" onClick={() => setRevision(value => value + 1)}>Reintentar</button>
    </div>}
    {seasons.data?.length === 0 && <p>Aún no hay temporadas de renovación.</p>}
    {active && <section className="card stack">
      <label className="fieldLabel">Temporada
        <select className="input" value={active.id} onChange={event => { setSelected(event.target.value); setFilter('ALL'); setSearch(''); }}>
          {seasons.data?.map(season => <option key={season.id} value={season.id}>{season.title} · {season.startsOn} · {seasonStatus[season.status]}</option>)}
        </select>
      </label>
      <p>{seasonStatus[active.status]} · {formatEventDay(active.startsOn)} al {formatEventDay(active.endsOn)} · {active.invited} alumnos convocados</p>
      {active.status !== 'CLOSED' && <button className="button secondary" type="button" disabled={pending} onClick={() => void close()}>Cerrar plazo</button>}
    </section>}
    {detail.loading && <LoadingCard message="Cargando respuestas…" />}
    {detail.data && <section className="stack">
      <h2>Respuestas</h2>
      <p>Continuidad confirmada: {confirmed} · No continuará: {declined} · Sin respuesta: {responses.length - confirmed - declined}</p>
      <div className="card formGrid">
        <label className="fieldLabel">Buscar alumno<input className="input" type="search" value={search} onChange={event => setSearch(event.target.value)} /></label>
        <label className="fieldLabel">Filtrar por respuesta
          <select className="input" value={filter} onChange={event => setFilter(event.target.value as typeof filter)}>
            <option value="ALL">Todas</option><option value="PENDING">Sin respuesta</option>
            <option value="CONTINUE">Confirmadas</option><option value="DECLINE">No continuará</option>
          </select>
        </label>
      </div>
      {!filtered.length && <p>No hay alumnos con estos filtros.</p>}
      <ul className="stack">
        {filtered.map(row => <li key={row.studentId}>
          <strong>{row.name}</strong><br />
          <span>{row.decision ? renewalDecisionLabel[row.decision] : 'Sin respuesta'}</span>
          {row.respondedAt && <> · <time dateTime={row.respondedAt}>{formatEventDay(todayInChile(new Date(row.respondedAt)))}</time></>}
        </li>)}
      </ul>
    </section>}
  </div>;
}

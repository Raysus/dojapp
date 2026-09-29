import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import EmptyState from '../components/ui/EmptyState';
import LoadingCard from '../components/ui/LoadingCard';
import PageHeader from '../components/ui/PageHeader';
import { IconDojo } from '../components/icons';
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus';
import { professorDojoPath } from '../platform/routes';
import { medalsText } from '../platform/tournament';
import { createTournament, listTournaments, type TournamentSummary } from '../services/tournaments.service';
import { apiErrorMessage } from '../utils/apiError';

const emptyForm = { title: '', date: '', place: '', hosted: false };

export default function DojoTournaments() {
  const { dojoId } = useParams();
  const navigate = useNavigate();
  const [rows, setRows] = useState<TournamentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);

  useEffect(() => {
    if (!dojoId) return;
    let alive = true;
    listTournaments(dojoId)
      .then(data => alive && setRows(data))
      .catch(e => alive && setError(getNetworkErrorMessage(e) ?? 'No se pudieron cargar los torneos.'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [dojoId]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!dojoId) return;
    setSaving(true);
    setError(null);
    try {
      const { id } = await createTournament(dojoId, {
        title: form.title.trim(),
        date: form.date,
        place: form.place.trim() || undefined,
        hosted: form.hosted,
      });
      navigate(`/dojos/${dojoId}/torneos/${id}`);
    } catch (err) {
      setError(apiErrorMessage(err) ?? getNetworkErrorMessage(err) ?? 'No se pudo crear el torneo.');
      setSaving(false);
    }
  };

  return (
    <div className="stack">
      <PageHeader
        title="Torneos"
        subtitle="Inscribe a tus alumnos, arma categorías y llaves, y deja las medallas en su historial."
        action={
          <Link className="link" to={dojoId ? professorDojoPath(dojoId) : '/professor'}>
            ← Volver
          </Link>
        }
      />

      {error ? (
        <div className="alert error" role="alert">
          {error}
        </div>
      ) : null}

      <form className="card" onSubmit={e => void onSubmit(e)}>
        <h3>Nuevo torneo</h3>
        <div className="formGrid" style={{ marginTop: 12 }}>
          <label className="fieldLabel">
            Nombre
            <input
              className="input"
              required
              minLength={2}
              maxLength={120}
              placeholder="Copa Primavera"
              value={form.title}
              onChange={e => setForm({ ...form, title: e.target.value })}
            />
          </label>
          <label className="fieldLabel">
            Fecha
            <input
              className="input"
              type="date"
              required
              value={form.date}
              onChange={e => setForm({ ...form, date: e.target.value })}
            />
          </label>
          <label className="fieldLabel">
            Lugar
            <input
              className="input"
              maxLength={160}
              placeholder="Gimnasio municipal"
              value={form.place}
              onChange={e => setForm({ ...form, place: e.target.value })}
            />
          </label>
        </div>
        <fieldset className="choiceRow">
          <legend className="fieldLabel">¿Quién lo organiza?</legend>
          <label>
            <input type="radio" name="hosted" checked={!form.hosted} onChange={() => setForm({ ...form, hosted: false })} />
            Otro club o federación: inscribo a mis alumnos y anoto sus resultados
          </label>
          <label>
            <input type="radio" name="hosted" checked={form.hosted} onChange={() => setForm({ ...form, hosted: true })} />
            Mi escuela: armo categorías y llaves, con invitados de otros clubes
          </label>
        </fieldset>
        <div className="actionBar">
          <button className="button" type="submit" disabled={saving}>
            {saving ? 'Creando…' : 'Crear torneo'}
          </button>
        </div>
      </form>

      {loading ? (
        <LoadingCard message="Cargando torneos…" />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<IconDojo />}
          title="Aún no hay torneos"
          description="Crea el primero arriba. Las medallas quedan en la ficha de cada alumno."
        />
      ) : (
        <div className="card">
          <h3>Historial</h3>
          <ul className="tournamentList">
            {rows.map(t => (
              <li key={t.id}>
                <Link to={`/dojos/${dojoId}/torneos/${t.id}`} className="tournamentList-link">
                  <strong>{t.title}</strong>
                  <span className="muted">
                    {new Date(`${t.date}T12:00:00`).toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' })}
                    {t.place ? ` · ${t.place}` : ''}
                    {t.hosted ? ' · organizado por la escuela' : ''}
                  </span>
                  <span className="muted">
                    {t.competitors} {t.competitors === 1 ? 'alumno' : 'alumnos'} · {medalsText(t.medals)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

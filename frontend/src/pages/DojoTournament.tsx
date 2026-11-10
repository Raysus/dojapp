import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import BracketView from '../components/tournament/BracketView';
import CategoryForm from '../components/tournament/CategoryForm';
import EntriesPanel from '../components/tournament/EntriesPanel';
import TournamentLivePanel from '../components/tournament/TournamentLivePanel';
import LoadingCard from '../components/ui/LoadingCard';
import PageHeader from '../components/ui/PageHeader';
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus';
import { useSchoolManager } from '../hooks/useSchoolManager';
import { categoryRuleText, DISCIPLINE_LABEL, medalTable } from '../platform/tournament';
import { getDojoGrades } from '../services/dojos.service';
import { getStudentsByDojo, type DojoStudentListItem } from '../services/students.service';
import {
  addCategory,
  addEntries,
  deleteTournament,
  drawBracket,
  getTournament,
  removeCategory,
  removeEntry,
  setMatchResult,
  updateEntry,
  operateMatch,
  type TournamentDetail,
} from '../services/tournaments.service';
import { apiErrorMessage } from '../utils/apiError';

type Tab = 'entries' | 'categories' | 'medals' | 'live';

export default function DojoTournament() {
  const { dojoId = '', tournamentId = '' } = useParams();
  const canManage = useSchoolManager(dojoId);
  const navigate = useNavigate();
  const [detail, setDetail] = useState<TournamentDetail | null>(null);
  const [students, setStudents] = useState<DojoStudentListItem[]>([]);
  const [grades, setGrades] = useState<Array<{ id: string; name: string; order: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('entries');

  useEffect(() => {
    let alive = true;
    Promise.all([getTournament(dojoId, tournamentId), getStudentsByDojo(dojoId), getDojoGrades(dojoId).catch(() => [])])
      .then(([t, s, g]) => {
        if (!alive) return;
        setDetail(t);
        setStudents(s);
        setGrades(g);
        setTab(t.hosted && t.categories.length ? 'categories' : 'entries');
      })
      .catch(e => alive && setError(getNetworkErrorMessage(e) ?? 'No se pudo cargar el torneo.'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [dojoId, tournamentId]);

  const run = async (action: () => Promise<TournamentDetail>, fallback: string) => {
    setBusy(true);
    setError(null);
    try {
      setDetail(await action());
      return true;
    } catch (e) {
      setError(apiErrorMessage(e) ?? getNetworkErrorMessage(e) ?? fallback);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const table = useMemo(() => (detail ? medalTable(detail.entries, 'Mi escuela') : []), [detail]);

  if (loading) return <LoadingCard message="Cargando torneo…" />;
  if (!detail) {
    return (
      <div className="stack">
        <div className="alert error">{error ?? 'Torneo no encontrado'}</div>
        <Link className="link" to={`/dojos/${dojoId}/torneos`}>
          ← Torneos
        </Link>
      </div>
    );
  }

  const onDelete = async () => {
    if (!window.confirm(`¿Borrar «${detail.title}»? Se pierden inscripciones, llaves y medallas.`)) return;
    try {
      await deleteTournament(dojoId, tournamentId);
      navigate(`/dojos/${dojoId}/torneos`);
    } catch (e) {
      setError(apiErrorMessage(e) ?? 'No se pudo borrar el torneo.');
    }
  };

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: 'entries', label: `Inscritos (${detail.entries.length})` },
    { id: 'categories', label: detail.hosted ? 'Categorías y llaves' : `Categorías (${detail.categories.length})` },
    { id: 'medals', label: 'Medallero' },
    ...(detail.hosted ? [{ id: 'live' as const, label: 'Mesa en vivo' }] : []),
  ];

  return (
    <div className="stack">
      <PageHeader
        title={detail.title}
        subtitle={[
          new Date(`${detail.date}T12:00:00`).toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' }),
          detail.place,
          detail.hosted ? 'Organiza la escuela' : 'Torneo externo',
        ]
          .filter(Boolean)
          .join(' · ')}
        action={
          <Link className="link" to={`/dojos/${dojoId}/torneos`}>
            ← Torneos
          </Link>
        }
      />

      {error ? (
        <div className="alert error" role="alert">
          {error}
        </div>
      ) : null}

      <div className="segmented" role="tablist" aria-label="Secciones del torneo">
        {tabs.map(t => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={tab === t.id ? 'is-active' : undefined}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'entries' ? (
        <EntriesPanel
          tournament={detail}
          students={students}
          busy={busy}
          onAddStudents={data => run(() => addEntries(dojoId, tournamentId, data), 'No se pudo inscribir.')}
          onAddGuest={({ name, clubName, ...rest }) =>
            run(() => addEntries(dojoId, tournamentId, { guest: { name, clubName }, ...rest }), 'No se pudo agregar al invitado.')
          }
          onUpdate={(entry, patch) => void run(() => updateEntry(dojoId, tournamentId, entry.id, patch), 'No se pudo guardar.')}
          onRemove={entry => {
            if (window.confirm(`¿Quitar a ${entry.name} del torneo?`)) {
              void run(() => removeEntry(dojoId, tournamentId, entry.id), 'No se pudo quitar.');
            }
          }}
        />
      ) : null}

      {tab === 'live' ? <TournamentLivePanel dojoId={dojoId} tournamentId={tournamentId} detail={detail} busy={busy}
        onOperate={(matchId, input) => run(() => operateMatch(dojoId, tournamentId, matchId, input), 'No se pudo actualizar la mesa.')}
        onWinner={(matchId, winnerEntryId) => run(() => setMatchResult(dojoId, tournamentId, matchId, { winnerEntryId, expectedRefereeVersion: detail.categories.flatMap(c=>c.matches).find(m=>m.id===matchId)?.refereeVersion }), 'No se pudo guardar el resultado.')}
        onRefresh={() => { void run(() => getTournament(dojoId, tournamentId), 'No se pudo actualizar el torneo.'); }}
      /> : null}

      {tab === 'categories' ? (
        <>
          <div className="card">
            <h3>Nueva categoría</h3>
            <p className="muted" style={{ marginTop: 4 }}>
              Elige reglas de categoría y formato. Las categorías automáticas solo se asignan si existe una única coincidencia.
            </p>
            <CategoryForm
              grades={grades}
              busy={busy}
              onSubmit={data => run(() => addCategory(dojoId, tournamentId, data), 'No se pudo crear la categoría.')}
            />
          </div>
          {detail.categories.map(c => (
            <div key={c.id} className="card">
              <div className="dojo-cardHeader">
                <div>
                  <h3 style={{ margin: 0 }}>{c.name}</h3>
                  <p className="muted" style={{ margin: '4px 0 0' }}>
                    {[DISCIPLINE_LABEL[c.discipline], categoryRuleText(c)].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <button
                  className="button small ghost"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm(`¿Borrar la categoría «${c.name}»? Sus competidores quedan sin categoría.`)) {
                      void run(() => removeCategory(dojoId, tournamentId, c.id), 'No se pudo borrar la categoría.');
                    }
                  }}
                >
                  Borrar
                </button>
              </div>
              {detail.hosted ? (
                <BracketView
                  category={c}
                  entries={detail.entries}
                  busy={busy}
                  onDraw={force => void run(() => drawBracket(dojoId, tournamentId, c.id, force), 'No se pudo sortear la llave.')}
                  onPick={(match, winnerEntryId) =>
                    void run(() => setMatchResult(dojoId, tournamentId, match.id, { winnerEntryId, expectedRefereeVersion: match.refereeVersion }), 'No se pudo guardar el combate.')
                  }
                />
              ) : (
                <p className="muted">
                  {detail.entries.filter(e => e.categoryId === c.id).length} inscritos. Anota las medallas en «Inscritos».
                </p>
              )}
            </div>
          ))}
        </>
      ) : null}

      {tab === 'medals' ? (
        <div className="card">
          <h3>Medallero</h3>
          {table.length === 0 ? (
            <p className="muted">Todavía no hay medallas.</p>
          ) : (
            <div className="tableWrap">
              <table className="dataTable">
                <thead>
                  <tr>
                    <th>Club</th>
                    <th>Oro</th>
                    <th>Plata</th>
                    <th>Bronce</th>
                  </tr>
                </thead>
                <tbody>
                  {table.map(row => (
                    <tr key={row.club}>
                      <td>{row.club}</td>
                      <td>{row.gold}</td>
                      <td>{row.silver}</td>
                      <td>{row.bronze}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      {canManage && <div className="actionBar">
        <button className="button ghost" type="button" onClick={() => void onDelete()}>
          Borrar torneo
        </button>
      </div>}
    </div>
  );
}

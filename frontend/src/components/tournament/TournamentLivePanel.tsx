import RefereeDesk from './RefereeDesk';
import PublicScreenControls from './PublicScreenControls';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { MatchOperationInput, TournamentDetail, TournamentMatch } from '../../services/tournaments.service';

const STATUS: Record<string, string> = { PENDING: 'Pendiente', CALLED: 'Llamado', IN_PROGRESS: 'En curso', FINISHED: 'Finalizado' };
export default function TournamentLivePanel({ dojoId, tournamentId, detail, busy, onOperate, onWinner, onRefresh }: {
  dojoId: string; tournamentId: string; detail: TournamentDetail; busy: boolean;
  onOperate: (matchId: string, input: MatchOperationInput) => Promise<boolean>;
  onWinner: (matchId: string, winnerId: string) => Promise<boolean>;
  onRefresh: () => void;
}) {
  const [deskId,setDeskId] = useState<string|null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState({ tatami: '', time: '', duration: '5' });
  const entries = useMemo(() => new Map(detail.entries.map(entry => [entry.id, entry])), [detail.entries]);
  const matches = detail.categories.flatMap(category => category.matches.map(match => ({ ...match, categoryName: category.name, discipline: category.discipline })))
    .sort((a, b) => (a.scheduledTime ?? '99:99').localeCompare(b.scheduledTime ?? '99:99') || a.categoryName.localeCompare(b.categoryName) || a.round - b.round || a.slot - b.slot);
  useEffect(() => {
    const timer = window.setInterval(() => { if (!busy && document.visibilityState === 'visible') onRefresh(); }, 15000);
    return () => window.clearInterval(timer);
  }, [busy, onRefresh]);
  const edit = (match: TournamentMatch) => {
    setEditing(match.id); setForm({ tatami: match.tatami ?? '', time: match.scheduledTime ?? '', duration: String(match.durationMinutes ?? 5) });
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault(); if (!editing) return;
    if (await onOperate(editing, { tatami: form.tatami.trim() || null, scheduledTime: form.time || null, durationMinutes: Number(form.duration) })) setEditing(null);
  };
  return <section className="card stack">
    <h3>Mesa de torneo en vivo</h3>
    <PublicScreenControls dojoId={dojoId} tournamentId={tournamentId}/>
    <p className="muted">Programa bloques de tatami, llama a los competidores e inicia cada combate. Se actualiza cada 15 segundos. El bloque reservado incluye la operación de mesa y se puede ajustar.</p>
    <button className="button secondary" type="button" disabled={busy} onClick={onRefresh}>Actualizar mesa</button>
    {editing ? <form className="stack" onSubmit={event => void submit(event)}>
      <label>Tatami<input className="input" maxLength={30} value={form.tatami} onChange={e => setForm(prev => ({ ...prev, tatami: e.target.value }))} /></label>
      <label>Hora programada<input className="input" type="time" value={form.time} onChange={e => setForm(prev => ({ ...prev, time: e.target.value }))} /></label>
      <label>Bloque reservado (minutos)<input className="input" type="number" min={1} max={120} required value={form.duration} onChange={e => setForm(prev => ({ ...prev, duration: e.target.value }))} /></label>
      <div className="actionBar"><button className="button" disabled={busy}>Guardar programación</button><button className="button ghost" type="button" onClick={() => setEditing(null)}>Cancelar edición</button></div>
    </form> : null}
    <ul className="content-list">{matches.map(match => {
      const aka = match.akaEntryId ? entries.get(match.akaEntryId) : null;
      const ao = match.aoEntryId ? entries.get(match.aoEntryId) : null;
      const status = match.winnerEntryId ? 'FINISHED' : match.operationStatus ?? 'PENDING';
      const ready = Boolean(aka && ao && match.tatami && !match.winnerEntryId);
      return <li key={match.id} className="stack" style={{ padding: 12 }}>
        <strong>{match.categoryName} · Ronda {match.round} · Combate {match.slot + 1}</strong>
        <span>{aka ? `#${aka.publicNumber ?? '—'} ${aka.name}` : 'Por definir'} vs. {ao ? `#${ao.publicNumber ?? '—'} ${ao.name}` : 'Por definir'}</span>
        <span className="muted">{match.tatami ? `Tatami ${match.tatami}` : 'Sin tatami'} · {match.scheduledTime ?? 'Sin hora'} · {match.durationMinutes ?? 5} min</span>
        <span className="pill">{STATUS[status] ?? status}</span>
        <div className="actionBar">
          {aka && ao && match.discipline==='KUMITE' ? <button className="button secondary small" disabled={busy} onClick={()=>setDeskId(deskId===match.id?null:match.id)}>{deskId===match.id?'Cerrar control de combate':'Abrir control de combate'}</button> : null}
          <button className="button ghost small" type="button" disabled={busy} onClick={() => edit(match)}>Programar</button>
          {status === 'PENDING' ? <button className="button secondary small" type="button" disabled={busy || !ready} onClick={() => void onOperate(match.id, { operationStatus: 'CALLED' })}>Llamar competidores</button> : null}
          {status === 'CALLED' ? <button className="button small" type="button" disabled={busy || !ready} onClick={() => void onOperate(match.id, { operationStatus: 'IN_PROGRESS' })}>Iniciar combate</button> : null}
          {status === 'CALLED' || status === 'IN_PROGRESS' ? <button className="button ghost small" type="button" disabled={busy} onClick={() => void onOperate(match.id, { operationStatus: 'PENDING' })}>Volver a pendiente</button> : null}
          {status === 'IN_PROGRESS' && aka && ao ? [aka, ao].map(entry => <button className="button secondary small" type="button" key={entry.id} disabled={busy} onClick={() => {
            if (window.confirm(`¿Confirmar a ${entry.name} como ganador de este combate?`)) void onWinner(match.id, entry.id);
          }}>Ganó {entry.name}</button>) : null}
        </div>
        {status === 'PENDING' && aka && ao && !match.tatami && <p className="muted">Programa el tatami para poder llamar a los competidores.</p>}
        {deskId===match.id && aka && ao ? <RefereeDesk dojoId={dojoId} tournamentId={tournamentId} match={match} serverTime={detail.serverTime} aka={aka.name} ao={ao.name} onRefresh={onRefresh}/> : null}
      </li>;
    })}</ul>
    {!matches.length ? <p>Genera las llaves de las categorías para comenzar.</p> : null}
  </section>;
}

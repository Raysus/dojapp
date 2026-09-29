import { isBye, matchesByRound, PLACE_LABEL, scoreboardLink } from '../../platform/tournament'
import type { TournamentCategory, TournamentEntry, TournamentMatch } from '../../services/tournaments.service'

type Props = {
  category: TournamentCategory
  entries: TournamentEntry[]
  busy: boolean
  onDraw: (force: boolean) => void
  onPick: (match: TournamentMatch, winnerEntryId: string | null) => void
}

export default function BracketView({ category, entries, busy, onDraw, onPick }: Props) {
  const inCategory = entries.filter(e => e.categoryId === category.id)
  const byId = new Map(entries.map(e => [e.id, e]))
  const rounds = matchesByRound(category.matches)
  const hasResults = category.matches.some(m => m.winnerEntryId && !isBye(m))
  const podium = inCategory.filter(e => e.place).sort((a, b) => (a.place ?? 9) - (b.place ?? 9))

  const draw = () => {
    if (hasResults && !window.confirm('La llave ya tiene resultados. ¿Sortearla de nuevo y borrar esos resultados?')) return
    onDraw(hasResults)
  }

  const fighter = (match: TournamentMatch, side: 'aka' | 'ao') => {
    const id = side === 'aka' ? match.akaEntryId : match.aoEntryId
    const entry = id ? byId.get(id) : undefined
    const won = Boolean(id) && match.winnerEntryId === id
    const decidable = Boolean(match.akaEntryId && match.aoEntryId)
    return (
      <button
        type="button"
        className={`bracketFighter bracketFighter--${side}${won ? ' is-winner' : ''}`}
        disabled={busy || !entry || !decidable}
        aria-pressed={won}
        onClick={() => id && onPick(match, won ? null : id)}
      >
        <span className="bracketFighter-name">{entry?.name ?? (side === 'ao' && isBye(match) ? 'pasa directo' : '—')}</span>
        {entry?.clubName ? <span className="bracketFighter-club">{entry.clubName}</span> : null}
      </button>
    )
  }

  return (
    <div className="bracket">
      <div className="bracket-head">
        <span className="muted">
          {inCategory.length} {inCategory.length === 1 ? 'competidor' : 'competidores'}
        </span>
        <button className="button small secondary" type="button" disabled={busy || inCategory.length < 2} onClick={draw}>
          {category.matches.length ? 'Volver a sortear' : 'Sortear llave'}
        </button>
      </div>

      {category.matches.length === 0 ? (
        <p className="muted">
          {inCategory.length < 2
            ? 'Inscribe al menos 2 competidores en esta categoría.'
            : 'Cuando estén todos inscritos, sortea la llave. Los que sobran pasan directo a la segunda ronda.'}
        </p>
      ) : (
        <>
          <div className="bracket-rounds" style={{ gridTemplateColumns: `repeat(${rounds.length}, minmax(170px, 1fr))` }}>
            {rounds.map(r => (
              <div key={r.round} className="bracket-round">
                <div className="bracket-roundLabel">{r.label}</div>
                {r.matches.map(m => {
                  const aka = m.akaEntryId ? byId.get(m.akaEntryId) : undefined
                  const ao = m.aoEntryId ? byId.get(m.aoEntryId) : undefined
                  return (
                    <div key={m.id} className="bracketMatch">
                      {fighter(m, 'aka')}
                      {fighter(m, 'ao')}
                      {aka && ao && !m.winnerEntryId ? (
                        <a
                          className="bracketMatch-board"
                          href={scoreboardLink(category.discipline, category.name, aka, ao)}
                          target="_blank"
                          rel="noopener"
                        >
                          Abrir marcador
                        </a>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
          <p className="muted bracket-hint">Toca al ganador de cada combate. Tócalo de nuevo para corregir.</p>
        </>
      )}

      {podium.length ? (
        <ol className="podium">
          {podium.map(e => (
            <li key={e.id} className={`podium-${e.place}`}>
              <span className="pill">{PLACE_LABEL[e.place ?? 0]}</span> {e.name}
              {e.clubName ? <span className="muted"> · {e.clubName}</span> : null}
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  )
}

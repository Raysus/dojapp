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

  const exportSchedule = () => {
    const safe = (value: string) => {
      const guarded = /^[=+\-@]/.test(value) ? `'${value}` : value
      return `"${guarded.replaceAll('"', '""')}"`
    }
    let boutNumber = 0
    const rows = [
      ['Orden', 'Ronda', 'Categoría', 'Modalidad', 'Aka', 'Ao', 'Ganador', 'Tatami', 'Hora'],
      ...rounds.flatMap(round => round.matches.map(match => {
        const aka = match.akaEntryId ? byId.get(match.akaEntryId)?.name ?? '' : ''
        const ao = match.aoEntryId ? byId.get(match.aoEntryId)?.name ?? '' : ''
        const winner = match.winnerEntryId ? byId.get(match.winnerEntryId)?.name ?? '' : ''
        return [String(++boutNumber), category.format === 'ROUND_ROBIN' ? `Fecha ${round.round}` : round.label, category.name, category.discipline, aka, ao, winner, match.tatami ?? '', match.scheduledTime ?? '']
      })),
    ]
    const csv = `\uFEFF${rows.map(row => row.map(safe).join(';')).join('\r\n')}`
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `${category.name.replace(/[^\p{L}\p{N}-]+/gu, '-')}-programa.csv`
    anchor.click()
    URL.revokeObjectURL(url)
  }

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
          {category.format === 'ROUND_ROBIN'
            ? category.matches.length ? 'Volver a programar' : 'Programar fechas'
            : category.matches.length ? 'Volver a sortear' : 'Sortear llave'}
        </button>
        {category.matches.length ? <button className="button small ghost" type="button" onClick={exportSchedule}>Exportar programa</button> : null}
      </div>

      {category.matches.length === 0 ? (
        <p className="muted">
          {inCategory.length < 2
            ? 'Inscribe al menos 2 competidores en esta categoría.'
            : 'Cuando estén todos inscritos, sortea la llave. Los que sobran pasan directo a la segunda ronda.'}
        </p>
      ) : (
        <>
          {category.format === 'ROUND_ROBIN' ? <p className="muted">Cada competidor se enfrenta una vez con cada rival. El medallero se define manualmente en «Inscritos» según el reglamento del torneo.</p> : null}
          <div className="bracket-rounds" style={{ gridTemplateColumns: `repeat(${rounds.length}, minmax(170px, 1fr))` }}>
          {rounds.map(r => (
            <div key={r.round} className="bracket-round">
                <div className="bracket-roundLabel">{category.format === 'ROUND_ROBIN' ? `Fecha ${r.round}` : r.label}</div>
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
                          Abrir marcador en otra pantalla
                        </a>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
          <p className="muted bracket-hint">El marcador se abre aparte. Al terminar, vuelve aquí y toca al ganador para avanzar la llave; tócalo de nuevo para corregir.</p>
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

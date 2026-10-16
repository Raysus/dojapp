import { useEffect, useState } from 'react'
import { getMyBudo, type BudoBook } from '../services/budo.service'
import { getMyTournaments, type TournamentResults } from '../services/tournaments.service'
import { BUDO_KIND_LABEL, medalsText, PLACE_LABEL } from '../platform/tournament'

const shortDate = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' })

export default function MyBudoCard() {
  const [results, setResults] = useState<TournamentResults | null>(null)
  const [book, setBook] = useState<BudoBook | null>(null)

  useEffect(() => {
    let alive = true
    void getMyTournaments()
      .then(r => alive && setResults(r))
      .catch(() => undefined)
    void getMyBudo()
      .then(b => alive && setBook(b))
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [])

  return <BudoBookCard results={results} book={book} />;
}

export function BudoBookCard({
  results,
  book,
}: {
  results: TournamentResults | null;
  book: BudoBook | null;
}) {
  const tournaments = results?.results ?? [];
  const records = book?.records ?? [];
  if (!tournaments.length && !records.length) return null;

  return (
    <div className="card" id="libreta">
      <h3>Mi libreta de budo</h3>
      {tournaments.length && results ? (
        <>
          <h4 style={{ marginTop: 10 }}>Torneos · {medalsText(results.medals)}</h4>
          <ul className="timeline compact">
            {tournaments.slice(0, 10).map(r => (
              <li key={r.id}>
                <span className="timeline-title">{r.place ? PLACE_LABEL[r.place] : 'Participaste'}</span>
                <span className="muted">
                  {' '}
                  · {r.title}
                  {r.category ? ` · ${r.category}` : ''} · {shortDate(r.date)}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {records.length ? (
        <>
          <h4 style={{ marginTop: 12 }}>Seminarios y cursos</h4>
          <ul className="timeline compact">
            {records.map(r => (
              <li key={r.id}>
                <span className="timeline-title">{r.title}</span>
                <span className="muted">
                  {' '}
                  · {BUDO_KIND_LABEL[r.kind]}
                  {r.instructor ? ` · ${r.instructor}` : ''}
                  {r.hours ? ` · ${r.hours} h` : ''} · {shortDate(r.date)}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  )
}

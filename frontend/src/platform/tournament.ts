import type { BudoKind } from '../services/budo.service'
import type {
  Discipline,
  Medals,
  TournamentCategory,
  TournamentEntry,
  TournamentMatch,
} from '../services/tournaments.service'

export const PLACE_LABEL: Record<number, string> = { 1: 'Oro', 2: 'Plata', 3: 'Bronce' }

export const DISCIPLINE_LABEL: Record<Discipline, string> = { KATA: 'Kata', KUMITE: 'Kumite' }

export const BUDO_KIND_LABEL: Record<BudoKind, string> = {
  SEMINAR: 'Seminario',
  COURSE: 'Curso',
  CAMP: 'Gasshuku',
  REFEREE: 'Arbitraje',
  OTHER: 'Otro',
}

export function roundLabel(round: number, rounds: number) {
  const fromEnd = rounds - round
  if (fromEnd === 0) return 'Final'
  if (fromEnd === 1) return 'Semifinal'
  if (fromEnd === 2) return 'Cuartos'
  if (fromEnd === 3) return 'Octavos'
  return `Ronda ${round}`
}

export function medalsText(medals: Medals) {
  const parts = [
    medals.gold ? `${medals.gold} oro` : '',
    medals.silver ? `${medals.silver} plata` : '',
    medals.bronze ? `${medals.bronze} bronce` : '',
  ].filter(Boolean)
  return parts.length ? parts.join(' · ') : 'Sin medallas'
}

export function categoryRuleText(c: Pick<TournamentCategory, 'gender' | 'minAge' | 'maxAge' | 'minWeight' | 'maxWeight'>) {
  const parts: string[] = []
  if (c.gender === 'M') parts.push('Varones')
  if (c.gender === 'F') parts.push('Damas')
  if (c.minAge != null || c.maxAge != null) {
    parts.push(
      c.minAge != null && c.maxAge != null
        ? `${c.minAge}–${c.maxAge} años`
        : c.minAge != null
          ? `${c.minAge}+ años`
          : `hasta ${c.maxAge} años`,
    )
  }
  if (c.minWeight != null || c.maxWeight != null) {
    parts.push(
      c.minWeight != null && c.maxWeight != null
        ? `${c.minWeight}–${c.maxWeight} kg`
        : c.maxWeight != null
          ? `−${c.maxWeight} kg`
          : `+${c.minWeight} kg`,
    )
  }
  return parts.join(' · ')
}

/** Hands the two names to the offline scoreboard; it reads them from the hash and starts a clean match. */
export function scoreboardLink(
  discipline: Discipline,
  categoryName: string,
  aka: TournamentEntry | undefined,
  ao: TournamentEntry | undefined,
) {
  const label = (e?: TournamentEntry) => (e ? (e.clubName ? `${e.name} (${e.clubName})` : e.name) : '')
  const params = new URLSearchParams({ cat: categoryName })
  if (discipline === 'KUMITE') {
    params.set('aka', label(aka))
    params.set('ao', label(ao))
    return `/descargas/marcadores/marcador-kumite.html#${params.toString()}`
  }
  params.set('competitor', label(aka))
  return `/descargas/marcadores/marcador-kata.html#${params.toString()}`
}

export type ClubMedals = Medals & { club: string }

/** Medal table by club, gold first, then silver, then bronze. */
export function medalTable(entries: TournamentEntry[], ownClub: string): ClubMedals[] {
  const byClub = new Map<string, ClubMedals>()
  for (const entry of entries) {
    if (!entry.place) continue
    const club = entry.userId ? ownClub : (entry.clubName ?? 'Sin club')
    const row = byClub.get(club) ?? { club, gold: 0, silver: 0, bronze: 0 }
    if (entry.place === 1) row.gold++
    if (entry.place === 2) row.silver++
    if (entry.place === 3) row.bronze++
    byClub.set(club, row)
  }
  return [...byClub.values()].sort(
    (a, b) => b.gold - a.gold || b.silver - a.silver || b.bronze - a.bronze || a.club.localeCompare(b.club),
  )
}

export function matchesByRound(matches: TournamentMatch[]) {
  const rounds = matches.reduce((max, m) => Math.max(max, m.round), 0)
  return Array.from({ length: rounds }, (_, i) => ({
    round: i + 1,
    label: roundLabel(i + 1, rounds),
    matches: matches.filter(m => m.round === i + 1).sort((a, b) => a.slot - b.slot),
  }))
}

export function isBye(match: TournamentMatch) {
  return match.round === 1 && Boolean(match.akaEntryId) && !match.aoEntryId
}

export const clockText = (ms: number) => {
  const s = Math.ceil(Math.max(0, ms) / 1000);
  return `${Math.floor(s / 60)
    .toString()
    .padStart(2, "0")}:${(s % 60).toString().padStart(2, "0")}`;
};

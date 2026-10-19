import { api } from '../api/axios'

export type Discipline = 'KATA' | 'KUMITE'
export type TournamentFormat = 'SINGLE_ELIMINATION' | 'ROUND_ROBIN'
export type Medals = { gold: number; silver: number; bronze: number }

export type TournamentSummary = {
  id: string
  title: string
  date: string
  place: string | null
  hosted: boolean
  categories: number
  competitors: number
  medals: Medals
}

export type TournamentCategory = {
  id: string
  name: string
  discipline: Discipline
  format: TournamentFormat
  gender: 'M' | 'F' | 'MIXED'
  minAge: number | null
  maxAge: number | null
  minWeight: number | null
  maxWeight: number | null
  minGradeOrder: number | null
  maxGradeOrder: number | null
  matches: TournamentMatch[]
}

export type RefereeState = { durationSeconds:number; remainingMs:number; runningSince:string|null; aka:number; ao:number; akaPenalties:number; aoPenalties:number; penaltyLabel:string; penaltyLimit:number };
export type TournamentMatch = {
  refereeState?: RefereeState | null;
  refereeVersion?: number;
  id: string
  round: number
  slot: number
  akaEntryId: string | null
  aoEntryId: string | null
  winnerEntryId: string | null
  akaScore: string | null
  aoScore: string | null
  tatami?: string | null
  scheduledTime?: string | null
  durationMinutes?: number
  operationStatus?: string
}

export type MatchOperationInput = { tatami?: string | null; scheduledTime?: string | null; durationMinutes?: number; operationStatus?: 'PENDING' | 'CALLED' | 'IN_PROGRESS' }
export async function operateMatch(dojoId: string, tournamentId: string, matchId: string, data: MatchOperationInput) {
  return (await api.patch<TournamentDetail>(`/dojos/${dojoId}/tournaments/${tournamentId}/matches/${matchId}/operation`, data)).data
}
export type TournamentCall = { id: string; tournament: string; category: string; dojoName: string; date: string; tatami: string | null; status: string; scheduledTime: string | null }
export async function getMyTournamentCalls() { return (await api.get<TournamentCall[]>('/students/me/tournaments/calls')).data }

export type TournamentEntry = {
  publicNumber?: string;
  id: string
  categoryId: string | null
  userId: string | null
  name: string
  clubName: string | null
  gender: 'M' | 'F' | null
  weightKg: number | null
  place: number | null
  resultNote: string | null
  grade: string | null
  age: number | null
}

export type TournamentDetail = {
  serverTime?: string;
  id: string
  title: string
  date: string
  place: string | null
  hosted: boolean
  notes: string
  medals: Medals
  categories: TournamentCategory[]
  entries: TournamentEntry[]
}

export type CategoryInput = Omit<TournamentCategory, 'id' | 'matches'>

export type TournamentResult = {
  id: string
  tournamentId: string
  title: string
  date: string
  venue: string | null
  dojoName: string
  category: string | null
  discipline: Discipline | null
  place: number | null
  resultNote: string | null
}

export type TournamentResults = { medals: Medals; results: TournamentResult[] }

const base = (dojoId: string) => `/dojos/${dojoId}/tournaments`

export async function listTournaments(dojoId: string) {
  return (await api.get<TournamentSummary[]>(base(dojoId))).data
}

export async function createTournament(
  dojoId: string,
  data: { title: string; date: string; place?: string; hosted: boolean; notes?: string },
) {
  return (await api.post<{ id: string }>(base(dojoId), data)).data
}

export async function getTournament(dojoId: string, id: string) {
  return (await api.get<TournamentDetail>(`${base(dojoId)}/${id}`)).data
}

export async function updateTournament(
  dojoId: string,
  id: string,
  data: Partial<{ title: string; date: string; place: string | null; hosted: boolean; notes: string }>,
) {
  return (await api.patch<TournamentDetail>(`${base(dojoId)}/${id}`, data)).data
}

export async function deleteTournament(dojoId: string, id: string) {
  await api.delete(`${base(dojoId)}/${id}`)
}

export async function addCategory(dojoId: string, id: string, data: CategoryInput) {
  return (await api.post<TournamentDetail>(`${base(dojoId)}/${id}/categories`, data)).data
}

export async function removeCategory(dojoId: string, id: string, categoryId: string) {
  return (await api.delete<TournamentDetail>(`${base(dojoId)}/${id}/categories/${categoryId}`)).data
}

export async function addEntries(
  dojoId: string,
  id: string,
  data: {
    userIds?: string[]
    guest?: { name: string; clubName?: string }
    categoryId?: string
    gender?: 'M' | 'F'
    weightKg?: number
  },
) {
  return (await api.post<TournamentDetail>(`${base(dojoId)}/${id}/entries`, data)).data
}

export async function updateEntry(
  dojoId: string,
  id: string,
  entryId: string,
  data: Partial<{
    categoryId: string | null
    gender: 'M' | 'F' | null
    weightKg: number | null
    place: number | null
    resultNote: string | null
  }>,
) {
  return (await api.patch<TournamentDetail>(`${base(dojoId)}/${id}/entries/${entryId}`, data)).data
}

export async function removeEntry(dojoId: string, id: string, entryId: string) {
  return (await api.delete<TournamentDetail>(`${base(dojoId)}/${id}/entries/${entryId}`)).data
}

export async function drawBracket(dojoId: string, id: string, categoryId: string, force = false) {
  return (await api.post<TournamentDetail>(`${base(dojoId)}/${id}/categories/${categoryId}/bracket`, { force })).data
}

export async function setMatchResult(
  dojoId: string,
  id: string,
  matchId: string,
  data: { expectedRefereeVersion?: number; winnerEntryId?: string | null; akaScore?: string | null; aoScore?: string | null },
) {
  return (await api.patch<TournamentDetail>(`${base(dojoId)}/${id}/matches/${matchId}`, data)).data
}

export async function getStudentTournaments(dojoId: string, studentId: string) {
  return (await api.get<TournamentResults>(`/dojos/${dojoId}/students/${studentId}/tournaments`)).data
}

export async function getMyTournaments() {
  return (await api.get<TournamentResults>('/students/me/tournaments')).data
}

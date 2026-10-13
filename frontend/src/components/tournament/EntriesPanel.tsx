import { useMemo, useState, type FormEvent } from 'react'
import { PLACE_LABEL } from '../../platform/tournament'
import type { DojoStudentListItem } from '../../services/students.service'
import type { TournamentDetail, TournamentEntry } from '../../services/tournaments.service'

type EntryPatch = Partial<{ categoryId: string | null; weightKg: number | null; place: number | null }>

type Props = {
  tournament: TournamentDetail
  students: DojoStudentListItem[]
  busy: boolean
  onAddStudents: (data: { userIds: string[]; categoryId?: string; weightKg?: number; gender?: 'M' | 'F' }) => Promise<boolean>
  onAddGuest: (data: { name: string; clubName?: string; categoryId?: string; weightKg?: number; gender?: 'M' | 'F' }) => Promise<boolean>
  onUpdate: (entry: TournamentEntry, patch: EntryPatch) => void
  onRemove: (entry: TournamentEntry) => void
}

const parseWeight = (raw: string) => {
  const n = Number(raw.replace(',', '.'))
  return raw.trim() && Number.isFinite(n) ? n : undefined
}

export default function EntriesPanel({ tournament, students, busy, onAddStudents, onAddGuest, onUpdate, onRemove }: Props) {
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [categoryId, setCategoryId] = useState('')
  const [weight, setWeight] = useState('')
  const [gender, setGender] = useState<'' | 'M' | 'F'>('')
  const [guest, setGuest] = useState({ name: '', clubName: '' })

  const categories = tournament.categories
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return students.filter(s => !q || (s.name ?? '').toLowerCase().includes(q))
  }, [students, query])

  const toggle = (id: string) =>
    setPicked(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const extras = () => ({
    categoryId: categoryId || undefined,
    weightKg: parseWeight(weight),
    gender: gender || undefined,
  })

  const submitStudents = async (e: FormEvent) => {
    e.preventDefault()
    if (!picked.size) return
    const ok = await onAddStudents({ userIds: [...picked], ...extras() })
    if (ok) {
      setPicked(new Set())
      setWeight('')
      setGender('')
    }
  }

  const submitGuest = async (e: FormEvent) => {
    e.preventDefault()
    const ok = await onAddGuest({ name: guest.name.trim(), clubName: guest.clubName.trim() || undefined, ...extras() })
    if (ok) setGuest(prev => ({ name: '', clubName: prev.clubName }))
  }

  const groups = [
    ...categories.map(c => ({ id: c.id as string | null, name: c.name })),
    { id: null, name: 'Sin categoría' },
  ]
    .map(g => ({ ...g, entries: tournament.entries.filter(e => e.categoryId === g.id) }))
    .filter(g => g.entries.length)

  const categoryPicker = (
    <label className="fieldLabel">
      Categoría
      <select className="input" value={categoryId} onChange={e => setCategoryId(e.target.value)}>
        <option value="">{categories.length ? 'Automática si coincide una sola categoría' : 'Sin categoría'}</option>
        {categories.map(c => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      {categories.length ? (
        <small className="muted">Si los rangos se cruzan o faltan datos, quedará sin categoría para que la asignes manualmente.</small>
      ) : null}
    </label>
  )

  const weightAndGender = (
    <>
      <label className="fieldLabel">
        Peso (kg)
        <input className="input" inputMode="decimal" placeholder="—" value={weight} onChange={e => setWeight(e.target.value)} />
      </label>
      <label className="fieldLabel">
        Género
        <select className="input" value={gender} onChange={e => setGender(e.target.value as '' | 'M' | 'F')}>
          <option value="">—</option>
          <option value="F">Dama</option>
          <option value="M">Varón</option>
        </select>
      </label>
    </>
  )

  return (
    <div className="stack">
      <form className="card" onSubmit={e => void submitStudents(e)}>
        <h3>Inscribir alumnos</h3>
        <input
          className="input"
          type="search"
          placeholder="Buscar alumno"
          aria-label="Buscar alumno"
          value={query}
          onChange={e => setQuery(e.target.value)}
          style={{ marginTop: 10 }}
        />
        <ul className="pickList">
          {filtered.map(s => (
            <li key={s.id}>
              <label>
                <input type="checkbox" checked={picked.has(s.id)} onChange={() => toggle(s.id)} />
                <span>{s.name}</span>
                {s.grade ? <span className="muted"> · {s.grade.name}</span> : null}
              </label>
            </li>
          ))}
        </ul>
        <div className="formGrid">
          {categoryPicker}
          {picked.size === 1 ? weightAndGender : null}
        </div>
        {picked.size > 1 ? (
          <p className="muted" style={{ margin: '6px 0 0' }}>
            Con varios a la vez, el peso y el género se anotan después en la lista.
          </p>
        ) : null}
        <div className="actionBar">
          <button className="button" type="submit" disabled={busy || !picked.size}>
            Inscribir{picked.size ? ` (${picked.size})` : ''}
          </button>
        </div>
      </form>

      {tournament.hosted ? (
        <form className="card" onSubmit={e => void submitGuest(e)}>
          <h3>Competidor de otro club</h3>
          <div className="formGrid" style={{ marginTop: 10 }}>
            <label className="fieldLabel">
              Nombre
              <input
                className="input"
                required
                minLength={2}
                maxLength={80}
                value={guest.name}
                onChange={e => setGuest({ ...guest, name: e.target.value })}
              />
            </label>
            <label className="fieldLabel">
              Club
              <input
                className="input"
                maxLength={80}
                value={guest.clubName}
                onChange={e => setGuest({ ...guest, clubName: e.target.value })}
              />
            </label>
            {categoryPicker}
            {weightAndGender}
          </div>
          <div className="actionBar">
            <button className="button secondary" type="submit" disabled={busy}>
              Agregar invitado
            </button>
          </div>
        </form>
      ) : null}

      <div className="card">
        <h3>Inscritos ({tournament.entries.length})</h3>
        {groups.length === 0 ? <p className="muted">Todavía no hay nadie inscrito.</p> : null}
        {groups.map(group => (
          <div key={group.id ?? 'none'} className="entryGroup">
            <h4>{group.name}</h4>
            <ul className="entryList">
              {group.entries.map(entry => (
                <li key={entry.id}>
                  <div className="entryList-main">
                    <strong>{entry.name}</strong>
                    <span className="muted">
                      {[entry.clubName, entry.grade, entry.age != null ? `${entry.age} años` : null, entry.weightKg ? `${entry.weightKg} kg` : null]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </div>
                  <div className="entryList-actions">
                    {categories.length ? (
                      <select
                        className="input"
                        aria-label={`Categoría de ${entry.name}`}
                        value={entry.categoryId ?? ''}
                        disabled={busy}
                        onChange={e => onUpdate(entry, { categoryId: e.target.value || null })}
                      >
                        <option value="">Sin categoría</option>
                        {categories.map(c => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    ) : null}
                    {!tournament.hosted ? (
                      <select
                        className="input"
                        aria-label={`Resultado de ${entry.name}`}
                        value={entry.place ?? ''}
                        disabled={busy}
                        onChange={e => onUpdate(entry, { place: e.target.value ? Number(e.target.value) : null })}
                      >
                        <option value="">Sin medalla</option>
                        {[1, 2, 3].map(p => (
                          <option key={p} value={p}>
                            {PLACE_LABEL[p]}
                          </option>
                        ))}
                      </select>
                    ) : entry.place ? (
                      <span className="pill">{PLACE_LABEL[entry.place]}</span>
                    ) : null}
                    <button
                      className="button small ghost"
                      type="button"
                      disabled={busy}
                      aria-label={`Quitar a ${entry.name}`}
                      onClick={() => onRemove(entry)}
                    >
                      Quitar
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  )
}

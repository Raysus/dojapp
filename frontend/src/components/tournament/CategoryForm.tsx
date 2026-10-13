import { useState, type FormEvent } from 'react'
import type { CategoryInput, Discipline, TournamentFormat } from '../../services/tournaments.service'

type Props = {
  grades: Array<{ id: string; name: string; order: number }>
  busy: boolean
  onSubmit: (data: CategoryInput) => Promise<boolean>
}

const empty = {
  name: '',
  discipline: 'KUMITE' as Discipline,
  format: 'SINGLE_ELIMINATION' as TournamentFormat,
  gender: 'MIXED' as CategoryInput['gender'],
  minAge: '',
  maxAge: '',
  minWeight: '',
  maxWeight: '',
  minGradeOrder: '',
  maxGradeOrder: '',
}

const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')))

export default function CategoryForm({ grades, busy, onSubmit }: Props) {
  const [form, setForm] = useState(empty)
  const set = (key: keyof typeof empty, value: string) => setForm(prev => ({ ...prev, [key]: value }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const ok = await onSubmit({
      name: form.name.trim(),
      discipline: form.discipline,
      format: form.format,
      gender: form.gender,
      minAge: num(form.minAge),
      maxAge: num(form.maxAge),
      minWeight: num(form.minWeight),
      maxWeight: num(form.maxWeight),
      minGradeOrder: num(form.minGradeOrder),
      maxGradeOrder: num(form.maxGradeOrder),
    })
    if (ok) setForm(prev => ({ ...empty, discipline: prev.discipline }))
  }

  return (
    <form className="categoryForm" onSubmit={e => void submit(e)}>
      <div className="formGrid">
        <label className="fieldLabel">
          Categoría
          <input
            className="input"
            required
            maxLength={80}
            placeholder="Kumite infantil −35 kg"
            value={form.name}
            onChange={e => set('name', e.target.value)}
          />
        </label>
        <label className="fieldLabel">
          Modalidad
          <select className="input" value={form.discipline} onChange={e => set('discipline', e.target.value)}>
            <option value="KUMITE">Kumite</option>
            <option value="KATA">Kata</option>
          </select>
        </label>
        <label className="fieldLabel">
          Formato
          <select className="input" value={form.format} onChange={e => set('format', e.target.value)}>
            <option value="SINGLE_ELIMINATION">Eliminación directa</option>
            <option value="ROUND_ROBIN">Todos contra todos</option>
          </select>
        </label>
        <label className="fieldLabel">
          Género
          <select className="input" value={form.gender} onChange={e => set('gender', e.target.value)}>
            <option value="MIXED">Mixto</option>
            <option value="F">Damas</option>
            <option value="M">Varones</option>
          </select>
        </label>
      </div>
      <div className="categoryForm-ranges">
        <label className="fieldLabel">
          Edad
          <span className="rangeInputs">
            <input className="input" inputMode="numeric" placeholder="desde" aria-label="Edad desde" value={form.minAge} onChange={e => set('minAge', e.target.value)} />
            <input className="input" inputMode="numeric" placeholder="hasta" aria-label="Edad hasta" value={form.maxAge} onChange={e => set('maxAge', e.target.value)} />
          </span>
        </label>
        {form.discipline === 'KUMITE' ? (
          <label className="fieldLabel">
            Peso (kg)
            <span className="rangeInputs">
              <input className="input" inputMode="decimal" placeholder="desde" aria-label="Peso desde" value={form.minWeight} onChange={e => set('minWeight', e.target.value)} />
              <input className="input" inputMode="decimal" placeholder="hasta" aria-label="Peso hasta" value={form.maxWeight} onChange={e => set('maxWeight', e.target.value)} />
            </span>
          </label>
        ) : null}
        {grades.length ? (
          <label className="fieldLabel">
            Grado
            <span className="rangeInputs">
              <select className="input" aria-label="Grado desde" value={form.minGradeOrder} onChange={e => set('minGradeOrder', e.target.value)}>
                <option value="">cualquiera</option>
                {grades.map(g => (
                  <option key={g.id} value={g.order}>
                    {g.name}
                  </option>
                ))}
              </select>
              <select className="input" aria-label="Grado hasta" value={form.maxGradeOrder} onChange={e => set('maxGradeOrder', e.target.value)}>
                <option value="">cualquiera</option>
                {grades.map(g => (
                  <option key={g.id} value={g.order}>
                    {g.name}
                  </option>
                ))}
              </select>
            </span>
          </label>
        ) : null}
      </div>
      <div className="actionBar">
        <button className="button secondary" type="submit" disabled={busy}>
          Agregar categoría
        </button>
      </div>
    </form>
  )
}

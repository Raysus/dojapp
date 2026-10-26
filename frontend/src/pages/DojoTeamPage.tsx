import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import LoadingCard from '../components/ui/LoadingCard'
import PageHeader from '../components/ui/PageHeader'
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus'
import { schoolBack } from '../platform/routes'
import {
  addInstructor,
  listTeam,
  removeInstructor,
  resendInstructorInvite,
  type TeamMember,
} from '../services/team.service'
import { apiErrorMessage } from '../utils/apiError'

const emptyForm = { name: '', email: '' }

export default function DojoTeamPage() {
  const { dojoId } = useParams()
  const [team, setTeam] = useState<TeamMember[]>([])
  const [loading, setLoading] = useState(true)
  const [adding, setAdding] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)

  const load = useCallback(async () => {
    if (!dojoId) return
    try {
      { const loadedValue = await listTeam(dojoId); setTeam(loadedValue); }
    } catch (err) {
      setNotice({
        ok: false,
        text: getNetworkErrorMessage(err) ?? apiErrorMessage(err) ?? 'No se pudo cargar el equipo.',
      })
    } finally {
      setLoading(false)
    }
  }, [dojoId])

  useEffect(() => {
    void Promise.resolve().then(load)
  }, [load])

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!dojoId) return
    setSaving(true)
    setNotice(null)
    try {
      const res = await addInstructor(dojoId, { name: form.name.trim(), email: form.email.trim() })
      setForm(emptyForm)
      setAdding(false)
      setNotice({
        ok: res.invitation !== 'failed',
        text:
          res.invitation === 'sent'
            ? 'Instructor agregado. Se envió un correo para crear su contraseña.'
            : res.invitation === 'failed'
            ? 'Instructor agregado, pero no se pudo enviar el correo. Reenvía la invitación más tarde.'
            : 'Instructor agregado. Puede acceder a la escuela desde su cuenta existente.',
      })
      await load()
    } catch (err) {
      setNotice({
        ok: false,
        text: apiErrorMessage(err) ?? getNetworkErrorMessage(err) ?? 'No se pudo agregar al instructor.',
      })
    } finally {
      setSaving(false)
    }
  }

  const onResend = async (member: TeamMember) => {
    if (!dojoId) return
    setNotice(null)
    try {
      const res = await resendInstructorInvite(dojoId, member.id)
      setNotice({ ok: true, text: `Invitación reenviada a ${res.email}.` })
    } catch (err) {
      setNotice({ ok: false, text: apiErrorMessage(err) ?? 'No se pudo enviar el correo.' })
    }
  }

  const onRemove = async (member: TeamMember) => {
    if (!dojoId) return
    if (!window.confirm(`¿Quitar a ${member.name} del equipo? Ya no podrá entrar a esta escuela.`)) return
    setNotice(null)
    try {
      await removeInstructor(dojoId, member.id)
      setTeam(current => current.filter(m => m.id !== member.id))
      setNotice({ ok: true, text: `${member.name} ya no es parte del equipo.` })
    } catch (err) {
      setNotice({ ok: false, text: apiErrorMessage(err) ?? 'No se pudo quitar del equipo.' })
    }
  }

  return (
    <div className="stack">
      <PageHeader
        title="Equipo"
        subtitle="Instructores que te ayudan en la escuela. No ocupan cupo del plan."
        back={schoolBack(dojoId)}
      />

      {notice ? <div className={`alert ${notice.ok ? 'success' : 'error'}`}>{notice.text}</div> : null}

      {loading ? (
        <LoadingCard message="Cargando el equipo…" />
      ) : (
        <section className="card stack">
          <div className="dojo-cardHeader">
            <div>
              <h3 style={{ margin: 0 }}>Instructores</h3>
              <p className="muted" style={{ marginTop: 6 }}>
                Pueden pasar lista, agregar alumnos y apoderados, llamar a examen, y publicar material y
                eventos. No cambian precios, el plan, el cobro con Mercado Pago ni la página pública.
              </p>
            </div>
            {!adding ? (
              <button className="button secondary" type="button" onClick={() => setAdding(true)}>
                + Instructor
              </button>
            ) : null}
          </div>

          {adding ? (
            <form className="form" onSubmit={e => void onSubmit(e)}>
              <div className="formGrid">
                <label className="fieldLabel">
                  Nombre
                  <input
                    className="input"
                    required
                    minLength={2}
                    maxLength={80}
                    autoComplete="off"
                    value={form.name}
                    onChange={e => setForm({ ...form, name: e.target.value })}
                  />
                </label>
                <label className="fieldLabel">
                  Correo
                  <input
                    className="input"
                    type="email"
                    required
                    maxLength={160}
                    autoComplete="off"
                    value={form.email}
                    onChange={e => setForm({ ...form, email: e.target.value })}
                  />
                </label>
              </div>
              <p className="muted" style={{ fontSize: 13, marginTop: 8 }}>
                Le llega un correo para crear su contraseña. Si ya da clases en otra escuela con Dojirapp, usa
                ese mismo correo y verá las dos escuelas en su panel.
              </p>
              <div className="actionBar" style={{ marginTop: 12 }}>
                <button className="button" type="submit" disabled={saving}>
                  {saving ? 'Guardando…' : 'Agregar al equipo'}
                </button>
                <button
                  className="button ghost"
                  type="button"
                  onClick={() => {
                    setAdding(false)
                    setForm(emptyForm)
                  }}
                >
                  Cancelar
                </button>
              </div>
            </form>
          ) : null}

          <ul className="guardianList">
            {team.map(member => (
              <li key={member.id}>
                <div>
                  <strong>{member.name}</strong>
                  <span className="muted"> · {member.role === 'PROFESSOR' ? 'Sensei' : 'Instructor'}</span>
                  <div className="muted" style={{ fontSize: 13 }}>
                    {member.email} · {member.signedIn ? 'ya entró' : 'aún no entra'}
                  </div>
                </div>
                {member.role === 'INSTRUCTOR' ? (
                  <div className="actionBar">
                    {!member.signedIn ? (
                      <button className="button ghost" type="button" onClick={() => void onResend(member)}>
                        Reenviar invitación
                      </button>
                    ) : null}
                    <button className="button ghost" type="button" onClick={() => void onRemove(member)}>
                      Quitar
                    </button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="muted">
        ¿Dudas? Revisa la guía <Link to="/ayuda/equipo">Sumar instructores</Link>.
      </p>
    </div>
  )
}

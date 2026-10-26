import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import LoadingCard from "../components/ui/LoadingCard";
import PageHeader from "../components/ui/PageHeader";
import { getNetworkErrorMessage } from "../hooks/useNetworkStatus";
import { schoolBack } from "../platform/routes";
import { whatsappLink } from "../platform/whatsapp";
import {
  deleteTrial,
  getSchoolPage,
  listTrials,
  saveSchoolPage,
  setTrialStatus,
  type SchoolPageInput,
  type SchoolPageSettings,
  type TrialRequest,
  type TrialStatus,
} from '../services/schoolPage.service'
import { apiErrorMessage } from '../utils/apiError'

type Form = Record<'about' | 'address' | 'city' | 'whatsapp' | 'email' | 'instagram', string> & {
  enabled: boolean
  trialOpen: boolean
}

const STATUS_LABEL: Record<TrialStatus, string> = {
  NEW: 'Nueva',
  CONTACTED: 'Contactada',
  CLOSED: 'Cerrada',
}

function toForm(s: SchoolPageSettings): Form {
  return {
    enabled: s.enabled,
    trialOpen: s.trialOpen,
    about: s.about ?? '',
    address: s.address ?? '',
    city: s.city ?? '',
    whatsapp: s.whatsapp ?? '',
    email: s.email ?? '',
    instagram: s.instagram ? `@${s.instagram}` : '',
  }
}

function toInput(f: Form): SchoolPageInput {
  const v = (s: string) => s.trim() || null
  return {
    enabled: f.enabled,
    trialOpen: f.trialOpen,
    about: v(f.about),
    address: v(f.address),
    city: v(f.city),
    whatsapp: v(f.whatsapp),
    email: v(f.email),
    instagram: v(f.instagram),
  }
}

function whoFor(t: TrialRequest) {
  const age = t.age ? ` · ${t.age} años` : ''
  return t.forChild ? `Para su hijo o hija${age}` : `Para entrenar${age}`
}

const dateLabel = (iso: string) =>
  new Date(iso).toLocaleDateString('es-CL', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })

export default function DojoSchoolPage() {
  const { dojoId } = useParams()
  const [settings, setSettings] = useState<SchoolPageSettings | null>(null)
  const [form, setForm] = useState<Form | null>(null)
  const [trials, setTrials] = useState<TrialRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!dojoId) return
    try {
      const [page, list] = await Promise.all([getSchoolPage(dojoId), listTrials(dojoId)])
      setSettings(page)
      setForm(toForm(page))
      setTrials(list)
      setError(null)
    } catch (e) {
      setError(getNetworkErrorMessage(e) ?? 'No se pudo cargar la página de la escuela.')
    } finally {
      setLoading(false)
    }
  }, [dojoId])

  useEffect(() => {
    void Promise.resolve().then(load)
  }, [load])

  const set = <K extends keyof Form>(key: K, value: Form[K]) =>
    setForm(prev => (prev ? { ...prev, [key]: value } : prev))

  const onSave = async (e: FormEvent) => {
    e.preventDefault()
    if (!dojoId || !form) return
    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      const next = await saveSchoolPage(dojoId, toInput(form))
      setSettings(next)
      setForm(toForm(next))
      setNotice(next.enabled ? 'Página guardada y publicada.' : 'Página guardada. Está oculta.')
    } catch (err) {
      setError(getNetworkErrorMessage(err) ?? apiErrorMessage(err) ?? 'No se pudo guardar.')
    } finally {
      setSaving(false)
    }
  }

  const changeStatus = async (trial: TrialRequest, status: TrialStatus) => {
    if (!dojoId) return
    try {
      const next = await setTrialStatus(dojoId, trial.id, status)
      setTrials(prev => prev.map(t => (t.id === trial.id ? next : t)))
    } catch (err) {
      setError(getNetworkErrorMessage(err) ?? 'No se pudo cambiar la solicitud.')
    }
  }

  const remove = async (trial: TrialRequest) => {
    if (!dojoId || !window.confirm(`¿Borrar la solicitud de ${trial.name}?`)) return
    try {
      await deleteTrial(dojoId, trial.id)
      setTrials(prev => prev.filter(t => t.id !== trial.id))
    } catch (err) {
      setError(getNetworkErrorMessage(err) ?? 'No se pudo borrar la solicitud.')
    }
  }

  const share = async () => {
    if (!settings?.url) return
    if (navigator.share) {
      await navigator.share({ title: 'Clase de prueba', url: settings.url }).catch(() => undefined)
      return
    }
    await navigator.clipboard?.writeText(settings.url)
    setNotice('Enlace copiado.')
  }

  const header = (
    <>
      <PageHeader
        title="Página pública"
        subtitle="Publica el horario y los datos de contacto de la escuela y recibe solicitudes de clase de prueba."
        back={schoolBack(dojoId)}
      />
      <Link className="button secondary" to={`/dojos/${dojoId}/inscripciones`}>
        Formulario y solicitudes de inscripción
      </Link>
    </>
  );

  if (loading) {
    return (
      <div className="stack">
        {header}
        <LoadingCard message="Cargando la página…" />
      </div>
    )
  }

  if (!settings || !form) {
    return (
      <div className="stack">
        {header}
        <div className="alert error">{error ?? 'No se pudo cargar la página de la escuela.'}</div>
      </div>
    )
  }

  const schoolName = settings.name
  const fresh = trials.filter(t => t.status === 'NEW').length

  return (
    <div className="stack">
      {header}
      {error ? <div className="alert error">{error}</div> : null}
      {notice ? <div className="alert success">{notice}</div> : null}

      {settings.url ? (
        <section className="card stack">
          <div className="cashMovesHead">
            <h3>{settings.enabled ? 'Publicada' : 'Oculta'}</h3>
            {settings.enabled ? (
              <span className="pill pill-ready">En línea</span>
            ) : (
              <span className="pill">Sin publicar</span>
            )}
          </div>
          <p className="schoolPageLink">
            <a href={settings.url} target="_blank" rel="noreferrer">
              {settings.url.replace(/^https:\/\//, '')}
            </a>
          </p>
          {settings.enabled ? (
            <div className="formActions">
              <button className="button secondary small" type="button" onClick={() => void share()}>
                Compartir enlace
              </button>
            </div>
          ) : null}
        </section>
      ) : (
        <p className="muted">
          Al publicar la página se crea un enlace a partir del nombre de tu escuela.
        </p>
      )}

      <form className="card stack" onSubmit={onSave}>
        <h3>Información pública</h3>
        <p className="muted">
          El nombre, el estilo y el horario se obtienen de la configuración de la escuela. Los precios no se muestran.
          Completa solo los datos que quieras publicar.
        </p>
        <label className="fieldLabel">
          Presentación de la escuela
          <textarea
            className="input"
            rows={4}
            maxLength={1200}
            value={form.about}
            onChange={e => set('about', e.target.value)}
            placeholder="Desde cuándo enseñan, para qué edades, qué se entrena en una clase."
          />
        </label>
        <div className="formGrid">
          <label className="fieldLabel">
            Dirección
            <input
              className="input"
              maxLength={160}
              value={form.address}
              onChange={e => set('address', e.target.value)}
              placeholder="Calle y número, o el nombre del gimnasio"
            />
          </label>
          <label className="fieldLabel">
            Comuna o ciudad
            <input
              className="input"
              maxLength={80}
              value={form.city}
              onChange={e => set('city', e.target.value)}
            />
          </label>
          <label className="fieldLabel">
            WhatsApp
            <input
              className="input"
              type="tel"
              inputMode="tel"
              value={form.whatsapp}
              onChange={e => set('whatsapp', e.target.value)}
              placeholder="+56 9 1234 5678"
            />
          </label>
          <label className="fieldLabel">
            Correo
            <input
              className="input"
              type="email"
              maxLength={120}
              value={form.email}
              onChange={e => set('email', e.target.value)}
            />
          </label>
          <label className="fieldLabel">
            Instagram
            <input
              className="input"
              maxLength={120}
              value={form.instagram}
              onChange={e => set('instagram', e.target.value)}
              placeholder="@tuescuela"
            />
          </label>
        </div>
        <label className="fieldLabel consentGuardian">
          <input
            type="checkbox"
            checked={form.trialOpen}
            onChange={e => set('trialOpen', e.target.checked)}
          />
          <span>Recibir solicitudes de clase de prueba</span>
        </label>
        <label className="fieldLabel consentGuardian">
          <input
            type="checkbox"
            checked={form.enabled}
            onChange={e => set('enabled', e.target.checked)}
          />
          <span>Publicar la página</span>
        </label>
        <button className="button" type="submit" disabled={saving}>
          {saving ? 'Guardando…' : 'Guardar'}
        </button>
      </form>

      <section className="stack">
        <div className="cashMovesHead">
          <h3>Solicitudes de clase de prueba</h3>
          {fresh ? (
            <span className="pill pill-exam">{fresh === 1 ? '1 nueva' : `${fresh} nuevas`}</span>
          ) : null}
        </div>
        {trials.length ? (
          <ul className="cashMoves">
            {trials.map(trial => {
              const wa = whatsappLink(
                trial.phone,
                `Hola ${
                  trial.name.split(' ')[0]
                }, te escribo de ${schoolName} por la clase de prueba que pediste.`,
              )
              return (
                <li key={trial.id} className="cashMove">
                  <div className="cashMove-main">
                    <span className="cashMove-title">{trial.name}</span>
                    <span className="muted cashMove-meta">
                      {whoFor(trial)} · {dateLabel(trial.createdAt)}
                    </span>
                    {trial.slotLabel ? (
                      <span className="muted cashMove-meta">Le acomoda: {trial.slotLabel}</span>
                    ) : null}
                    {trial.message ? <span className="trialMessage">“{trial.message}”</span> : null}
                    <span className="trialContact">
                      {wa ? (
                        <a
                          href={wa}
                          target="_blank"
                          rel="noreferrer"
                          onClick={() => trial.status === 'NEW' && void changeStatus(trial, 'CONTACTED')}
                        >
                          WhatsApp {trial.phone}
                        </a>
                      ) : trial.phone ? (
                        <a href={`tel:${trial.phone}`}>{trial.phone}</a>
                      ) : null}
                      {trial.email ? <a href={`mailto:${trial.email}`}>{trial.email}</a> : null}
                    </span>
                  </div>
                  <div className="cashMove-side">
                    <span
                      className={`pill${
                        trial.status === 'NEW'
                          ? ' pill-exam'
                          : trial.status === 'CONTACTED'
                          ? ' pill-ready'
                          : ''
                      }`}
                    >
                      {STATUS_LABEL[trial.status]}
                    </span>
                  </div>
                  <div className="cashMove-actions">
                    {trial.status !== 'CONTACTED' ? (
                      <button
                        className="button secondary small"
                        type="button"
                        onClick={() => void changeStatus(trial, 'CONTACTED')}
                      >
                        Contactada
                      </button>
                    ) : null}
                    {trial.status !== 'CLOSED' ? (
                      <button
                        className="button secondary small"
                        type="button"
                        onClick={() => void changeStatus(trial, 'CLOSED')}
                      >
                        Cerrar
                      </button>
                    ) : null}
                    <button className="cashDelete" type="button" onClick={() => void remove(trial)}>
                      Borrar
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="muted">
            Aún no hay solicitudes de clase de prueba. Las nuevas solicitudes se muestran en esta sección y se notifican por correo.
            Se eliminan automáticamente después de 6 meses.
          </p>
        )}
      </section>
    </div>
  )
}

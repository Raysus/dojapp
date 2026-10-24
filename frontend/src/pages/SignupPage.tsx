import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { formatClp, formatSeatCap } from '../brand'
import PublicShell from '../components/PublicShell'
import LoadingCard from '../components/ui/LoadingCard'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus'
import { homeForRole } from '../platform/demo'
import { professorDojoPath } from '../platform/routes'
import { listSignupStyles, signupRequest, type SignupStyle } from '../services/auth.service'
import { listPublicPlans, type PublicBillingPlan } from '../services/billing.service'
import { createMySchool } from '../services/dojoSetup.service'
import { apiErrorMessage } from '../utils/apiError'

const emptyForm = { name: '', email: '', password: '', dojoName: '', art: '', styleId: '' }

function artOf(style: SignupStyle) {
  return style.art?.trim() || style.name
}

export default function SignupPage() {
  useDocumentTitle()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { login, user, loading: authLoading } = useAuth()

  const [plans, setPlans] = useState<PublicBillingPlan[]>([])
  const [styles, setStyles] = useState<SignupStyle[]>([])
  const [planSlug, setPlanSlug] = useState('')
  const [form, setForm] = useState(emptyForm)
  const [accepted, setAccepted] = useState(false)
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const requested = params.get('plan')
    Promise.all([listPublicPlans(), listSignupStyles()])
      .then(([planList, styleList]) => {
        const selfServe = planList.filter(p => !p.requiresQuote)
        setPlans(selfServe)
        setStyles(styleList)
        const initial =
          selfServe.find(p => p.slug === requested) ?? selfServe.find(p => p.priceCents === 0) ?? selfServe[0]
        if (initial) setPlanSlug(initial.slug)
      })
      .catch(e => setError(getNetworkErrorMessage(e) ?? 'No se pudo cargar el formulario. Intenta de nuevo.'))
      .finally(() => setLoading(false))
  }, [params])

  const plan = useMemo(() => plans.find(p => p.slug === planSlug), [plans, planSlug])
  const arts = useMemo(() => {
    const byArt = new Map<string, SignupStyle[]>()
    for (const style of styles) {
      const art = artOf(style)
      byArt.set(art, [...(byArt.get(art) ?? []), style])
    }
    return [...byArt.entries()]
      .sort((a, b) => a[0].localeCompare(b[0], 'es'))
      .map(([art, items]) => ({
        art,
        styles: [...items].sort((a, b) => a.name.localeCompare(b.name, 'es')),
      }))
  }, [styles])
  const chosenArt = arts.find(item => item.art === form.art)
  const needsStyle = (chosenArt?.styles.length ?? 0) > 1
  const signedInSensei = user?.role === 'PROFESSOR'
  const paid = !!plan && plan.priceCents > 0

  const set = (key: keyof typeof emptyForm, value: string) => setForm(prev => ({ ...prev, [key]: value }))

  const pickArt = (art: string) => {
    const group = arts.find(item => item.art === art)
    setForm(prev => ({
      ...prev,
      art,
      styleId: group?.styles.length === 1 ? group.styles[0].id : '',
    }))
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!accepted) {
      setError('Para crear la escuela, acepta los términos y la política de privacidad.')
      return
    }
    setSending(true)
    setError(null)
    const school = {
      dojoName: form.dojoName.trim(),
      styleId: form.styleId,
      acceptTerms: true as const,
      planSlug: planSlug || undefined,
    }
    try {
      let result: { dojoId: string; next: 'checkout' | 'setup'; planSlug: string | null }
      if (signedInSensei) {
        result = await createMySchool(school)
      } else {
        const created = await signupRequest({
          ...school,
          name: form.name.trim(),
          email: form.email.trim(),
          password: form.password,
        })
        result = created
        if (!login(created)) {
          navigate('/login', {
            state: { email: form.email.trim(), notice: 'Tu escuela está creada. Entra con tu correo.' },
          })
          return
        }
      }
      navigate(
        result.next === 'checkout' && result.planSlug
          ? `/dojos/${result.dojoId}/plan?elegir=${result.planSlug}`
          : professorDojoPath(result.dojoId),
        { replace: true },
      )
    } catch (err) {
      setError(getNetworkErrorMessage(err) ?? apiErrorMessage(err) ?? 'No se pudo crear la escuela.')
      setSending(false)
    }
  }

  if (authLoading) return <LoadingCard message="Cargando…" />

  return (
    <PublicShell current="planes">
      <section className="publicHero">
        <p className="kicker">Crea tu escuela</p>
        <h1>Tu escuela en Dojirapp</h1>
        <p>
          Creas tu cuenta y la de tu escuela en un minuto. Después agregas el horario, la mensualidad y a tus
          alumnos.
        </p>
      </section>

      {user && !signedInSensei ? (
        <div className="card stack">
          <p>
            Ya entraste como <strong>{user.email}</strong>, que no es una cuenta de profesor. Para crear una
            escuela, sal de esta cuenta y vuelve a esta página.
          </p>
          <div className="formActions">
            <Link className="button" to={homeForRole(user.role)}>
              Ir a mi panel
            </Link>
          </div>
        </div>
      ) : loading ? (
        <LoadingCard message="Cargando…" />
      ) : (
        <form className="card form narrowForm" onSubmit={e => void onSubmit(e)}>
          {error ? (
            <div className="alert error" role="alert">
              {error}
            </div>
          ) : null}

          <label className="fieldLabel">
            Plan
            <select className="input" value={planSlug} onChange={e => setPlanSlug(e.target.value)}>
              {plans.map(p => (
                <option key={p.slug} value={p.slug}>
                  {p.name} · {p.priceCents === 0 ? 'sin costo' : `${formatClp(p.priceCents)} al mes`}
                </option>
              ))}
            </select>
          </label>
          {plan ? (
            <p className="muted" style={{ marginTop: -4 }}>
              {formatSeatCap(plan.maxActiveStudents)}.{' '}
              {paid
                ? `Al crear la escuela te llevamos a Mercado Pago para pagar ${formatClp(
                    plan.priceCents,
                  )} al mes. Puedes dejar de pagar cuando quieras.`
                : 'No requiere tarjeta. Puedes cambiar de plan desde la app cuando tu escuela lo necesite.'}
            </p>
          ) : null}

          {signedInSensei ? (
            <p className="muted">
              Creas la escuela con tu cuenta <strong>{user.email}</strong>. Si das clases en otra escuela, la
              sigues viendo igual.
            </p>
          ) : null}

          <div className="formGrid">
            {signedInSensei ? null : (
              <>
                <label className="fieldLabel">
                  Tu nombre
                  <input
                    className="input"
                    autoComplete="name"
                    minLength={2}
                    maxLength={80}
                    value={form.name}
                    onChange={e => set('name', e.target.value)}
                    required
                  />
                </label>
                <label className="fieldLabel">
                  Correo
                  <input
                    className="input"
                    type="email"
                    autoComplete="email"
                    maxLength={160}
                    value={form.email}
                    onChange={e => set('email', e.target.value)}
                    required
                  />
                </label>
                <label className="fieldLabel">
                  Contraseña
                  <input
                    className="input"
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={128}
                    value={form.password}
                    onChange={e => set('password', e.target.value)}
                    required
                  />
                  <span className="muted" style={{ fontSize: 13 }}>
                    Mínimo 8 caracteres.
                  </span>
                </label>
              </>
            )}
            <label className="fieldLabel">
              Nombre de la escuela
              <input
                className="input"
                minLength={2}
                maxLength={80}
                placeholder="Ej: Kaizen Ñuñoa"
                value={form.dojoName}
                onChange={e => set('dojoName', e.target.value)}
                required
              />
            </label>
            <label className="fieldLabel">
              Arte marcial
              <select className="input" value={form.art} onChange={e => pickArt(e.target.value)} required>
                <option value="" disabled>
                  Elige uno
                </option>
                {arts.map(item => (
                  <option key={item.art} value={item.art}>
                    {item.art}
                  </option>
                ))}
              </select>
              <span className="muted" style={{ fontSize: 13 }}>
                {needsStyle
                  ? 'Después eliges el estilo: cada uno trae sus grados.'
                  : 'Trae los grados ya cargados.'}{' '}
                ¿No está el tuyo? <Link to="/planes#plan-lead">Escríbenos</Link>.
              </span>
            </label>
            {needsStyle ? (
              <label className="fieldLabel">
                Estilo
                <select
                  className="input"
                  value={form.styleId}
                  onChange={e => set('styleId', e.target.value)}
                  required
                >
                  <option value="" disabled>
                    Elige uno
                  </option>
                  {chosenArt?.styles.map(style => (
                    <option key={style.id} value={style.id}>
                      {style.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>

          <label className="consentRow">
            <input
              type="checkbox"
              checked={accepted}
              onChange={e => setAccepted(e.target.checked)}
              required
            />
            <span>
              Acepto los{' '}
              <a href="/terminos" target="_blank" rel="noreferrer">
                Términos de uso
              </a>
              , la{' '}
              <a href="/privacidad" target="_blank" rel="noreferrer">
                Política de privacidad
              </a>{' '}
              y el{' '}
              <a href="/acuerdo-dojo" target="_blank" rel="noreferrer">
                Acuerdo con la escuela
              </a>
              , que define cómo cuidamos los datos de tus alumnos.
            </span>
          </label>

          <button className="button" type="submit" disabled={sending || !accepted} style={{ marginTop: 12 }}>
            {sending ? 'Creando tu escuela…' : paid ? 'Crear escuela y pagar' : 'Crear escuela'}
          </button>
          {signedInSensei ? null : (
            <p className="muted" style={{ marginTop: 12 }}>
              ¿Ya tienes cuenta? <Link to="/login">Entra aquí</Link> y vuelve a esta página.
            </p>
          )}
        </form>
      )}
    </PublicShell>
  )
}

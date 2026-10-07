import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { APP_NAME, APP_TAGLINE, formatPlanPrice, formatSeatCap, planCta, planHref } from '../brand'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { listPublicPlans, type PublicBillingPlan } from '../services/billing.service'
import PublicShell from '../components/PublicShell'
import { LEGAL } from '../legal/constants'
import { IconCheck, IconDojo, IconSettings, IconUser } from '../components/icons'
import { DemoButton } from '../components/DemoAccess'
import '../styles/landing.css'

const RANK_SYSTEMS = [
  {
    id: 'cinturones',
    label: 'Cintas',
    hint: 'Judo, taekwondo, karate, jiu-jitsu…',
    visual: 'belt' as const,
    grades: [
      { id: 'blanco', name: 'Blanca', order: 1, tone: 'blanco' },
      { id: 'amarillo', name: 'Amarilla', order: 2, tone: 'amarillo' },
      { id: 'verde', name: 'Verde', order: 3, tone: 'verde' },
      { id: 'negro', name: 'Negra', order: 4, tone: 'negro' },
    ],
  },
  {
    id: 'niveles',
    label: 'Niveles',
    hint: 'Si el arte no usa cinta',
    visual: 'steps' as const,
    grades: [
      { id: 'ini', name: 'Principiante', order: 1, tone: 'blanco' },
      { id: 'int', name: 'Intermedio', order: 2, tone: 'amarillo' },
      { id: 'adv', name: 'Avanzado', order: 3, tone: 'verde' },
      { id: 'ins', name: 'Maestro', order: 4, tone: 'negro' },
    ],
  },
] as const

type RankId = (typeof RANK_SYSTEMS)[number]['id']
type ContentKind = 'pdf' | 'video' | 'text' | 'link'

function gradeLabel(item: { name: string }) {
  return item.name
}

function libraryFor(
  grades: readonly { name: string; order: number }[],
): { title: string; type: string; minOrder: number; kind: ContentKind }[] {
  return [
    { title: 'Reglamento', type: 'PDF · Para todos', minOrder: 0, kind: 'pdf' as const },
    { title: 'Saludo y técnica base', type: `Video · ${gradeLabel(grades[0])}`, minOrder: 1, kind: 'video' as const },
    { title: 'Forma del grado', type: `Video · ${gradeLabel(grades[1])}`, minOrder: 2, kind: 'video' as const },
    { title: 'Combate', type: `Texto · ${gradeLabel(grades[2])}`, minOrder: 3, kind: 'text' as const },
    { title: 'Criterio de examen', type: `PDF · ${gradeLabel(grades[3])}`, minOrder: 4, kind: 'pdf' as const },
  ]
}

const CONTENT_TYPES: { title: string; kind: ContentKind; mark: string; text: string }[] = [
  { title: 'Video', kind: 'video', mark: '01', text: 'Desde YouTube o subido directo.' },
  { title: 'PDF', kind: 'pdf', mark: '02', text: 'Reglamentos y apuntes, sin reenviar archivos.' },
  { title: 'Texto', kind: 'text', mark: '03', text: 'Detalles de una técnica o lo que se evalúa en el examen.' },
  { title: 'Enlace', kind: 'link', mark: '04', text: 'Tu carpeta de Drive o tu lista de videos.' },
]

const STUDENT_NEEDS = [
  {
    icon: <IconDojo />,
    title: 'Su material',
    text: 'Videos y apuntes de su grado y los anteriores.',
  },
  {
    icon: <IconCheck />,
    title: 'Su avance',
    text: 'Clases, historial y lo que le falta para el próximo grado.',
  },
  {
    icon: <IconUser />,
    title: 'El aviso de examen',
    text: 'Le llega apenas lo convocas, con el grado al que postula.',
  },
]

const GUARDIAN_NEEDS = [
  {
    icon: <IconUser />,
    title: 'Sigue a sus hijos',
    text: 'Grado, asistencia y mensualidad de cada uno.',
  },
  {
    icon: <IconDojo />,
    title: 'Se entera del examen',
    text: 'Recibe el aviso cuando convocas a su hijo.',
  },
  {
    icon: <IconCheck />,
    title: 'Firma sin papeles',
    text: 'Imagen, torneos y avisos desde el teléfono, con registro de quién firmó y cuándo.',
  },
]

const SENSEI_NEEDS = [
  {
    icon: <IconUser />,
    title: 'Pasa lista',
    text: 'Presente, ausente o tarde. También sin señal.',
  },
  {
    icon: <IconSettings />,
    title: 'Toma examen',
    text: 'Ve quién cumple, convoca y evalúa con tu pauta.',
  },
  {
    icon: <IconDojo />,
    title: 'Comparte material',
    text: 'Sube un video o un apunte y elige el grado.',
  },
]

const INSTRUCTOR_NEEDS = [
  {
    icon: <IconDojo />,
    title: 'Ve todo el material',
    text: 'De todos los grados, para poder enseñarlo.',
  },
  {
    icon: <IconUser />,
    title: 'Pasa lista y toma examen',
    text: 'Desde su propio teléfono.',
  },
  {
    icon: <IconCheck />,
    title: 'No ocupa cupo',
    text: 'No cuenta en el límite de alumnos del plan.',
  },
]

const PILLARS = [
  {
    icon: <IconUser />,
    title: 'Alumnos',
    text: 'Grado, contacto de emergencia y datos de salud, a mano en clase.',
  },
  {
    icon: <IconCheck />,
    title: 'Asistencia',
    text: 'Lista en segundos, también sin señal.',
  },
  {
    icon: <IconDojo />,
    title: 'Requisitos por grado',
    text: 'Tiempo, clases y edad mínima. Ves quién cumple y cuánto le falta al resto.',
  },
  {
    icon: <IconSettings />,
    title: 'Examen y diploma',
    text: 'Convoca, evalúa con tu pauta y entrega un diploma verificable en línea.',
  },
  {
    icon: <IconUser />,
    title: 'Seguimiento',
    text: 'Quién dejó de venir y cómo van los nuevos, con WhatsApp a un toque.',
  },
  {
    icon: <IconCheck />,
    title: 'Familias',
    text: 'Cada apoderado con su cuenta: avance, avisos de examen y autorizaciones.',
  },
  {
    icon: <IconSettings />,
    title: 'Material',
    text: 'Videos, PDF, textos y enlaces. Cada alumno ve lo de su grado.',
  },
  {
    icon: <IconDojo />,
    title: 'Planes de clase',
    text: 'Arma clases por bloques y reutilízalas. Se ven sin señal.',
  },
  {
    icon: <IconDojo />,
    title: 'Torneos',
    text: 'Inscripciones, categorías, llaves y medallas en el historial del alumno.',
  },
  {
    icon: <IconSettings />,
    title: 'Libreta de budo',
    text: 'Seminarios y cursos de cada alumno, aunque cambie de escuela dentro de su organización.',
  },
  {
    icon: <IconDojo />,
    title: 'Eventos',
    text: 'Seminarios, encuentros y fechas de examen en el inicio de cada alumno.',
  },
  {
    icon: <IconDojo />,
    title: 'Estadísticas',
    text: 'Asistencia y avance de la escuela de un vistazo.',
  },
  {
    icon: <IconSettings />,
    title: 'Mensualidades',
    text: 'Planes, convenios y aviso antes del vencimiento. El pago llega directo a ti.',
  },
]

const PRIVACY_FEATURES = [
  {
    icon: <IconCheck />,
    title: 'Autorizaciones',
    text: 'Imagen, videos, avisos y torneos, con respuesta y fecha guardadas.',
  },
  {
    icon: <IconUser />,
    title: 'Menores de edad',
    text: 'El apoderado firma por su hijo y sabes a quién no puedes fotografiar.',
  },
  {
    icon: <IconSettings />,
    title: 'Derechos sobre sus datos',
    text: 'Cada persona descarga sus datos y puede pedir corregirlos o borrarlos.',
  },
  {
    icon: <IconDojo />,
    title: 'Reglas claras',
    text: 'Los datos son de tu escuela. Dojirapp los cuida por encargo, con un acuerdo que aceptas al empezar.',
  },
  {
    icon: <IconCheck />,
    title: 'Seguridad',
    text: 'Conexión cifrada, verificación en dos pasos y respaldos cifrados semanales.',
  },
  {
    icon: <IconSettings />,
    title: 'Solo lo necesario',
    text: 'La ficha de salud es opcional y solo la ve quien enseña. Lo que ya no hace falta se borra solo.',
  },
]

const STEPS = [
  {
    n: '01',
    title: 'Nos escribes',
    text: 'Desde Planes o a contacto@dojirapp.cl, y te habilitamos la cuenta.',
  },
  {
    n: '02',
    title: 'Cargas tu escuela',
    text: 'Tu arte marcial, tus grados y tu lista de alumnos. Después invitas a los apoderados.',
  },
  {
    n: '03',
    title: 'Pasas la primera lista',
    text: 'Empieza por la asistencia y suma lo demás cuando quieras.',
  },
]

const FAQS = [
  {
    q: '¿Qué es Dojirapp?',
    a: 'Una app para llevar tu escuela de artes marciales: alumnos, asistencia, exámenes, material y mensualidades. Alumnos y apoderados entran con su propia cuenta.',
  },
  {
    q: '¿Sirve para mi arte marcial?',
    a: 'Sí. Cargas tus cintas con su numeración (kyu, dan, gup) o nombras los niveles como prefieras.',
  },
  {
    q: '¿Funciona si en el dojo no hay señal?',
    a: 'Sí. La lista se guarda en el teléfono y se envía al volver la conexión. Los planes de clase también se ven sin señal.',
  },
  {
    q: '¿Cómo funcionan los exámenes?',
    a: 'Defines qué pide cada grado y la app te muestra quién cumple. Lo convocas, lo evalúas con tu pauta y, si aprueba, recibe un diploma con folio verificable en línea.',
  },
  {
    q: '¿Los apoderados pueden entrar?',
    a: 'Sí, los invitas desde la ficha del alumno. Ven el avance, la asistencia y la mensualidad de cada hijo, y firman las autorizaciones. No ocupan cupo.',
  },
  {
    q: '¿Dojirapp cobra las mensualidades?',
    a: 'Si quieres, sí: conectas tu cuenta de Mercado Pago y las familias pagan desde la app; el dinero llega a tu cuenta, descontada la comisión de Mercado Pago y un 1,5% de Dojirapp. Si prefieres transferencia o efectivo, marcas lo pagado.',
  },
  {
    q: '¿El alumno ve todo el material?',
    a: 'No. Ve el material general y el de su grado y los anteriores. Lo demás no aparece hasta que llegue a ese grado o se lo habilites.',
  },
  {
    q: '¿Y si un alumno también ayuda a enseñar?',
    a: 'Lo dejas como instructor: pasa lista, publica material y toma exámenes, sin ocupar cupo.',
  },
  {
    q: '¿Qué cambia entre un plan y otro?',
    a: 'Cuántos alumnos puedes tener. Honbu suma quién está listo para rendir y Red permite varias sedes. Hajime es gratis.',
  },
  {
    q: '¿Puedo probarla antes?',
    a: 'Sí. Recorre la escuela de ejemplo o pide el plan Hajime, que es gratis.',
  },
  {
    q: '¿Cumple con la nueva ley de datos personales?',
    a: 'Sí: autorizaciones con registro, derechos sobre los datos, acuerdo de tratamiento con la escuela y cuidado de los menores.',
  },
  {
    q: '¿Cómo empiezo?',
    a: 'Escríbenos desde Planes o a contacto@dojirapp.cl con el nombre de tu escuela.',
  },
]

const SHARED_FEATURES = [
  'Lista de alumnos con su ficha',
  'Asistencia por clase, también sin señal',
  'Requisitos por grado, examen y diploma',
  'Material por grado: videos, PDF y más',
  'Cuenta para los apoderados',
  'Torneos, eventos y libreta de budo',
  'Mensualidades con planes y convenios',
]

const FALLBACK_PLANS: PublicBillingPlan[] = [
  {
    slug: 'dojo',
    name: 'Hajime',
    description: 'Para probar Dojirapp con un grupo chico, sin costo.',
    maxActiveStudents: 10,
    priceCents: 0,
    currency: 'CLP',
    requiresQuote: false,
    highlighted: false,
    features: SHARED_FEATURES,
  },
  {
    slug: 'escuela',
    name: 'Escuela',
    description: 'Para una escuela que ya está funcionando.',
    maxActiveStudents: 35,
    priceCents: 20_900,
    currency: 'CLP',
    requiresQuote: false,
    highlighted: true,
    features: SHARED_FEATURES,
  },
  {
    slug: 'honbu',
    name: 'Honbu',
    description: 'Para escuelas grandes. Suma quién está listo para rendir examen.',
    maxActiveStudents: 100,
    priceCents: 34_900,
    currency: 'CLP',
    requiresQuote: false,
    highlighted: false,
    features: [...SHARED_FEATURES, 'Quién está listo para rendir examen'],
  },
  {
    slug: 'organizacion',
    name: 'Red',
    description: 'Para asociaciones o escuelas con varias sedes. Cupo y acompañamiento a la medida.',
    maxActiveStudents: null,
    priceCents: 0,
    currency: 'CLP',
    requiresQuote: true,
    highlighted: false,
    features: [...SHARED_FEATURES, 'Varias sedes en una misma cuenta', 'Te ayudamos a ponerla en marcha'],
  },
]

function moveHeroSpot(event: React.MouseEvent<HTMLElement>) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const box = event.currentTarget.getBoundingClientRect()
  event.currentTarget.style.setProperty('--spot-x', `${event.clientX - box.left}px`)
  event.currentTarget.style.setProperty('--spot-y', `${event.clientY - box.top}px`)
}

export default function LandingPage() {
  useDocumentTitle()
  const [plans, setPlans] = useState<PublicBillingPlan[]>(FALLBACK_PLANS)
  const [rankId, setRankId] = useState<RankId>('cinturones')
  const [gradeOrder, setGradeOrder] = useState(2)
  const [peekChoice, setPeekChoice] = useState<{ key: string; title: string } | null>(null)
  const [releasedEarly, setReleasedEarly] = useState(false)
  const [role, setRole] = useState<'alumno' | 'apoderado' | 'instructor' | 'sensei'>('alumno')
  const [step, setStep] = useState(STEPS[0].n)
  const [typeTitle, setTypeTitle] = useState(CONTENT_TYPES[0].title)
  const rank = RANK_SYSTEMS.find(item => item.id === rankId) ?? RANK_SYSTEMS[0]
  const grade = rank.grades.find(item => item.order === gradeOrder) ?? rank.grades[1]
  const library = libraryFor(rank.grades).map(item => ({
    ...item,
    open: item.minOrder <= grade.order || (releasedEarly && item.title === 'Criterio de examen'),
  }))
  const visibleLibrary = library.filter(item => item.open)
  const peekKey = `${rank.id}:${grade.order}:${releasedEarly}`
  const peekTitle =
    peekChoice?.key === peekKey ? peekChoice.title : visibleLibrary[visibleLibrary.length - 1]?.title
  const peek = visibleLibrary.find(item => item.title === peekTitle) ?? visibleLibrary[0]
  const activeType = CONTENT_TYPES.find(item => item.title === typeTitle) ?? CONTENT_TYPES[0]
  const roleNeeds =
    role === 'alumno'
      ? STUDENT_NEEDS
      : role === 'apoderado'
        ? GUARDIAN_NEEDS
        : role === 'instructor'
          ? INSTRUCTOR_NEEDS
          : SENSEI_NEEDS
  const activeStep = STEPS.find(item => item.n === step) ?? STEPS[0]

  useEffect(() => {
    listPublicPlans()
      .then(setPlans)
      .catch(() => setPlans(FALLBACK_PLANS))
  }, [])

  useEffect(() => {
    const id = window.location.hash.replace('#', '')
    if (!id) return
    document.getElementById(id)?.scrollIntoView()
  }, [])


  return (
    <PublicShell current="inicio" wide>
      <div className="landing">
        <section
          className="landingHero"
          data-rank={rankId}
          data-belt={grade.tone}
          onMouseMove={moveHeroSpot}
        >
          <div className="landingHero-spot" aria-hidden="true" />
          <div className="landingHero-ring" aria-hidden="true" />
          <div className="landingInner">
            <div className="landingHero-grid">
              <div>
                <p className="kicker">{APP_TAGLINE}</p>
                <h1>
                  Menos planillas.
                  <span>Más tatami.</span>
                </h1>
                <p className="landingLead">
                  Lista, exámenes y mensualidades desde el teléfono. Tus alumnos ven su avance y los
                  apoderados siguen a sus hijos.
                </p>
                <div className="landingPills" aria-label="Qué incluye">
                  <a href="#dojo">Alumnos</a>
                  <a href="#dojo">Asistencia</a>
                  <a href="#dojo">Examen</a>
                  <a href="#contenido">Material</a>
                  <a href="#dojo">Torneos</a>
                  <a href="#roles">Familias</a>
                  <a href="#dojo">Mensualidades</a>
                </div>
                <div className="landingActions">
                  <a className="button landingBtn-strike" href="#planes">
                    Empezar
                  </a>
                  <DemoButton />
                </div>
                <a className="landingLaw" href="#datos">
                  <IconCheck />
                  Al día con la Ley 21.719 de protección de datos personales
                </a>
              </div>

              <figure className="landingHeroShots">
                <div className="landingHeroShot landingHeroShot--back">
                  <img
                    src="/landing/app/profesor-tatami.webp"
                    alt="Modo tatami de Dojirapp: la lista de la clase con botones Presente, Ausente y Tarde"
                    width={600}
                    height={1298}
                    decoding="async"
                  />
                </div>
                <div className="landingHeroShot landingHeroShot--front">
                  <img
                    src="/landing/app/profesor-inicio.webp"
                    alt="Inicio del profesor en Dojirapp: la clase de hoy, los alumnos, los convocados a examen y los próximos eventos"
                    width={600}
                    height={1298}
                    fetchPriority="high"
                    decoding="async"
                  />
                </div>
                <figcaption>Escuela de ejemplo</figcaption>
              </figure>
            </div>
          </div>
        </section>

        <section className="landingSection" id="dojo">
          <div className="landingInner">
            <p className="kicker">Qué incluye</p>
            <h2 className="landingH2">Lo que hoy llevas en cuadernos y grupos</h2>
            <p className="landingIntro">
              Tú enseñas. Dojirapp lleva el resto.
            </p>
            <div className="landingFeatures">
              {PILLARS.map(item => (
                <article key={item.title} className="landingFeature">
                  <span className="landingFeature-icon" aria-hidden="true">
                    {item.icon}
                  </span>
                  <h3>{item.title}</h3>
                  <p>{item.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="landingSection landingSection--ink" id="contenido">
          <div className="landingInner">
            <p className="kicker">Material</p>
            <h2 className="landingH2">Cada alumno ve lo de su grado</h2>
            <p className="landingIntro">
              Cada material va asociado a un grado. Lo de grados superiores queda oculto hasta que el alumno
              llegue.
            </p>
            <div className="landingTypes" role="tablist" aria-label="Tipos de contenido">
              {CONTENT_TYPES.map(item => (
                <button
                  key={item.title}
                  type="button"
                  role="tab"
                  aria-selected={item.title === typeTitle}
                  className={`landingType${item.title === typeTitle ? ' is-on' : ''}`}
                  onClick={() => setTypeTitle(item.title)}
                >
                  <span className="landingType-mark">{item.mark}</span>
                  <h3>{item.title}</h3>
                </button>
              ))}
            </div>
            <article className={`landingType-stage visor-${activeType.kind}`} aria-live="polite">
              <div className="landingVisor-stage" aria-hidden="true">
                {activeType.kind === 'video' ? <span className="landingVisor-play" /> : null}
                {activeType.kind === 'pdf' ? <span className="landingVisor-page" /> : null}
                {activeType.kind === 'text' ? (
                  <span className="landingVisor-lines">
                    <i />
                    <i />
                    <i />
                  </span>
                ) : null}
                {activeType.kind === 'link' ? <span className="landingVisor-chip" /> : null}
              </div>
              <div>
                <h3>{activeType.title}</h3>
                <p>{activeType.text}</p>
              </div>
            </article>

            <div className="landingStudio">
              <div className="landingRankSwitch" role="tablist" aria-label="Cómo se llaman los grados">
                {RANK_SYSTEMS.map(item => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={item.id === rankId}
                    className={item.id === rankId ? 'is-on' : undefined}
                    onClick={() => {
                      setRankId(item.id)
                      setGradeOrder(2)
                    }}
                  >
                    {item.label}
                    <small>{item.hint}</small>
                  </button>
                ))}
              </div>
              <div
                className={rank.visual === 'belt' ? 'landingBelt' : 'landingGradeTrack'}
                role="tablist"
                aria-label="Probar un grado"
              >
                {rank.visual === 'belt' ? <span className="landingBelt-end" aria-hidden="true" /> : null}
                {rank.grades.map(item => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={item.id === grade.id}
                    className={`${rank.visual === 'belt' ? `landingBelt-seg belt-${item.id}` : 'landingGradeBtn'}${
                      item.id === grade.id ? ' is-on' : ''
                    }${item.order <= grade.order ? ' is-reached' : ''}`}
                    onClick={() => setGradeOrder(item.order)}
                  >
                    {item.name}
                  </button>
                ))}
              </div>
              <p className="landingBelt-caption">
                Así lo ve un alumno en {gradeLabel(grade)}.
              </p>
              <label className="landingRelease">
                <input
                  type="checkbox"
                  checked={releasedEarly}
                  onChange={event => setReleasedEarly(event.target.checked)}
                />
                Adelantarle el criterio de examen
              </label>
              <ul className="landingStudio-list">
                {visibleLibrary.map(item => (
                  <li key={item.title}>
                    <button
                      type="button"
                      className={`landingPreview-row is-open${item.title === peek?.title ? ' is-on' : ''}`}
                      onClick={() => setPeekChoice({ key: peekKey, title: item.title })}
                      aria-pressed={item.title === peek?.title}
                      aria-label={`${item.title}. ${item.type}`}
                    >
                      <span className="landingPreview-grade">{item.title}</span>
                      <span className="landingPreview-status">{item.type}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="landingSection landingSection--ink" id="roles">
          <div className="landingInner">
            <p className="kicker">Para cada uno</p>
            <h2 className="landingH2">Cada persona entra a lo suyo</h2>
            <div
              className="landingRoleSwitch"
              role="tablist"
              aria-label="Ver como alumno, apoderado, instructor o profesor"
            >
              <button
                type="button"
                role="tab"
                aria-selected={role === 'alumno'}
                className={role === 'alumno' ? 'is-on' : undefined}
                onClick={() => setRole('alumno')}
              >
                Alumno
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={role === 'apoderado'}
                className={role === 'apoderado' ? 'is-on' : undefined}
                onClick={() => setRole('apoderado')}
              >
                Apoderado
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={role === 'instructor'}
                className={role === 'instructor' ? 'is-on' : undefined}
                onClick={() => setRole('instructor')}
              >
                Instructor
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={role === 'sensei'}
                className={role === 'sensei' ? 'is-on' : undefined}
                onClick={() => setRole('sensei')}
              >
                Profesor
              </button>
            </div>
            <p className="landingIntro">
              {role === 'alumno'
                ? 'Su avance, sus clases y su material.'
                : role === 'apoderado'
                  ? 'Una cuenta para seguir a todos sus hijos, aunque estén en escuelas distintas.'
                  : role === 'instructor'
                    ? 'Entrena y ayuda a enseñar, con las herramientas de clase del profesor.'
                    : 'Toda la escuela desde el teléfono.'}
            </p>
            <div className="landingFeatures">
              {roleNeeds.map(item => (
                <article key={item.title} className="landingFeature">
                  <span className="landingFeature-icon" aria-hidden="true">
                    {item.icon}
                  </span>
                  <h3>{item.title}</h3>
                  <p>{item.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="landingSection" id="camino">
          <div className="landingInner">
            <p className="kicker">Cómo empezar</p>
            <h2 className="landingH2">Tu escuela andando en tres pasos</h2>
            <div className="landingPath">
              <ol>
                {STEPS.map(item => (
                  <li key={item.n}>
                    <button
                      type="button"
                      className={item.n === step ? 'is-on' : undefined}
                      onClick={() => setStep(item.n)}
                    >
                      <span>{item.n}</span>
                      {item.title}
                    </button>
                  </li>
                ))}
              </ol>
              <p className="landingPath-copy">{activeStep.text}</p>
            </div>
          </div>
        </section>

        <section className="landingSection landingSection--ink" id="planes">
          <div className="landingInner">
            <p className="kicker">Planes</p>
            <h2 className="landingH2">Elige según cuántos alumnos tienes</h2>
            <p className="landingIntro">
              Lo que cambia es cuántos alumnos puedes tener. Valores mensuales.
            </p>

            <div className="plan-grid landingPlans">
              {plans.map(plan => (
                <article
                  key={plan.slug}
                  className={`card plan-card${plan.highlighted ? ' highlighted' : ''}`}
                >
                  {plan.highlighted ? <div className="pill pill-exam">Recomendado</div> : null}
                  <h3>{plan.name}</h3>
                  <p className="plan-price">{formatPlanPrice(plan.priceCents, plan.requiresQuote)}</p>
                  <p className="muted">{formatSeatCap(plan.maxActiveStudents)}</p>
                  <p className="landingPlan-copy">{plan.description}</p>
                  <ul className="plan-features">
                    {(plan.features ?? []).map(feature => (
                      <li key={feature}>{feature}</li>
                    ))}
                  </ul>
                  <Link className="button" to={planHref(plan)}>
                    {planCta(plan)}
                  </Link>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="landingSection" id="faq">
          <div className="landingInner">
            <p className="kicker">Preguntas</p>
            <h2 className="landingH2">Preguntas frecuentes</h2>
            <div className="landingFaq">
              {FAQS.map(item => (
                <details key={item.q} className="landingFaq-item">
                  <summary>{item.q}</summary>
                  <p>{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="landingSection landingSection--ink" id="datos">
          <div className="landingInner">
            <p className="kicker">Ley 21.719</p>
            <h2 className="landingH2">Al día con la nueva ley de datos</h2>
            <p className="landingIntro">
              Dojirapp ya trae lo que pide la nueva ley de protección de datos personales, también para
              los menores de edad.
            </p>
            <div className="landingFeatures">
              {PRIVACY_FEATURES.map(item => (
                <article key={item.title} className="landingFeature">
                  <span className="landingFeature-icon" aria-hidden="true">
                    {item.icon}
                  </span>
                  <h3>{item.title}</h3>
                  <p>{item.text}</p>
                </article>
              ))}
            </div>
            <div className="landingLaw-links">
              <Link to="/privacy">Política de privacidad</Link>
              <Link to="/autorizaciones">Autorizaciones del alumno</Link>
              <Link to="/acuerdo-dojo">Acuerdo con la escuela</Link>
              <a href={`mailto:${LEGAL.privacyEmail}`}>{LEGAL.privacyEmail}</a>
            </div>
          </div>
        </section>

        <section className="landingCta">
          <div className="landingInner">
            <h2 className="landingH2">¿Tu escuela todavía vive en el grupo de WhatsApp?</h2>
            <p>Créala en un minuto y empieza gratis. Si te ayudamos a pasarla, escríbenos.</p>
            <div className="landingActions">
              <Link className="button landingBtn-strike" to="/crear-escuela">
                Crear mi escuela
              </Link>
              <DemoButton />
              <Link className="button secondary" to="/login">
                Entrar
              </Link>
            </div>
          </div>
        </section>

        <footer className="landingFoot">
          <div className="landingInner">
            <span>
              {APP_NAME}
              <small> · {APP_TAGLINE}</small>
            </span>
            <nav>
              <a href="#dojo">Cómo funciona</a>
              <Link to="/planes">Planes</Link>
              <Link to="/ayuda">Ayuda</Link>
              <Link to="/soporte">Soporte</Link>
              <Link to="/marca">Marca</Link>
              <Link to="/privacy">Privacidad</Link>
              {' · '}
              <Link to="/terminos">Términos</Link>
              {' · '}
              <Link to="/cookies">Cookies</Link>
              {' · '}
              <Link to="/autorizaciones">Autorizaciones</Link>
              <a href={`mailto:${LEGAL.contactEmail}`}>{LEGAL.contactEmail}</a>
              <Link to="/login">Entrar</Link>
            </nav>
          </div>
        </footer>
      </div>
    </PublicShell>
  )
}

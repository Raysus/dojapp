import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { APP_NAME, APP_TAGLINE, formatPlanPrice, formatSeatCap } from '../brand'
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
  { title: 'Video', kind: 'video', mark: '01', text: 'Una técnica o una clase completa, desde YouTube o subiendo el archivo.' },
  { title: 'PDF', kind: 'pdf', mark: '02', text: 'Reglamentos y apuntes que se leen en la app, sin andar reenviando archivos.' },
  { title: 'Texto', kind: 'text', mark: '03', text: 'Una nota corta: los detalles de un movimiento o lo que se evalúa en el examen.' },
  { title: 'Enlace', kind: 'link', mark: '04', text: 'La carpeta de Drive o la lista de videos que ya usas.' },
]

const STUDENT_NEEDS = [
  {
    icon: <IconDojo />,
    title: 'Su material',
    text: 'Los videos y apuntes de su grado y de los anteriores, directo en la app.',
  },
  {
    icon: <IconCheck />,
    title: 'Su avance',
    text: 'Cuántas clases lleva, qué le falta para el siguiente grado y su historial.',
  },
  {
    icon: <IconUser />,
    title: 'El aviso de examen',
    text: 'Cuando el profesor lo convoca, lo ve en su inicio junto al grado al que postula.',
  },
]

const GUARDIAN_NEEDS = [
  {
    icon: <IconUser />,
    title: 'Sigue a sus hijos',
    text: 'Grado, asistencia, próxima clase y mensualidad de cada hijo, en una sola pantalla.',
  },
  {
    icon: <IconDojo />,
    title: 'Se entera del examen',
    text: 'Si el profesor convoca a su hijo, el aviso también le llega a él, con la fecha y el grado.',
  },
  {
    icon: <IconCheck />,
    title: 'Firma sin papeles',
    text: 'Autoriza el uso de imagen, los torneos y los avisos desde su teléfono. Queda registrado quién firmó y cuándo.',
  },
]

const SENSEI_NEEDS = [
  {
    icon: <IconUser />,
    title: 'Pasa lista',
    text: 'Elige la clase y marca presente, ausente o tarde. Funciona aunque no haya señal.',
  },
  {
    icon: <IconSettings />,
    title: 'Toma examen',
    text: 'Ve quién cumple los requisitos, convócalo y evalúa con tu pauta. Quien aprueba recibe su diploma.',
  },
  {
    icon: <IconDojo />,
    title: 'Comparte material',
    text: 'Sube un video o un apunte y elige para qué grado es. Cada alumno ve lo que le corresponde.',
  },
]

const INSTRUCTOR_NEEDS = [
  {
    icon: <IconDojo />,
    title: 'Ve todo el material',
    text: 'No solo hasta su grado: tiene acceso a todo para poder enseñarlo.',
  },
  {
    icon: <IconUser />,
    title: 'Pasa lista y toma examen',
    text: 'Igual que el profesor, desde su propio teléfono.',
  },
  {
    icon: <IconCheck />,
    title: 'No ocupa cupo',
    text: 'Los instructores no cuentan en el límite de alumnos del plan.',
  },
]

const PILLARS = [
  {
    icon: <IconUser />,
    title: 'Alumnos',
    text: 'La ficha de cada alumno con su grado, su contacto de emergencia y lo que necesitas saber de su salud, a mano en clase.',
  },
  {
    icon: <IconCheck />,
    title: 'Asistencia',
    text: 'Pasa lista en segundos. Si en el dojo no hay señal, se guarda en el teléfono y se envía sola después.',
  },
  {
    icon: <IconDojo />,
    title: 'Requisitos por grado',
    text: 'Define cuánto tiempo, cuántas clases y qué edad pide cada grado. La app te muestra quién ya cumple y cuánto le falta al resto.',
  },
  {
    icon: <IconSettings />,
    title: 'Examen y diploma',
    text: 'Convoca, evalúa con tu pauta y registra el resultado. Quien aprueba sube de grado y recibe un diploma que cualquiera puede verificar.',
  },
  {
    icon: <IconUser />,
    title: 'Seguimiento',
    text: 'Ve quién dejó de venir y cómo van los nuevos, y escríbeles por WhatsApp con un toque.',
  },
  {
    icon: <IconCheck />,
    title: 'Familias',
    text: 'Los apoderados tienen su propia cuenta: ven cómo van sus hijos, reciben el aviso de examen y firman las autorizaciones.',
  },
  {
    icon: <IconSettings />,
    title: 'Material',
    text: 'Sube videos, PDF, textos o enlaces. Cada alumno ve solo lo que corresponde a su grado.',
  },
  {
    icon: <IconDojo />,
    title: 'Planes de clase',
    text: 'Arma tus clases por bloques, guárdalas y vuelve a usarlas. Se ven en el tatami aunque no haya señal.',
  },
  {
    icon: <IconDojo />,
    title: 'Torneos',
    text: 'Inscripciones, categorías, llaves y medallas. Cada resultado queda en la historia del alumno.',
  },
  {
    icon: <IconSettings />,
    title: 'Libreta de budo',
    text: 'Los seminarios y cursos de cada alumno, en una libreta que lo acompaña si se cambia a otra escuela de su organización.',
  },
  {
    icon: <IconDojo />,
    title: 'Eventos',
    text: 'Publica seminarios, encuentros o fechas de examen, y tus alumnos los ven en su inicio.',
  },
  {
    icon: <IconDojo />,
    title: 'Estadísticas',
    text: 'La asistencia y el avance de la escuela de un vistazo. En Honbu, además, quién está listo para rendir.',
  },
  {
    icon: <IconSettings />,
    title: 'Mensualidades',
    text: 'Define la mensualidad, otros planes y convenios. Cada mes la app anota lo que debe cada alumno y le avisa antes del vencimiento. El pago sigue siendo directo a ti.',
  },
]

const PRIVACY_FEATURES = [
  {
    icon: <IconCheck />,
    title: 'Autorizaciones',
    text: 'Uso de imagen, videos, avisos y torneos. Cada alumno acepta o rechaza, y su respuesta queda guardada con fecha.',
  },
  {
    icon: <IconUser />,
    title: 'Menores de edad',
    text: 'El apoderado firma por su hijo desde su cuenta. Tú ves de inmediato a quién no puedes fotografiar ni publicar.',
  },
  {
    icon: <IconSettings />,
    title: 'Derechos sobre sus datos',
    text: 'Cada persona puede descargar sus datos desde su cuenta y pedir que se corrijan o se borren.',
  },
  {
    icon: <IconDojo />,
    title: 'Reglas claras',
    text: 'Tu escuela decide sobre los datos de sus alumnos y Dojirapp los cuida por encargo, con un acuerdo que aceptas al empezar.',
  },
  {
    icon: <IconCheck />,
    title: 'Seguridad',
    text: 'Conexión cifrada, verificación en dos pasos, respaldos cifrados cada semana, y cada persona ve solo lo que le corresponde.',
  },
  {
    icon: <IconSettings />,
    title: 'Solo lo necesario',
    text: 'La ficha de salud es opcional y solo la ve quien enseña. Los datos que ya no hacen falta se borran solos.',
  },
]

const HERO_PANELS = [
  { id: 'alumno', label: 'Alumno' },
  { id: 'lista', label: 'Lista' },
  { id: 'examen', label: 'Examen' },
  { id: 'caja', label: 'Caja' },
] as const

type HeroPanel = (typeof HERO_PANELS)[number]['id']

const LIST_PREVIEW = [
  { name: 'Ana Soto', mark: 'Presente', tone: 'ok' },
  { name: 'Diego Rivas', mark: 'Tarde', tone: 'late' },
  { name: 'Camila Núñez', mark: 'Ausente', tone: 'off' },
]

const EXAM_PREVIEW = [
  { name: 'Ana Soto', mark: 'Llamada · Verde', tone: 'exam' },
  { name: 'Diego Rivas', mark: 'Aprobado', tone: 'ok' },
  { name: 'Camila Núñez', mark: 'Aplazada', tone: 'late' },
]

const CASH_PREVIEW = [
  { name: 'Mensualidades', mark: '+ $380.000', tone: 'ok' },
  { name: 'Arriendo', mark: '− $220.000', tone: 'off' },
  { name: 'Vence el 5', mark: '3 pendientes', tone: 'late' },
]

const APP_SHOTS = {
  profesor: [
    { src: 'profesor-inicio', title: 'Inicio', text: 'La clase de hoy, los convocados a examen y los próximos eventos.' },
    { src: 'profesor-tatami', title: 'Modo tatami', text: 'Botones grandes para pasar lista en la entrada del dojo, incluso sin señal.' },
    { src: 'profesor-examen', title: 'Examen', text: 'Anotas el resultado y quien aprueba sube de grado.' },
    { src: 'profesor-grados', title: 'Requisitos por grado', text: 'Cuánto tiempo, cuántas clases y qué edad pide cada grado.' },
    { src: 'profesor-seguimiento', title: 'Seguimiento', text: 'Los nuevos y los que dejaron de venir, con WhatsApp a un toque.' },
    { src: 'profesor-autorizaciones', title: 'Autorizaciones', text: 'Quién firmó y a quién no puedes fotografiar.' },
  ],
  alumno: [
    { src: 'alumno-inicio', title: 'Inicio', text: 'Su grado, su asistencia y lo que se viene.' },
    { src: 'alumno-progreso', title: 'Mi progreso', text: 'Cuánto le falta para el siguiente grado y su historial.' },
    { src: 'alumno-clases', title: 'Clases y eventos', text: 'El horario semanal y los próximos encuentros.' },
    { src: 'alumno-material', title: 'Material', text: 'Lo de su grado y de los anteriores.' },
  ],
  apoderado: [
    { src: 'apoderado-familia', title: 'Mi familia', text: 'El avance de cada hijo, la próxima clase y los avisos.' },
    { src: 'apoderado-firmas', title: 'Firmas', text: 'Las autorizaciones de sus hijos, firmadas desde el teléfono.' },
  ],
} as const

type ShotRole = keyof typeof APP_SHOTS

const SHOT_ROLES: { id: ShotRole; label: string }[] = [
  { id: 'profesor', label: 'Profesor' },
  { id: 'alumno', label: 'Alumno' },
  { id: 'apoderado', label: 'Apoderado' },
]

const STEPS = [
  {
    n: '01',
    title: 'Nos escribes',
    text: 'Cuéntanos de tu escuela desde Planes o a contacto@dojirapp.cl, y te habilitamos la cuenta.',
  },
  {
    n: '02',
    title: 'Cargas tu escuela',
    text: 'Tu arte marcial, tus grados y tu lista de alumnos. Después invitas a los apoderados.',
  },
  {
    n: '03',
    title: 'Pasas la primera lista',
    text: 'Empieza por la asistencia. El examen, el material y las mensualidades los vas sumando cuando quieras.',
  },
]

const FAQS = [
  {
    q: '¿Qué es Dojirapp?',
    a: 'Una app para llevar tu escuela de artes marciales: la lista de alumnos, la asistencia, los exámenes, el material de estudio y las mensualidades. Tus alumnos y sus apoderados también entran, cada uno con su propia cuenta.',
  },
  {
    q: '¿Sirve para mi arte marcial?',
    a: 'Sí. Funciona con judo, karate, taekwondo, jiu-jitsu, kung fu o cualquier otro. Si tu arte usa cintas, cargas las tuyas con su numeración (kyu, dan, gup). Si no, nombras los niveles como prefieras.',
  },
  {
    q: '¿Funciona si en el dojo no hay señal?',
    a: 'Sí. La lista se guarda en el teléfono y se envía sola cuando vuelve la conexión. Los planes de clase también se ven sin señal.',
  },
  {
    q: '¿Cómo funcionan los exámenes?',
    a: 'Defines qué pide cada grado (tiempo, clases, edad) y la app te muestra quién cumple. Lo convocas, el alumno recibe el aviso y el día del examen lo evalúas con tu pauta. Si aprueba, sube de grado y recibe un diploma con folio que cualquiera puede verificar en línea.',
  },
  {
    q: '¿Los apoderados pueden entrar?',
    a: 'Sí. Los invitas desde la ficha del alumno y les llega un enlace al correo. Ven el avance, la asistencia y la mensualidad de cada hijo, reciben el aviso de examen y firman las autorizaciones. No ocupan cupo de alumno.',
  },
  {
    q: '¿Dojirapp cobra las mensualidades?',
    a: 'No: te ayuda a llevarlas, pero el cobro sigue siendo tuyo. Defines la mensualidad, otros planes y convenios (hermanos, becas, empresas), y cada mes la app anota lo que debe cada alumno y le recuerda la fecha. El alumno te paga a ti, como siempre, y tú marcas lo pagado.',
  },
  {
    q: '¿El alumno ve todo el material?',
    a: 'No. Ve el material general y el de su grado y los anteriores. Lo de grados más avanzados no aparece, ni siquiera el título, hasta que llegue a ese grado o tú se lo habilites.',
  },
  {
    q: '¿Y si un alumno también ayuda a enseñar?',
    a: 'Lo dejas como instructor. Puede pasar lista, publicar material y tomar exámenes, ve todo el material y no ocupa cupo de alumno.',
  },
  {
    q: '¿Qué cambia entre un plan y otro?',
    a: 'Sobre todo, cuántos alumnos puedes tener. Honbu suma estadísticas de quién está listo para rendir y Red permite varias sedes en una misma cuenta. Hajime es gratis, para probar con un grupo chico.',
  },
  {
    q: '¿Puedo probarla antes?',
    a: 'Sí. Entra a la escuela de ejemplo y recórrela como profesor, alumno o apoderado, o pide el plan Hajime, que no tiene costo.',
  },
  {
    q: '¿Cumple con la nueva ley de datos personales?',
    a: 'Sí. Dojirapp está preparada para la Ley 21.719: autorizaciones con registro, derechos de cada persona sobre sus datos, un acuerdo de tratamiento con la escuela y cuidado especial con los menores de edad.',
  },
  {
    q: '¿Cómo empiezo?',
    a: 'Escríbenos desde Planes o a contacto@dojirapp.cl con el nombre de tu escuela y te habilitamos la cuenta.',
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
  const [heroPanel, setHeroPanel] = useState<HeroPanel>('alumno')
  const [step, setStep] = useState(STEPS[0].n)
  const [typeTitle, setTypeTitle] = useState(CONTENT_TYPES[0].title)
  const [shotRole, setShotRole] = useState<ShotRole>('profesor')

  const rank = RANK_SYSTEMS.find(item => item.id === rankId) ?? RANK_SYSTEMS[0]
  const grade = rank.grades.find(item => item.order === gradeOrder) ?? rank.grades[1]
  const nextGrade = rank.grades.find(item => item.order === grade.order + 1)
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
                  Pasa lista desde el teléfono, sabe quién está listo para rendir examen y lleva las
                  mensualidades sin cuaderno. Tus alumnos ven su avance y los apoderados siguen a sus
                  hijos desde su propia cuenta.
                </p>
                <div className="landingPills" aria-label="Qué incluye">
                  <a href="#dojo">Alumnos</a>
                  <a href="#dojo">Asistencia</a>
                  <a href="#dojo">Examen</a>
                  <a href="#contenido">Material</a>
                  <a href="#dojo">Torneos</a>
                  <a href="#roles">Familias</a>
                  <a href="#dojo">Mensualidades</a>
                  <a href="#app">Pantallas</a>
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

              <aside className="landingDevice" aria-live="polite" aria-label="Vista de la app">
                <div className="landingDevice-chrome" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </div>
                <div className="landingDevice-tabs" role="tablist" aria-label="Paneles de la app">
                  {HERO_PANELS.map(item => (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={heroPanel === item.id}
                      className={heroPanel === item.id ? 'is-on' : undefined}
                      onClick={() => setHeroPanel(item.id)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <div className="landingDevice-screen">
                  {heroPanel === 'alumno' ? (
                    <>
                      <div className="landingPreview-top">
                        <p className="landingPreview-kicker">Mi entrenamiento</p>
                        <p className="landingPreview-meta">{gradeLabel(grade)}</p>
                      </div>
                      {nextGrade ? (
                        <p className="landingPreview-exam">
                          Estás llamado a examen ({gradeLabel(nextGrade)})
                        </p>
                      ) : (
                        <p className="landingPreview-exam is-quiet">Último grado</p>
                      )}
                      <ul>
                        {visibleLibrary.map(item => (
                          <li key={item.title}>
                            <span className="landingPreview-row is-open">
                              <span className="landingPreview-grade">{item.title}</span>
                              <span className="landingPreview-status">{item.type}</span>
                            </span>
                          </li>
                        ))}
                      </ul>
                      <p className="landingPreview-foot">Asistencia 12/16 clases</p>
                    </>
                  ) : null}
                  {heroPanel === 'lista' ? (
                    <>
                      <div className="landingPreview-top">
                        <p className="landingPreview-kicker">Asistencia</p>
                        <p className="landingPreview-meta">Clase de hoy</p>
                      </div>
                      <ul>
                        {LIST_PREVIEW.map(item => (
                          <li key={item.name}>
                            <span className={`landingPreview-row is-open tone-${item.tone}`}>
                              <span className="landingPreview-grade">{item.name}</span>
                              <span className="landingPreview-status">{item.mark}</span>
                            </span>
                          </li>
                        ))}
                      </ul>
                      <p className="landingPreview-foot">8 presentes · 1 tarde · 2 ausentes</p>
                    </>
                  ) : null}
                  {heroPanel === 'examen' ? (
                    <>
                      <div className="landingPreview-top">
                        <p className="landingPreview-kicker">Convocados</p>
                        <p className="landingPreview-meta">Examen de marzo</p>
                      </div>
                      <ul>
                        {EXAM_PREVIEW.map(item => (
                          <li key={item.name}>
                            <span className={`landingPreview-row is-open tone-${item.tone}`}>
                              <span className="landingPreview-grade">{item.name}</span>
                              <span className="landingPreview-status">{item.mark}</span>
                            </span>
                          </li>
                        ))}
                      </ul>
                      <p className="landingPreview-foot">Quien aprueba sube de grado</p>
                    </>
                  ) : null}
                  {heroPanel === 'caja' ? (
                    <>
                      <div className="landingPreview-top">
                        <p className="landingPreview-kicker">Caja</p>
                        <p className="landingPreview-meta">Marzo</p>
                      </div>
                      <ul>
                        {CASH_PREVIEW.map(item => (
                          <li key={item.name}>
                            <span className={`landingPreview-row is-open tone-${item.tone}`}>
                              <span className="landingPreview-grade">{item.name}</span>
                              <span className="landingPreview-status">{item.mark}</span>
                            </span>
                          </li>
                        ))}
                      </ul>
                      <p className="landingPreview-foot">El pago va directo a la escuela</p>
                    </>
                  ) : null}
                </div>
              </aside>
            </div>
          </div>
        </section>

        <section className="landingSection landingSection--ink" id="app">
          <div className="landingInner">
            <p className="kicker">La app por dentro</p>
            <h2 className="landingH2">Así se ve en el teléfono</h2>
            <p className="landingIntro">
              Son pantallas de Dojo Kaizen, una escuela de ejemplo. Puedes entrar y recorrerla: nada de lo
              que hagas se guarda.
            </p>
            <div
              className="landingRoleSwitch"
              role="tablist"
              aria-label="Ver la app como profesor, alumno o apoderado"
            >
              {SHOT_ROLES.map(item => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={shotRole === item.id}
                  className={shotRole === item.id ? 'is-on' : undefined}
                  onClick={() => setShotRole(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <ul className="landingShots" aria-live="polite">
              {APP_SHOTS[shotRole].map(shot => (
                <li key={shot.src} className="landingShot">
                  <div className="landingShot-frame">
                    <img
                      src={`/landing/app/${shot.src}.webp`}
                      alt={`Pantalla ${shot.title} de Dojirapp`}
                      width={600}
                      height={1298}
                      loading="lazy"
                      decoding="async"
                    />
                  </div>
                  <h3>{shot.title}</h3>
                  <p>{shot.text}</p>
                </li>
              ))}
            </ul>
            <div className="landingActions">
              <DemoButton label="Recorrer la escuela de ejemplo" />
            </div>
          </div>
        </section>

        <section className="landingSection" id="dojo">
          <div className="landingInner">
            <p className="kicker">Qué incluye</p>
            <h2 className="landingH2">Lo que hoy llevas en cuadernos y grupos</h2>
            <p className="landingIntro">
              La técnica la enseñas tú. Dojirapp se encarga del resto: la lista, los exámenes, el material y
              las mensualidades.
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
              Sube videos, PDF, textos o enlaces y elige a qué grado corresponden. El alumno ve lo suyo y lo
              de grados anteriores; lo que viene después queda oculto hasta que llegue. Pruébalo abajo.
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
                Un alumno en {gradeLabel(grade)} ve el material para todos y el de su grado. Lo siguiente
                queda oculto.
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
                ? 'Entra con su correo y encuentra su avance, sus clases y el material de su grado.'
                : role === 'apoderado'
                  ? 'La escuela lo invita desde la ficha del alumno. Con una sola cuenta sigue a todos sus hijos, aunque estén en escuelas distintas.'
                  : role === 'instructor'
                    ? 'Para quien entrena y además ayuda a enseñar. Tiene las herramientas de clase del profesor.'
                    : 'Maneja toda la escuela desde el teléfono: lista, exámenes, material, torneos y mensualidades.'}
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
              Lista, asistencia, examen, material, familias y mensualidades vienen en todos los planes. Lo
              que cambia es cuántos alumnos puedes tener. Valores mensuales + IVA.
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
                  <Link className="button" to={`/planes?plan=${plan.slug}#plan-lead`}>
                    {plan.priceCents === 0 && !plan.requiresQuote
                      ? 'Empezar sin costo'
                      : plan.requiresQuote
                        ? 'Pedir cotización'
                        : 'Quiero este plan'}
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
              La lista de una escuela tiene nombres, fechas de nacimiento, fotos y, muchas veces, menores de
              edad. Dojirapp ya trae lo que pide la nueva ley chilena de protección de datos personales,
              para que tu escuela no tenga que armarlo aparte.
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
            <p>Cuéntanos de ella y te ayudamos a dejarla funcionando en Dojirapp.</p>
            <div className="landingActions">
              <Link className="button landingBtn-strike" to="/planes">
                Pedir un plan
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

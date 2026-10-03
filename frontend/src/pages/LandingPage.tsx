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
    { title: 'Reglamento', type: 'PDF · Global', minOrder: 0, kind: 'pdf' as const },
    { title: 'Saludo y técnica base', type: `Video · ${gradeLabel(grades[0])}`, minOrder: 1, kind: 'video' as const },
    { title: 'Forma del grado', type: `Video · ${gradeLabel(grades[1])}`, minOrder: 2, kind: 'video' as const },
    { title: 'Combate', type: `Texto · ${gradeLabel(grades[2])}`, minOrder: 3, kind: 'text' as const },
    { title: 'Criterio de examen', type: `PDF · ${gradeLabel(grades[3])}`, minOrder: 4, kind: 'pdf' as const },
  ]
}

const CONTENT_TYPES: { title: string; kind: ContentKind; mark: string; text: string }[] = [
  { title: 'Video', kind: 'video', mark: '01', text: 'La técnica o la clase, en el visor. YouTube o un archivo directo.' },
  { title: 'PDF', kind: 'pdf', mark: '02', text: 'Reglamento y apuntes. Se leen acá, sin reenviar el archivo.' },
  { title: 'Texto', kind: 'text', mark: '03', text: 'La nota del movimiento o el criterio del examen, en dos toques.' },
  { title: 'Enlace', kind: 'link', mark: '04', text: 'El drive o la playlist que ya usas, atado a un grado o global al estilo.' },
]

const SCOPE = [
  {
    title: 'Estilo',
    text: 'El arte marcial de la escuela: judo, taekwondo, karate, jiu-jitsu, kung fu u otro. Ahí viven los grados y el archivo. Si el arte usa cintas, la cinta es el grado, con su numeración si la tiene. Si no usa cinta, el nombre es libre.',
  },
  {
    title: 'Global',
    text: 'Sin grado. Reglamento, historia, normas. Lo ve todo alumno de ese estilo, esté en el primer nivel o en el último.',
  },
  {
    title: 'Por grado',
    text: 'Atado a un grado. El alumno ve el suyo y los anteriores. El de más adelante no aparece, ni siquiera el título, salvo que el profesor lo publique en un grado que el alumno ya tenga.',
  },
  {
    title: 'Sedes',
    text: 'La escuela es la sede: lista, asistencia, examen y caja. Varias sedes del mismo estilo comparten el material. Una organización las agrupa (plan Red).',
  },
]

const STUDENT_NEEDS = [
  {
    icon: <IconDojo />,
    title: 'Hasta su grado',
    text: 'Ve el material de su grado y el que ya recorrió. El de más adelante no aparece hasta que el profesor lo habilite o apruebe el examen.',
  },
  {
    icon: <IconCheck />,
    title: 'Lo abre en la app',
    text: 'Entra a Mi entrenamiento, ve el tipo (video, PDF, texto o enlace) y lo estudia en el visor.',
  },
  {
    icon: <IconUser />,
    title: 'Sabe si hay examen',
    text: 'Si el profesor lo convoca, el aviso sale en su panel, con el grado al que apunta. También ve su asistencia, su horario y su libreta.',
  },
]

const GUARDIAN_NEEDS = [
  {
    icon: <IconUser />,
    title: 'Sigue a sus hijos',
    text: 'Grado, asistencia, próxima clase, eventos y mensualidad de cada hijo, en una sola pantalla. Si tiene dos en distintas escuelas, los ve juntos.',
  },
  {
    icon: <IconDojo />,
    title: 'Recibe el aviso de examen',
    text: 'Cuando el profesor convoca a su hijo, el aviso le llega también a él, con el grado y la fecha.',
  },
  {
    icon: <IconCheck />,
    title: 'Firma las autorizaciones',
    text: 'Uso de imagen, torneos y avisos. Responde desde su cuenta y queda registrado quién firmó y cuándo. No ocupa cupo de alumno.',
  },
]

const SENSEI_NEEDS = [
  {
    icon: <IconDojo />,
    title: 'Publica por grado',
    text: 'Título, tipo y un grado —o global, sin grado, para todo el estilo. El alumno no ve lo de más adelante hasta que lo publiques en un grado que ya tenga.',
  },
  {
    icon: <IconUser />,
    title: 'Pasa lista',
    text: 'Por clase del horario: presente, ausente o tarde. Funciona sin señal y queda en la ficha de cada alumno.',
  },
  {
    icon: <IconSettings />,
    title: 'Llama a examen',
    text: 'Ve quién cumple los requisitos, lo convoca y evalúa con la pauta. El aprobado sube de grado y recibe su diploma con folio.',
  },
]

const INSTRUCTOR_NEEDS = [
  {
    icon: <IconDojo />,
    title: 'Enseña el archivo',
    text: 'Ve todo el material del estilo, no solo hasta su grado. Publica global o por grado para el resto de la escuela.',
  },
  {
    icon: <IconUser />,
    title: 'Pasa lista y examen',
    text: 'Presente, ausente o tarde. Llama a examen desde la ficha y registra el resultado.',
  },
  {
    icon: <IconCheck />,
    title: 'No ocupa cupo de alumno',
    text: 'El instructor no cuenta en el cupo del plan. Ese cupo es para quien entra a entrenar.',
  },
]

const PILLARS = [
  {
    icon: <IconUser />,
    title: 'Alumnos',
    text: 'Lista de la sede, ficha y grado. Contacto de emergencia y notas de salud a mano en el tatami.',
  },
  {
    icon: <IconCheck />,
    title: 'Horario y asistencia',
    text: 'Pasas lista por clase del horario: presente, ausente o tarde. Sin señal, queda en el teléfono y se envía al volver.',
  },
  {
    icon: <IconDojo />,
    title: 'Requisitos por grado',
    text: 'Tiempo en el grado, clases y edad mínima. Ves quién los cumple y qué le falta al resto. Si usas tiras, también van.',
  },
  {
    icon: <IconSettings />,
    title: 'Examen y diploma',
    text: 'Convocas, evalúas con una pauta por partes y registras el resultado. El aprobado sube de grado y recibe un diploma con folio verificable.',
  },
  {
    icon: <IconUser />,
    title: 'Seguimiento',
    text: 'Quién dejó de venir y cómo van los nuevos. Le escribes por WhatsApp desde la misma lista.',
  },
  {
    icon: <IconCheck />,
    title: 'Familias',
    text: 'El apoderado entra con su cuenta: ve el avance de sus hijos, recibe el aviso de examen y firma las autorizaciones.',
  },
  {
    icon: <IconSettings />,
    title: 'Contenido',
    text: 'Video, PDF, texto o enlace. Global al estilo o por grado. El de más adelante no aparece.',
  },
  {
    icon: <IconDojo />,
    title: 'Planes de clase',
    text: 'Armas la clase por bloques con sus minutos y la reutilizas. La ves en el tatami, incluso sin señal.',
  },
  {
    icon: <IconDojo />,
    title: 'Torneos',
    text: 'Inscripción, categorías, llaves y medallas. El resultado queda en la historia del alumno.',
  },
  {
    icon: <IconSettings />,
    title: 'Libreta de budo',
    text: 'Seminarios, cursos y traslados en una libreta que sigue al alumno. Si se cambia a otra sede de la organización y del mismo estilo, conserva su grado.',
  },
  {
    icon: <IconDojo />,
    title: 'Eventos',
    text: 'El profesor publica encuentros, seminarios o exámenes. El alumno ve los próximos de su escuela.',
  },
  {
    icon: <IconDojo />,
    title: 'Estadísticas',
    text: 'Progreso y asistencia de la sede. Honbu suma quién está listo para examen.',
  },
  {
    icon: <IconSettings />,
    title: 'Caja',
    text: 'Mensualidad general, otros planes y convenios. Cada mes anota lo que debe cada alumno y tú marcas lo pagado. No cobra al alumno.',
  },
]

const PRIVACY_FEATURES = [
  {
    icon: <IconCheck />,
    title: 'Autorizaciones del alumno',
    text: 'Uso de imagen, video de técnica, avisos y torneos. El alumno acepta o rechaza; las dos respuestas quedan registradas con fecha.',
  },
  {
    icon: <IconUser />,
    title: 'Menores con su apoderado',
    text: 'El apoderado firma por el menor desde su propia cuenta y queda anotado quién firmó y cuándo. El profesor ve de inmediato a quién no puede fotografiar ni publicar.',
  },
  {
    icon: <IconSettings />,
    title: 'Derechos del titular',
    text: 'Acceso, rectificación, supresión, oposición y portabilidad. Cada persona descarga sus datos desde su cuenta y tiene un canal para pedir el resto.',
  },
  {
    icon: <IconDojo />,
    title: 'Roles claros',
    text: 'La escuela es responsable de los datos de sus alumnos; Dojirapp los trata por encargo. El profesor acepta el acuerdo de tratamiento antes de usar la lista.',
  },
  {
    icon: <IconCheck />,
    title: 'Seguridad y retención',
    text: 'Conexión cifrada, contraseñas con hash, verificación en dos pasos, respaldos cifrados cada semana, acceso por rol y limpieza periódica de datos que ya no hacen falta.',
  },
  {
    icon: <IconSettings />,
    title: 'Solo lo necesario',
    text: 'La ficha de salud y emergencia es opcional: lo que hay que saber en clase, como una lesión o un inhalador. La llena la escuela y solo la ve quien enseña. Hay procedimiento de brechas y un registro de actividades de tratamiento.',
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
  { name: 'Vence 5 abr', mark: 'Aviso', tone: 'late' },
]

const APP_SHOTS = {
  profesor: [
    { src: 'profesor-inicio', title: 'Inicio', text: 'La clase de hoy, los convocados a examen y los próximos eventos.' },
    { src: 'profesor-tatami', title: 'Modo tatami', text: 'Botones grandes con el teléfono en la puerta. Funciona sin señal.' },
    { src: 'profesor-examen', title: 'Examen', text: 'Aprobó, no aprobó o aplazó. El aprobado sube de grado.' },
    { src: 'profesor-grados', title: 'Requisitos por grado', text: 'Meses, clases y edad mínima de cada grado.' },
    { src: 'profesor-seguimiento', title: 'Seguimiento', text: 'Los nuevos y los que dejaron de venir, con WhatsApp a un toque.' },
    { src: 'profesor-autorizaciones', title: 'Autorizaciones', text: 'Quién aceptó y a quién no se puede fotografiar.' },
  ],
  alumno: [
    { src: 'alumno-inicio', title: 'Inicio', text: 'Su grado, su asistencia y lo que viene.' },
    { src: 'alumno-progreso', title: 'Mi progreso', text: 'Cuánto le falta para el siguiente grado y su historial.' },
    { src: 'alumno-clases', title: 'Clases y eventos', text: 'El horario semanal y los próximos encuentros.' },
    { src: 'alumno-material', title: 'Material', text: 'Lo de su grado y lo que ya recorrió.' },
  ],
  apoderado: [
    { src: 'apoderado-familia', title: 'Mi familia', text: 'El avance de cada hijo, la próxima clase y los avisos.' },
    { src: 'apoderado-firmas', title: 'Firmas', text: 'Responde las autorizaciones a su nombre, con fecha.' },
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
    title: 'Abres la lista',
    text: 'Cargas el estilo, los grados y los alumnos de la sede. El instructor entra aparte y no ocupa cupo.',
  },
  {
    n: '02',
    title: 'Pasas clase y publicas',
    text: 'Asistencia del día. Video, PDF, texto o enlace: global o atado a un grado. El alumno abre lo suyo.',
  },
  {
    n: '03',
    title: 'Examen, grado y caja',
    text: 'Convocas, registras el resultado y el aprobado sube de grado. Anotas ingresos, gastos y vencimientos.',
  },
]

const FAQS = [
  {
    q: '¿Qué hace Dojirapp?',
    a: 'La escuela: lista de alumnos, horario y asistencia, requisitos por grado, examen con diploma, contenido del estilo, planes de clase, torneos, eventos y una caja para anotar ingresos, gastos y vencimientos. El alumno y su apoderado entran a lo suyo. El profesor o el instructor corre la escuela.',
  },
  {
    q: '¿La asistencia también está?',
    a: 'Sí. Armas el horario de la semana y pasas lista por clase: presente, ausente o tarde. Si no hay señal en el dojo, la lista queda en el teléfono y se envía al volver. El alumno ve cuántas clases asistió.',
  },
  {
    q: '¿Cómo funciona el examen?',
    a: 'Defines los requisitos de cada grado (tiempo, clases, edad) y ves quién los cumple. Lo llamas desde su ficha y el alumno ve “estás llamado a examen” en su panel. Lo evalúas con una pauta por partes y registras aprobado, reprobado o aplazado. El aprobado sube de grado y recibe un diploma con folio, que cualquiera puede verificar en línea.',
  },
  {
    q: '¿Los apoderados pueden entrar?',
    a: 'Sí. La escuela invita al apoderado desde la ficha del alumno y le llega un enlace a su correo. Ve el grado, la asistencia, la próxima clase y los eventos de cada hijo, recibe el aviso de examen y firma las autorizaciones desde su cuenta. No ocupa cupo de alumno.',
  },
  {
    q: '¿Sirve para torneos?',
    a: 'Sí. Abres el torneo, inscribes alumnos, armas categorías y llaves y anotas las medallas. El resultado queda en la historia de cada alumno.',
  },
  {
    q: '¿Puedo llevar la caja?',
    a: 'Sí. Pones la mensualidad general y, si tienes, otros planes (por ejemplo, dos veces por semana) y convenios (hermanos, becas, una empresa). Cada mes la caja anota lo que debe cada alumno; tú marcas lo pagado. También anotas gastos y vencimientos, de la escuela o de la organización en Red. Dojirapp no cobra ni conecta un medio de pago: el alumno le paga a la escuela.',
  },
  {
    q: '¿Qué tipo de contenido puedo publicar?',
    a: 'Video, PDF, texto y enlace. Cada pieza va a un grado o queda global (sin grado) para todo el estilo. El alumno la abre en el visor, sin pasar por el grupo.',
  },
  {
    q: '¿Hay eventos?',
    a: 'Sí. El profesor o el instructor publica encuentros, seminarios o fechas de examen en la escuela. El alumno ve los próximos en su panel.',
  },
  {
    q: '¿El alumno ve todo el archivo?',
    a: 'No. Ve lo global del estilo y el material de su grado y de los anteriores. No ve títulos de más adelante. Eso aparece cuando el profesor lo habilita en un grado que el alumno ya tiene, o cuando aprueba el examen y le actualizan el grado.',
  },
  {
    q: '¿El material es de la escuela, del estilo o de la organización?',
    a: 'Del estilo: el arte marcial. Ahí viven los grados y los contenidos. El nombre del grado lo define ese arte. La escuela es la sede (lista, asistencia, examen, caja). Varias sedes del mismo estilo comparten el archivo. La organización agrupa esas sedes; no es otra biblioteca.',
  },
  {
    q: '¿Y si el arte no usa cinturones?',
    a: 'El estilo define los grados con el nombre que uses. Si usa cintas, la cinta y su numeración (kyu, gup, dan o grau) son el mismo tramo, no dos listas. Si tu arte no usa cinta, pones principiante, nivel 1 o lo que corresponda. El alumno ve lo global y hasta su grado actual.',
  },
  {
    q: '¿Y si un alumno también da clases?',
    a: 'Entra como instructor. Usa el panel de enseñanza: publica contenido, pasa lista y llama a examen. Ve el archivo completo del estilo. No ocupa un asiento de alumno. Quien solo entrena sigue como alumno y ve hasta su grado.',
  },
  {
    q: '¿Qué cambia entre un plan y otro?',
    a: 'El cupo de alumnos. Lista, asistencia, examen, contenido, familias, torneos, eventos y caja están en todos. Honbu suma las estadísticas de listo para examen y Red, varias sedes en una cuenta. Hajime es para probar; Escuela y Honbu para una escuela en marcha.',
  },
  {
    q: '¿Cumple con la nueva ley de datos personales?',
    a: 'Sí. Dojirapp está al día con la Ley 21.719: autorizaciones de imagen con registro de quién aceptó o rechazó, derechos de acceso, rectificación, supresión, oposición y portabilidad, acuerdo de tratamiento con la escuela, retención limitada y protocolo para menores.',
  },
  {
    q: '¿Cómo empiezo?',
    a: 'Escríbenos desde Planes o a contacto@dojirapp.cl con el nombre de tu escuela. Te habilitamos la cuenta, cargas el estilo, los grados y la lista. Si ya tienes acceso, entra con tu correo.',
  },
]

const SHARED_FEATURES = [
  'Lista de alumnos y ficha de la escuela',
  'Horario y asistencia por clase, también sin señal',
  'Requisitos por grado, examen y diploma con folio',
  'Contenido del estilo: global y por grado',
  'Cuenta de apoderado para las familias',
  'Torneos, eventos y libreta de budo',
  'Caja y mensualidades con planes y convenios',
]

const FALLBACK_PLANS: PublicBillingPlan[] = [
  {
    slug: 'dojo',
    name: 'Hajime',
    description: 'Para abrir la lista y probar el flujo con un grupo chico.',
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
    description: 'Una escuela en operación: clases, archivo y caja al día.',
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
    description: 'Para escuelas con más alumnos, estadísticas de examen y el mismo control de la sede.',
    maxActiveStudents: 100,
    priceCents: 34_900,
    currency: 'CLP',
    requiresQuote: false,
    highlighted: false,
    features: [...SHARED_FEATURES, 'Estadísticas de listo para examen'],
  },
  {
    slug: 'organizacion',
    name: 'Red',
    description: 'Asociaciones o varias sedes. Cupo y acompañamiento a medida.',
    maxActiveStudents: null,
    priceCents: 0,
    currency: 'CLP',
    requiresQuote: true,
    highlighted: false,
    features: [...SHARED_FEATURES, 'Varias sedes en una misma cuenta', 'Acompañamiento de implementación'],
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
  const [scope, setScope] = useState(SCOPE[0].title)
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
  const activeScope = SCOPE.find(item => item.title === scope) ?? SCOPE[0]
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
                  Lista, examen y material.
                  <span>La escuela, completa.</span>
                </h1>
                <p className="landingLead">
                  Pasas lista, convocas a examen, publicas el archivo y anotas la caja. El alumno
                  entra a lo suyo: asistencia, aviso de examen y el material hasta su grado. El
                  apoderado sigue a sus hijos y firma desde su cuenta.
                </p>
                <div className="landingPills" aria-label="Qué incluye">
                  <a href="#dojo">Alumnos</a>
                  <a href="#dojo">Asistencia</a>
                  <a href="#dojo">Examen</a>
                  <a href="#contenido">Contenido</a>
                  <a href="#dojo">Torneos</a>
                  <a href="#roles">Familias</a>
                  <a href="#dojo">Caja</a>
                  <a href="#app">Capturas</a>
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
                        <p className="landingPreview-exam is-quiet">Último grado del estilo</p>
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
                      <p className="landingPreview-foot">El aprobado cambia el grado</p>
                    </>
                  ) : null}
                  {heroPanel === 'caja' ? (
                    <>
                      <div className="landingPreview-top">
                        <p className="landingPreview-kicker">Caja</p>
                        <p className="landingPreview-meta">Marzo · sede</p>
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
                      <p className="landingPreview-foot">Lo anotas tú. No cobra al alumno.</p>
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
              Capturas de Dojo Kaizen, la escuela de ejemplo. Entra y recórrela: ahí no se guarda nada.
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
            <h2 className="landingH2">Todo lo que corre el profesor</h2>
            <p className="landingIntro">
              No es solo la técnica. Es la lista, el horario, el examen, el archivo, los torneos y la
              caja de la sede. El alumno y su familia entran a lo suyo.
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
            <p className="kicker">El archivo</p>
            <h2 className="landingH2">El material llega hasta su grado</h2>
            <p className="landingIntro">
              Video, PDF, texto o enlace. Global al estilo o atado a un grado. El alumno ve lo
              suyo; lo de más adelante no aparece, ni siquiera el título, salvo que el profesor lo
              habilite.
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
              <div className="landingRankSwitch" role="tablist" aria-label="Cómo se nombra el grado">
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
                Hasta {gradeLabel(grade)}: lo global y este tramo. El de más adelante no aparece.
              </p>
              <label className="landingRelease">
                <input
                  type="checkbox"
                  checked={releasedEarly}
                  onChange={event => setReleasedEarly(event.target.checked)}
                />
                El profesor habilita el criterio de examen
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

        <section className="landingSection" id="orden">
          <div className="landingInner">
            <p className="kicker">Dónde vive el archivo</p>
            <h2 className="landingH2">Estilo, global, grado y sede</h2>
            <p className="landingIntro">
              El material no es de un chat ni de una carpeta suelta. Pertenece al arte marcial.
              La escuela es quien lo enseña.
            </p>
            <div className="landingScope">
              <div className="landingScope-tabs" role="tablist" aria-label="Orden del archivo">
                {SCOPE.map((item, index) => (
                  <button
                    key={item.title}
                    type="button"
                    role="tab"
                    aria-selected={item.title === scope}
                    className={item.title === scope ? 'is-on' : undefined}
                    style={{ '--layer': String(index) } as React.CSSProperties}
                    onClick={() => setScope(item.title)}
                  >
                    {item.title}
                  </button>
                ))}
              </div>
              <article className="landingScope-panel">
                <h3>{activeScope.title}</h3>
                <p>{activeScope.text}</p>
              </article>
            </div>
          </div>
        </section>

        <section className="landingSection landingSection--ink" id="roles">
          <div className="landingInner">
            <p className="kicker">Cuatro roles</p>
            <h2 className="landingH2">Elige quién entra</h2>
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
                ? 'Entra y encuentra lo suyo: material hasta su grado, visor, asistencia y aviso de examen.'
                : role === 'apoderado'
                  ? 'La escuela lo invita desde la ficha del alumno y le llega un enlace a su correo. En Mi familia ve a todos sus hijos.'
                  : role === 'instructor'
                    ? 'Quien entrena y también da clase entra como instructor: publica, pasa lista y llama a examen. No ocupa cupo de alumno.'
                    : 'Lista, horario, examen, archivo, torneos y caja. El instructor usa este mismo panel de enseñanza.'}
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
            <p className="kicker">En tres pasos</p>
            <h2 className="landingH2">De la lista al examen</h2>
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
            <h2 className="landingH2">Elige según el tamaño de tu escuela</h2>
            <p className="landingIntro">
              Lista, asistencia, examen, contenido, eventos y caja, desde Hajime. Eliges según cuántos
              alumnos tienes en pista. Valores mensuales + IVA.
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
            <h2 className="landingH2">Antes de abrir la lista</h2>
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
            <h2 className="landingH2">¿Sigues armando la escuela en el grupo?</h2>
            <p>Cuéntanos de tu escuela y dejamos lista, asistencia y el primer grado listos.</p>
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

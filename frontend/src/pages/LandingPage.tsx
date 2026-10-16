import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { APP_NAME, APP_TAGLINE, formatPlanPrice, formatSeatCap, planCta, planHref } from '../brand'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { listPublicPlans, type PublicBillingPlan } from '../services/billing.service'
import PublicShell from '../components/PublicShell'
import { LEGAL } from '../legal/constants'
import { CONSENT_CATALOG } from '../legal/consents'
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
    title: 'Su material y sus clases',
    text: 'Videos, apuntes, horario y actividades según su escuela y grado.',
  },
  {
    icon: <IconCheck />,
    title: 'Su recorrido',
    text: 'Asistencia, historial de grados, diplomas, torneos y libreta de budo.',
  },
  {
    icon: <IconUser />,
    title: 'Acceso según su edad',
    text: 'Puede tener acceso propio o compartido con su apoderado. En menores, el adulto responsable gestiona los pagos y las autorizaciones.',
  },
]

const GUARDIAN_NEEDS = [
  {
    icon: <IconDojo />,
    title: 'La misma información del alumno',
    text: 'Material por grado, horarios, clases, eventos, exámenes y progreso de cada hijo desde Mi familia.',
  },
  {
    icon: <IconUser />,
    title: 'Pagos a cargo del adulto',
    text: 'El apoderado responsable gestiona mensualidades, matrículas y exámenes, con el estado y la referencia de cada pago.',
  },
  {
    icon: <IconCheck />,
    title: 'Autorizaciones y avisos',
    text: 'Responde por el menor, actualiza el permiso de imagen y recibe avisos de clases, recuperaciones y exámenes.',
  },
]

const SENSEI_NEEDS = [
  {
    icon: <IconUser />,
    title: 'Organiza la jornada',
    text: 'Prepara listas y planes, pasa asistencia en modo tatami y revisa lo pendiente de sincronizar.',
  },
  {
    icon: <IconSettings />,
    title: 'Acompaña el avance',
    text: 'Configura pautas por grado, ponderaciones y mínimos. Descarga convocados, guarda evaluaciones y confirma los resultados con conexión.',
  },
  {
    icon: <IconDojo />,
    title: 'Administra su escuela',
    text: 'Encuentra inscripciones, autorizaciones obligatorias, incidencias de cobro y borradores en la bandeja del inicio.',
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
    text: 'Trabaja con su propia cuenta y los permisos de instructor de la escuela.',
  },
  { icon: <IconCheck />, title: 'No ocupa cupo', text: 'No cuenta en el límite de alumnos del plan.' },
]

const PILLARS = [
  {
    icon: <IconUser />,
    title: 'Alumnos y perfiles',
    text: 'Ficha, grado, contacto de emergencia y acceso propio, compartido o gestionado por un adulto.',
  },
  {
    icon: <IconCheck />,
    title: 'Asistencia y recuperaciones',
    text: 'Presente, ausente o tarde, avisos de ausencia y seguimiento de las recuperaciones de clase.',
  },
  {
    icon: <IconDojo />,
    title: 'Requisitos por grado',
    text: 'Define tiempo, clases y edad mínima, según el arte marcial de tu escuela.',
  },
  {
    icon: <IconSettings />,
    title: 'Pautas, examen y diploma',
    text: 'Ponderaciones y mínimos por grado, evaluaciones guardadas sin conexión y diplomas al confirmar la aprobación.',
  },
  {
    icon: <IconUser />,
    title: 'Pendientes y seguimiento',
    text: 'Revisa las tareas de la escuela desde el inicio y detecta quién dejó de venir para acompañar su regreso.',
  },
  {
    icon: <IconCheck />,
    title: 'Portal familiar completo',
    text: 'Cada apoderado ve la información de sus hijos y el adulto responsable gestiona pagos y autorizaciones.',
  },
  {
    icon: <IconSettings />,
    title: 'Material por grado',
    text: 'Videos, PDF, textos y enlaces para alumnos y apoderados, con acceso según el grado.',
  },
  {
    icon: <IconDojo />,
    title: 'Torneos y libreta de budo',
    text: 'Categorías, llaves, resultados y medallas, junto con los seminarios y cursos del alumno.',
  },
  {
    icon: <IconSettings />,
    title: 'Caja y cobros',
    text: 'Mensualidades con planes y convenios, matrículas, exámenes y registro de lo pagado.',
  },
]

const PRIVACY_FEATURES = [
  {
    icon: <IconCheck />,
    title: 'Cada respuesta queda registrada',
    text: 'Con el texto aceptado, la fecha y la persona que respondió. El adulto autorizado firma por el menor.',
  },
  {
    icon: <IconUser />,
    title: 'Accesos según la responsabilidad',
    text: 'Cuentas por persona, permisos por escuela y verificación en dos pasos para configurar los cobros.',
  },
  {
    icon: <IconSettings />,
    title: 'Información y derechos',
    text: 'Cada persona puede descargar sus datos y solicitar su corrección o eliminación. La ficha de salud reúne lo necesario para adaptar la práctica.',
  },
]

const ENROLLMENT_STEPS = [
  {
    n: '01',
    title: 'Comparte el enlace o QR',
    text: 'Abres las inscripciones de tu escuela y compartes su formulario con las familias.',
  },
  {
    n: '02',
    title: 'La familia completa y confirma',
    text: 'Estudiante o apoderado completa los datos, responde las autorizaciones y verifica su correo.',
  },
  {
    n: '03',
    title: 'Tú revisas la solicitud',
    text: 'Apruebas la incorporación y el grado. El perfil y el vínculo familiar quedan asociados a la escuela.',
  },
]

const OFFLINE_STEPS = [
  {
    n: '01',
    title: 'Antes de salir',
    text: 'Prepara listas, horarios y planes. Para tomar examen, descarga también los convocados y sus pautas en ese dispositivo.',
  },
  {
    n: '02',
    title: 'En clase o examen',
    text: 'Pasa asistencia, consulta los planes y guarda borradores de cierre. En Examen, registra notas, comentarios y la decisión propuesta sin señal.',
  },
  {
    n: '03',
    title: 'Al volver la conexión',
    text: 'Revisa lo pendiente en Sincronización. Confirma cada cierre y resultado desde su pantalla; los exámenes no se aprueban automáticamente al sincronizar.',
  },
]

const STEPS = [
  {
    n: '01',
    title: 'Creas tu escuela',
    text: 'Abre tu cuenta desde Crear mi escuela y elige un plan. Puedes comenzar con Hajime, sin costo.',
  },
  {
    n: '02',
    title: 'Preparas e invitas',
    text: 'Configura tu arte, grados y horario. Agrega alumnos o comparte el formulario de inscripción con las familias.',
  },
  {
    n: '03',
    title: 'Empiezas a dar clase',
    text: 'Prepara la jornada, pasa lista y comparte el material. Conecta los cobros cuando tu escuela lo necesite.',
  },
]

const FAQS = [
  {
    q: '¿Qué es Dojirapp?',
    a: 'Una app para gestionar tu escuela de artes marciales: inscripciones, alumnos, familias, clases, exámenes, material y cobros. Los niños pueden tener su perfil gestionado por un apoderado.',
  },
  {
    q: '¿Sirve para mi arte marcial?',
    a: 'Sí. Cargas tus cintas con su numeración (kyu, dan, gup) o nombras los niveles como prefieras.',
  },
  {
    q: '¿Qué puedo hacer sin conexión?',
    a: 'Prepara antes la jornada en el dispositivo que usarás. Podrás pasar asistencia, consultar planes preparados y guardar borradores de cierre. También puedes descargar convocados y pautas para guardar evaluaciones de examen. Al volver la conexión, revisa lo pendiente en Sincronización. Las inscripciones, los pagos y la confirmación de cierres y resultados de examen requieren internet.',
  },
  {
    q: '¿Cómo se inscriben los alumnos nuevos?',
    a: 'El profesor habilita el formulario de su escuela y comparte su enlace o QR. La familia completa los datos y las autorizaciones, verifica el correo y espera la revisión del profesor. Las autorizaciones obligatorias deben estar aceptadas para incorporarse y participar.',
  },
  {
    q: '¿Los niños necesitan correo o celular propio?',
    a: 'Pueden tener un perfil gestionado desde la cuenta de su apoderado, sin correo propio. También existe acceso compartido para quienes entren junto a su adulto responsable. El profesor configura el modo de acceso de cada alumno.',
  },
  {
    q: '¿Qué ve un apoderado?',
    a: 'La misma información del alumno vinculada a su escuela y grado: material, horarios, actividades, asistencia, progreso, exámenes, diplomas, torneos y libreta de budo. Puede seguir a varios hijos desde Mi familia y no ocupa un cupo de alumno.',
  },
  {
    q: '¿Quién paga cuando el alumno es menor?',
    a: 'El apoderado designado como responsable gestiona los pagos. La deuda sigue asociada al alumno, y los demás apoderados vinculados pueden consultar su estado. El alumno menor no inicia sus propios cobros.',
  },
  {
    q: '¿Cómo activo los pagos de mi escuela?',
    a: 'Desde Mensualidades conectas Mercado Pago iniciando sesión en el proveedor y autorizando la conexión. Configurar los cobros requiere verificación en dos pasos. También puedes registrar transferencias o efectivo en Caja. Tuu tiene un asistente de configuración, pero su validación completa de pagos sigue pendiente.',
  },
  {
    q: '¿Puedo cobrar matrículas y exámenes?',
    a: 'Sí. En Caja creas un ingreso de inscripción o examen, lo asocias al alumno y lo dejas pendiente. El alumno adulto o el apoderado responsable podrá pagarlo con los medios que la escuela tenga habilitados. Puedes consultar el estado y la referencia del pago.',
  },
  {
    q: '¿En qué estado está Tuu?',
    a: 'La integración y el asistente están preparados, pero falta completar la validación del flujo de pago con Tuu. Guardar credenciales no demuestra que un cobro funcione. Para producción, Tuu debe habilitar el comercio y entregar sus credenciales. Las simulaciones no pagan deudas. El cobro automático mensual sigue siendo de Mercado Pago.',
  },
  {
    q: '¿Qué autorizaciones se piden?',
    a: 'Son tres: participación en el dojo y lesiones y riesgos de la práctica, ambas obligatorias; fotografía y uso de imagen, opcional. El permiso de imagen se puede aceptar, rechazar o retirar en cualquier momento sin afectar la participación.',
  },
  {
    q: '¿Cómo funcionan los exámenes?',
    a: 'Defines requisitos y pautas por grado con ponderaciones y mínimos, convocas, registras la evaluación y, si el alumno aprueba, entregas un diploma con folio verificable en línea. Las estadísticas de preparación para rendir están disponibles según el plan.',
  },
  {
    q: '¿Las evaluaciones se envían solas al recuperar señal?',
    a: 'No. Los borradores aparecen en Examen y en el centro de sincronización. Revisas cada evaluación y confirmas su resultado con conexión. Si la convocatoria cambió o ya fue resuelta, debes revisarla antes de continuar. El grado y el diploma se actualizan al recibir la confirmación del servidor.',
  },
  {
    q: '¿Dónde veo lo que necesita atención?',
    a: 'En Inicio de la escuela, la bandeja operativa reúne inscripciones verificadas por aprobar, autorizaciones obligatorias faltantes, los últimos intentos Tuu que requieren revisión y borradores de esta cuenta y dispositivo. Puedes actualizarla y abrir la pantalla de cada tarea.',
  },
  {
    q: '¿El alumno y su apoderado ven todo el material?',
    a: 'Ven el material general, el de su grado y los anteriores, según su escuela. El material de grados superiores permanece reservado hasta que corresponda o el profesor lo habilite.',
  },
  {
    q: '¿Y si un alumno también ayuda a enseñar?',
    a: 'Puede tener el rol de instructor para trabajar con material y herramientas de clase desde su propia cuenta, sin ocupar cupo de alumno.',
  },
  {
    q: '¿Qué cambia entre un plan y otro?',
    a: 'El cupo de alumnos y algunas herramientas. Hajime permite empezar gratis; Honbu suma estadísticas de preparación para examen y Red permite gestionar varias sedes. Consulta el detalle de cada plan.',
  },
  {
    q: '¿Puedo probarla antes?',
    a: 'Sí. Recorre la escuela de ejemplo o crea tu escuela con el plan Hajime, sin costo.',
  },
  {
    q: '¿Cómo se cuidan los datos de las familias?',
    a: 'Con permisos por escuela y rol, registro de las autorizaciones, conexión cifrada y herramientas para descargar los datos o solicitar su corrección o eliminación. El adulto autorizado gestiona los permisos del menor.',
  },
  {
    q: 'Soy apoderado, ¿dónde inscribo a mi hijo?',
    a: 'Pide el enlace o QR de inscripción a tu escuela. Cada escuela tiene su propio formulario y revisa sus solicitudes. Si ya tienes acceso, entra a tu cuenta para abrir Mi familia.',
  },
]

const SHARED_FEATURES = [
  'Alumnos y perfiles gestionados por apoderados',
  'Formulario de inscripción y autorizaciones',
  'Asistencia y borradores de examen sin conexión',
  'Pautas por grado con ponderaciones y mínimos',
  'Bandeja operativa y diplomas verificables',
  'Material, horarios y progreso para las familias',
  'Torneos, eventos y libreta de budo',
  'Mensualidades, matrículas y exámenes',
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
    priceCents: 24_900,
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
    priceCents: 41_900,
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
  const [role, setRole] = useState<'alumno' | 'apoderado' | 'instructor' | 'sensei'>('apoderado')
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
                  Inscripciones, clases, exámenes y cobros en un solo lugar. Las familias ven el material
                  y el avance de sus hijos; tú reúnes tus pendientes y preparas clases y exámenes para trabajar sin señal.
                </p>
                <div className="landingPills" aria-label="Qué incluye">
                  <a href="#inscripciones">Inscripciones</a>
                  <a href="#sin-conexion">Jornada sin conexión</a>
                  <a href="#operacion">Pautas y pendientes</a>
                  <a href="#contenido">Material</a>
                  <a href="#dojo">Torneos</a>
                  <a href="#roles">Familias</a>
                  <a href="#cobros">Cobros</a>
                </div>
                <div className="landingActions">
                  <a className="button landingBtn-strike" href="#planes">
                    Empezar
                  </a>
                  <DemoButton />
                </div>
                <a className="landingLaw" href="#datos">
                  <IconCheck />
                  Participación, lesiones e imagen: autorizaciones claras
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
              Desde la primera inscripción hasta el cierre de la clase: la información de tu escuela y
              sus familias, conectada.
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

        <section className="landingSection landingSection--ink" id="inscripciones" aria-labelledby="inscripciones-title">
          <div className="landingInner">
            <p className="kicker">La primera clase empieza aquí</p>
            <h2 className="landingH2" id="inscripciones-title">Inscripciones abiertas a las familias</h2>
            <p className="landingIntro">Un formulario propio de tu escuela, con las autorizaciones a la vista desde el inicio. Tú revisas quién se incorpora.</p>
            <ol className="landingFlow" aria-label="Proceso de inscripción">{ENROLLMENT_STEPS.map(item => <li key={item.n}><span className="landingFlow-number">{item.n}</span><h3>{item.title}</h3><p>{item.text}</p></li>)}</ol>
            <div className="landingCallout"><IconUser /><div><h3>Un niño puede entrenar con un perfil gestionado por su apoderado</h3><p>El profesor elige acceso gestionado, compartido o independiente según corresponda. La familia utiliza su propia cuenta para acompañar al alumno.</p></div></div>
            <p className="landingNote">Para inscribir a tu hijo, pide el enlace o QR a tu escuela. Si ya tienes acceso, <Link to="/login">entra a Mi familia</Link>.</p>
          </div>
        </section>

        <section className="landingSection landingSection--ink" id="contenido">
          <div className="landingInner">
            <p className="kicker">Material</p>
            <h2 className="landingH2">Cada alumno ve lo de su grado</h2>
            <p className="landingIntro">
              Alumnos y apoderados consultan el material correspondiente a la escuela y al grado del alumno.
              Tú decides qué publicar y cuándo habilitarlo.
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

        <section className="landingSection landingSection--ink" id="operacion" aria-labelledby="operacion-title">
          <div className="landingInner">
            <p className="kicker">El trabajo del profesor</p>
            <h2 className="landingH2" id="operacion-title">Tus pendientes a la vista. Tus criterios de examen, claros.</h2>
            <p className="landingIntro">Desde la inscripción hasta el siguiente grado, tienes un lugar para revisar qué necesita atención y una pauta para evaluar.</p>
            <div className="landingSplit">
              <article className="landingSplit-card landingSplit-card--gold">
                <p className="landingEyebrow">Inicio de tu escuela</p>
                <h3>Bandeja operativa</h3>
                <p>Encuentra inscripciones verificadas por revisar, autorizaciones obligatorias faltantes, incidencias de Tuu y borradores locales por confirmar.</p>
                <p>Cada pendiente te lleva a su pantalla. Si no se puede consultar una información, verás que falta actualizarla. Rechazar el permiso de imagen no impide participar.</p>
              </article>
              <article className="landingSplit-card">
                <p className="landingEyebrow">Examen por grado</p>
                <h3>Pautas con ponderaciones y mínimos</h3>
                <p>Elige los criterios de la pauta entre Kihon, Kata, Kumite y Actitud. Define qué evaluar, cuánto pesa cada parte y las notas mínimas para aprobar.</p>
                <p>Cada convocatoria conserva su pauta. Los cambios posteriores se aplican a nuevas convocatorias; los exámenes históricos mantienen su evaluación.</p>
              </article>
            </div>
            <p className="landingNote">El profesor configura las pautas. Los instructores evalúan con sus permisos de la escuela. La aprobación se comprueba en el servidor antes de actualizar el grado y emitir el diploma.</p>
          </div>
        </section>

        <section className="landingSection" id="sin-conexion" aria-labelledby="offline-title">
          <div className="landingInner">
            <p className="kicker">La jornada real del dojo</p>
            <h2 className="landingH2" id="offline-title">Clases y exámenes preparados para trabajar sin señal.</h2>
            <p className="landingIntro">Descarga las listas, los planes de clase y las pautas de examen antes de la jornada. Las notas y observaciones se guardan como borradores en tu cuenta y dispositivo. El centro de sincronización reúne lo pendiente de revisión.</p>
            <ol className="landingFlow" aria-label="Preparación y sincronización de la jornada">{OFFLINE_STEPS.map(item => <li key={item.n}><span className="landingFlow-number">{item.n}</span><h3>{item.title}</h3><p>{item.text}</p></li>)}</ol>
            <p className="landingNote">Preparar las listas requiere conexión. Confirmar resultados, cambiar grados, emitir diplomas, cerrar clases, inscribirse y pagar también requiere internet. Si una convocatoria cambió o ya fue resuelta, conservas el borrador para revisarlo.</p>
          </div>
        </section>

        <section className="landingSection landingSection--ink" id="roles">
          <div className="landingInner">
            <p className="kicker">Para cada uno</p>
            <h2 className="landingH2">El profesor enseña. La familia también participa.</h2>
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
                ? 'Su avance, sus clases y su material, con acceso propio o compartido según su perfil.'
                : role === 'apoderado'
                  ? 'Una cuenta para ver la información de cada hijo. Los niños pueden participar sin tener correo o celular propio.'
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

        <section className="landingSection" id="cobros" aria-labelledby="cobros-title">
          <div className="landingInner">
            <p className="kicker">Cobros a tu cuenta</p>
            <h2 className="landingH2" id="cobros-title">Cada profesor conecta los pagos de su escuela</h2>
            <p className="landingIntro">Mensualidades, matrículas y exámenes asociados al alumno. Cuando es menor de edad, los gestiona su apoderado responsable.</p>
            <div className="landingSplit">
              <article className="landingSplit-card landingSplit-card--gold"><p className="landingEyebrow">Conexión sencilla</p><h3>Mercado Pago</h3><p>Desde Mensualidades, entras a tu cuenta de Mercado Pago y autorizas a Dojirapp. El dinero llega a la cuenta que conectas para tu escuela.</p><p>Las comisiones se informan en la configuración. También puedes ofrecer el cobro automático de mensualidades.</p></article>
              <article className="landingSplit-card"><p className="landingEyebrow">En validación</p><h3>Tuu Pago Online</h3><p>El asistente permite preparar y guardar la configuración de tu escuela. La validación completa del flujo de pago con Tuu sigue pendiente.</p><p>Para producción, Tuu debe habilitar tu comercio y entregar sus credenciales. Guardar los datos no equivale a una conexión comprobada. Las simulaciones no pagan deudas.</p></article>
            </div>
            <div className="landingCallout"><IconCheck /><div><h3>La familia ve el estado; tú lo revisas en Caja</h3><p>Los pagos en línea confirmados guardan su referencia. También puedes registrar pagos por transferencia o efectivo. Configurar los cobros requiere la verificación en dos pasos del profesor.</p></div></div>
            <p className="landingNote">Conecta los medios que necesite tu escuela. Las condiciones de Tuu dependen de su contrato con el comercio; los cobros en línea necesitan conexión.</p>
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
              Cupo de alumnos, estadísticas de preparación para examen y gestión de sedes según el plan.
              Los valores publicados son mensuales.
            </p>

            <p className="landingNote">La gestión diaria incluye inscripciones, portal familiar, autorizaciones y jornada preparada sin conexión. Los pagos en línea requieren configurar el proveedor de cada escuela.</p>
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
            <p className="kicker">Privacidad y autorizaciones</p>
            <h2 className="landingH2">Tres autorizaciones, desde la inscripción</h2>
            <p className="landingIntro">
              Participación y lesiones son obligatorias para incorporarse y participar en el dojo.
              El permiso de fotografía y uso de imagen es opcional y se puede cambiar en cualquier momento.
            </p>
            <div className="landingConsentGrid">{CONSENT_CATALOG.map(consent => <article key={consent.kind} className="landingSplit-card"><span className={`landingBadge${consent.required ? '' : ' landingBadge--optional'}`}>{consent.required ? 'Obligatoria' : 'Opcional · modificable'}</span><h3>{consent.title}</h3><p>{consent.summary}</p></article>)}</div>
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
            <p>Crea tu escuela y empieza con Hajime, sin costo. Invita a las familias, prepara tu primera clase y suma los cobros cuando los necesites.</p>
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
              <a href="#inscripciones">Inscripciones</a>
              <a href="#operacion">Pautas y pendientes</a>
              <a href="#sin-conexion">Sin conexión</a>
              <a href="#roles">Familias</a>
              <a href="#cobros">Cobros</a>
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

import LandingPreview from '../components/LandingPreview'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { APP_NAME, APP_TAGLINE, formatPlanPrice, formatSeatCap, planCta, planHref } from '../brand'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { listPublicPlans, type PublicBillingPlan } from '../services/billing.service'
import PublicShell from '../components/PublicShell'
import PublicPaymentFee from '../components/PublicPaymentFee'
import { DemoButton } from '../components/DemoAccess'
import { LEGAL } from '../legal/constants'
import { IconCheck, IconDojo, IconUser } from '../components/icons'
import '../styles/landing.css'

const BENEFITS = [
  { icon: <IconCheck />, title: 'Pasa lista con facilidad', text: 'Abre la clase, marca a los presentes y guarda la asistencia. Consulta después los registros de cada alumno.' },
  { icon: <IconDojo />, title: 'Registra pagos y consulta saldos', text: 'Anota transferencias y abonos, revisa las mensualidades pendientes y consulta los saldos por familia.' },
  { icon: <IconUser />, title: 'Reúne la información de tu escuela', text: 'Inscripciones, autorizaciones, avances y comunicados en la misma app. Las familias consultan la información que compartes desde su cuenta.' },
]
const QUESTIONS = [
  { q: '¿Puedo empezar gratis?', a: 'Sí. Puedes crear tu escuela con el plan Hajime. Revisa en los planes el cupo de alumnos y elige otro cuando lo necesites.' },
  { q: '¿Ya tengo mis alumnos en Excel?', a: 'Puedes importar alumnos desde Excel (.xlsx) o CSV e incorporar su historial de asistencia y pagos ya recibidos. Para el historial y las cartolas, puedes relacionar las columnas y guardar el formato de tus planillas. Primero revisas los datos y luego confirmas la importación; no se sobrescriben registros diferentes. También puedes descargar reportes por período en Excel o CSV.' },
  { q: '¿Sirve para mi arte marcial?', a: 'Puedes organizar los grados como los usa tu escuela, con cintas o niveles. Comparte el material que corresponde a cada alumno.' },
  { q: '¿Los niños necesitan celular o correo propio?', a: 'No. Su apoderado puede usar su propia cuenta para ver la información de uno o varios hijos, gestionar sus pagos y responder las autorizaciones.' },
  { q: 'Soy apoderado, ¿cómo inscribo a mi hijo?', a: 'Solicita a la escuela su enlace o código QR de inscripción. Completa los datos y las autorizaciones y confirma tu correo. Desde ese enlace podrás adjuntar los documentos solicitados y reservar una clase de prueba si la escuela habilita horarios. El profesor revisa la solicitud y confirma la matrícula.' },
  { id: 'cobros', q: '¿Cómo recibe los pagos la escuela?', a: 'El profesor puede conectar su cuenta de Mercado Pago. También puede distribuir una transferencia entre hermanos, registrar abonos y aplicar descuentos. Los apoderados responsables pueden seleccionar cobros de sus hijos y pagarlos juntos. El profesor puede revisar el monto bruto, las comisiones y el neto informado en Mensualidades. Los pagos por internet requieren conexión.' },
  { id: 'datos', q: '¿Qué autorizaciones se piden?', a: 'Hay dos obligatorias: aceptar las condiciones para participar en la escuela y conocer los riesgos de lesiones de la práctica. Sin ambas, el alumno no puede participar. El permiso para fotografías y uso de imagen es opcional y puede cambiarse en cualquier momento.' },
]
const PLAN_COPY: Record<string, string> = {
  dojo: 'Para empezar con un grupo pequeño.',
  escuela: 'Para el día a día de tu escuela.',
  honbu: 'Suma un resumen de quién está preparado para rendir examen.',
  organizacion: 'Para trabajar con varias sedes.',
}
const FALLBACK_PLANS: PublicBillingPlan[] = [
  {
    slug: 'dojo',
    name: 'Hajime',
    description: 'Para comenzar con un grupo pequeño, sin costo.',
    maxActiveStudents: 10,
    priceCents: 0,
    currency: 'CLP',
    requiresQuote: false,
    highlighted: false,
    features: [],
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
    features: [],
  },
  {
    slug: 'honbu',
    name: 'Honbu',
    description: 'Para escuelas grandes, con seguimiento de alumnos preparados para rendir examen.',
    maxActiveStudents: 100,
    priceCents: 32_900,
    currency: 'CLP',
    requiresQuote: false,
    highlighted: false,
    features: ['Quién está listo para rendir examen'],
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
    features: ['Varias sedes en una misma cuenta', 'Te ayudamos a ponerla en marcha'],
  },
]

export default function LandingPage() {
  useDocumentTitle()
  const [students, setStudents] = useState(30)
  const [plans, setPlans] = useState<PublicBillingPlan[]>(FALLBACK_PLANS)
  useEffect(() => {
    let alive = true
    listPublicPlans().then(rows => { if (alive && rows.length) setPlans(rows) }).catch(() => undefined)
    return () => { alive = false }
  }, [])
  useEffect(() => {
    const reveal = () => {
      const target = document.getElementById(window.location.hash.slice(1))
      if (!target) return
      const details = target.closest('details')
      if (details) details.open = true
      requestAnimationFrame(() => target.scrollIntoView())
    }
    reveal()
    window.addEventListener('hashchange', reveal)
    return () => window.removeEventListener('hashchange', reveal)
  }, [])

  const suggested = [...plans].filter(p => !p.requiresQuote && (p.maxActiveStudents == null || p.maxActiveStudents >= students)).sort((a,b) => a.priceCents-b.priceCents)[0]

  return (
    <PublicShell current="inicio" wide>
      <div className="landing">
        <section className="landingHero">
          <div className="landingInner landingHero-grid">
            <div className="landingHero-copy">
              <p className="kicker">{APP_TAGLINE}</p>
              <h1>Menos planillas.<span>Más tatami.</span></h1>
              <p className="landingLead">La app para profesores e instructores de artes marciales.</p>
              <p className="landingHero-description">Registra asistencia, pagos y avances en un solo lugar. Dedica menos tiempo a mantener planillas de Excel y más tiempo a tus alumnos.</p>
              <div className="landingActions">
                <Link className="button landingBtn-strike" to="/crear-escuela">Crear mi escuela</Link>
                <DemoButton label="Conocer la app" />
              </div>
              <p className="landingSmall">Puedes empezar gratis.</p>
            </div>
            <div className="landingPreview-stage"><span className="landingPreview-invite" aria-hidden="true">Prueba pasar lista en este ejemplo</span><LandingPreview /></div>
          </div>
        </section>

        <section className="landingSection" id="dojo" aria-labelledby="benefits-title">
          <div className="landingInner">
            <h2 id="benefits-title">Menos tiempo organizando. Más tiempo enseñando.</h2>
            <div className="landingBenefits">
              {BENEFITS.map(item => <article key={item.title}><span className="landingIcon" aria-hidden="true">{item.icon}</span><h3>{item.title}</h3><p>{item.text}</p></article>)}
            </div>
          </div>
        </section>

        <section className="landingSection landingSection--soft" id="roles" aria-labelledby="family-title">
          <div className="landingInner">
            <h2 id="family-title">Un espacio para enseñar y otro para acompañar</h2>
            <div className="landingAudience">
              <article><h3>Profesores e instructores</h3><p>Prepara la clase, pasa lista y registra los pagos desde tu escuela. Consulta los pendientes, las estadísticas de asistencia y el avance de tus alumnos sin buscar en archivos separados.</p></article>
              <article><h3>Alumnos y apoderados</h3><p>Comparte horarios, material, avances y avisos para que las familias puedan consultarlos. Los apoderados gestionan los pagos, permisos y documentos de sus hijos desde su propia cuenta.</p><Link className="landingTextLink" to="/login">Ya tengo una cuenta → Entrar</Link></article>
            </div>
          </div>
        </section>

        <section className="landingSection" aria-labelledby="tools-title">
          <div className="landingInner landingReading">
            <h2 id="tools-title">Resuelve las tareas de cada día</h2>
            <p className="landingIntro">Abre la tarea que necesitas y conoce cómo te ayuda Dojirapp.</p>
            <div className="landingDetails">
              <details id="asistencia" name="landing-tools">
                <summary>Registrar asistencia y consultar reportes</summary>
                <div className="landingDetail-body">
                  <p>Abre la lista de tu clase, marca a los presentes y guarda la asistencia. También puedes usar un QR de llegada: revisa los registros antes de incorporarlos y confirmar quién asistió.</p>
                  <p>Consulta las estadísticas de asistencia y organiza el seguimiento de alumnos con ausencias. Registra el contacto con la familia, un responsable y la próxima revisión de cada caso.</p>
                </div>
              </details>
              <details id="inscripciones" name="landing-tools">
                <summary>Recibir inscripciones y reservar clases de prueba</summary>
                <div className="landingDetail-body">
                  <p>Comparte el enlace o código QR de tu escuela. La familia completa los datos y las autorizaciones y confirma su correo. Desde ese enlace puede adjuntar los documentos solicitados y consultar su revisión.</p>
                  <p>Define qué documentos son obligatorios y cuáles necesitan fecha de vencimiento. La matrícula se confirma cuando estén aceptados y vigentes. Después, puedes seguir sus vencimientos y recibir renovaciones privadas desde la cuenta del apoderado.</p>
                  <p>Habilita los grupos adecuados para una clase de prueba. Las familias podrán reservar, cambiar o cancelar un horario disponible, respetando los cupos. El profesor revisa la solicitud antes de matricular.</p>
                  <Link className="landingTextLink" to="/autorizaciones">Conocer las autorizaciones</Link>
                </div>
              </details>
              <details id="entrenamientos" name="landing-tools">
                <summary>Organizar clases, vacaciones y planes de entrenamiento</summary>
                <div className="landingDetail-body">
                  <p>Programa los períodos de vacaciones de tu escuela y modifica sus fechas cuando sea necesario. Las clases previstas en esos días se muestran como suspendidas. Asigna instructores, organiza reemplazos y reserva salas o tatamis con control de coincidencias de horario.</p>
                  <p>Organiza ciclos de entrenamiento por semanas, con un objetivo y el trabajo de cada sesión. Lleva el seguimiento de lo realizado y aplica los planes a las próximas clases.</p>
                  <p>Guarda un ciclo como plantilla para reutilizarlo con otro grupo, fecha u objetivo. Encuentra tus plantillas por nombre, edad, grado u objetivo de referencia.</p>
                </div>
              </details>
              <details id="operacion" name="landing-tools">
                <summary>Evaluar y acompañar el avance de cada alumno</summary>
                <div className="landingDetail-body">
                  <p>Define qué evaluar en cada grado y registra las notas del examen. Si tu escuela lo necesita, agrega una evaluación de alternativas con corrección automática, variantes por alumno y resultados por pregunta para preparar refuerzos. Los menores pueden rendir desde la cuenta de su apoderado o de forma supervisada en el dojo.</p>
                  <p>Prepara informes mensuales con asistencia, avances y próximos objetivos. Puedes guardarlos como borrador antes de compartirlos con la familia.</p>
                  <p>Los criterios se guardan al convocar al alumno. Puedes preparar un borrador de la evaluación de alternativas para continuar respondiendo sin conexión; iniciar el intento y entregar las respuestas requieren Internet. Al confirmar una aprobación con conexión, se actualiza el grado y se genera el diploma.</p>
                </div>
              </details>
              <details id="familias" name="landing-tools">
                <summary>Compartir la agenda y mantener informadas a las familias</summary>
                <div className="landingDetail-body">
                  <p>Los apoderados consultan las próximas clases, actividades y vencimientos de sus hijos en una agenda familiar. Pueden descargar una copia o crear un enlace privado para suscribirse desde su calendario. La frecuencia de actualización depende de la aplicación que usen.</p>
                  <p>Publica comunicados en Dojirapp y elige cuándo avisar por correo o notificación. La familia también puede solicitar un cambio de grupo; el profesor lo confirma después de revisar los cupos. Cada cuenta decide qué canales activar; las notificaciones requieren un dispositivo habilitado.</p>
                  <p>Consulta a las familias con encuestas de alternativas y comentarios opcionales. Cada adulto responde desde su cuenta y el profesor consulta resultados agrupados.</p>
                </div>
              </details>
              <details id="gestion" name="landing-tools">
                <summary>Cuidar el material y seguir el presupuesto de la escuela</summary>
                <div className="landingDetail-body">
                  <p>Registra el material, sus préstamos y las devoluciones completas o parciales. Consulta alertas por devoluciones atrasadas, unidades por debajo del mínimo y mantenimiento próximo o atrasado. Lleva las reparaciones con responsables, fechas, costos e historial. El equipo docente puede activar un resumen diario por notificación.</p>
                  <p>Define el presupuesto mensual por categoría y compáralo con los ingresos y gastos registrados en Caja. Distingue lo pagado de lo pendiente, copia categorías a otro mes y consulta una estimación de seis meses. Si tienes varias escuelas a cargo, compara su matrícula, asistencia y caja.</p>
                </div>
              </details>
              <details id="contenido" name="landing-tools">
                <summary>Compartir material y organizar torneos</summary>
                <div className="landingDetail-body">
                  <p>Publica videos, documentos y apuntes para los alumnos del grado que corresponda. Sus apoderados también pueden consultarlos.</p>
                  <p>En tus torneos, lleva las llaves y los llamados por tatami. Para kumite tienes tiempo, puntos, advertencias e historial de decisiones. El juez confirma al ganador.</p>
                  <p>La pantalla pública usa un enlace temporal y revocable y muestra números de participante, tiempo y puntos, sin sus nombres. La mesa de arbitraje necesita conexión.</p>
                </div>
              </details>
              <details id="sin-conexion" name="landing-tools">
                <summary>Seguir trabajando cuando no hay señal</summary>
                <div className="landingDetail-body">
                  <p>Antes de salir, descarga las listas y los planes de clase en el dispositivo que usarás. Para tomar un examen práctico, descarga también la lista de alumnos convocados y los criterios de evaluación.</p>
                  <p>Sin señal puedes pasar asistencia y guardar el resumen de la clase y las notas de un examen práctico. Si preparaste un intento de evaluación de alternativas con conexión, también puedes continuar sus respuestas en ese dispositivo. Al reconectarte, revisa y envía tus registros; los cierres, resultados y entregas requieren confirmación.</p>
                  <p className="landingSmall">Las inscripciones, las reservas de prueba, la renovación de documentos, los cambios de grupo, el seguimiento de alumnos, la gestión de ciclos, el inventario y los presupuestos requieren conexión, al igual que los pagos, los cambios de grado y los diplomas.</p>
                </div>
              </details>
            </div>
          </div>
        </section>

        <section className="landingSection landingSection--soft" id="planes" aria-labelledby="plans-title">
          <div className="landingInner">
            <h2 id="plans-title">Empieza con el espacio que necesitas</h2>
            <p className="landingIntro">Importa alumnos e historial desde Excel, registra asistencia aunque se corte la señal y permite que cada apoderado pague los cobros de sus hijos en una sola operación.</p>
            <div className="landingPlanFinder">
              <div><label htmlFor="landing-students">¿Cuántos alumnos tiene tu escuela?</label><div className="landingPlanFinder-input"><input id="landing-students" type="range" min={5} max={150} step={5} value={students} onChange={e=>setStudents(Number(e.target.value))}/><output htmlFor="landing-students">{students}</output></div></div>
              <p role="status">{suggested ? <>Por cupo, puedes empezar con <strong>{suggested.name}</strong>.</> : <>Conversemos sobre un plan <strong>Red</strong> para tu escuela.</>}<span>Compara las herramientas antes de elegir.</span></p>
            </div>
            <div className="landingPlans">
              {plans.map(plan => <article key={plan.slug} className={`landingPlan${(suggested?.slug === plan.slug || (!suggested && plan.requiresQuote)) ? ' landingPlan--suggested' : ''}${plan.highlighted ? ' landingPlan--featured' : ''}`}>
                <h3>{plan.name}</h3>
                <p className="landingPlan-price">{formatPlanPrice(plan.priceCents, plan.requiresQuote)}</p>
                <p className="landingPlan-cap">{formatSeatCap(plan.maxActiveStudents)}</p>
                <p className="landingPlan-description">{PLAN_COPY[plan.slug] ?? plan.description}</p>
                <Link className={`button${plan.highlighted ? ' landingBtn-strike' : ' secondary'}`} to={planHref(plan)}>{planCta(plan)}</Link>
              </article>)}
            </div>
            <Link className="landingTextLink landingPlan-compare" to="/planes">Comparar los planes en detalle →</Link>
          </div>
        </section>

        <section className="landingSection" id="faq" aria-labelledby="questions-title">
          <div className="landingInner landingReading">
            <h2 id="questions-title">¿Tienes dudas?</h2>
            <div className="landingDetails">
              {QUESTIONS.map(item => (
                <details key={item.q} id={item.id} name="landing-faq">
                  <summary>{item.q}</summary>
                  <div className="landingDetail-body">
                    <p>{item.a}</p>
                    {item.id === 'cobros' && <PublicPaymentFee />}
                    {item.id === 'datos' && <Link className="landingTextLink" to="/autorizaciones">Leer las autorizaciones completas</Link>}
                  </div>
                </details>
              ))}
            </div>
            <p className="landingSmall landingHelp">¿Necesitas más información? <Link to="/soporte">Contáctanos</Link>.</p>
          </div>
        </section>

        <section className="landingCta">
          <div className="landingInner"><h2>Dedica más tiempo a enseñar</h2><p>Centraliza tus registros y empieza a organizar tu escuela desde una sola app.</p><Link className="button landingBtn-strike" to="/crear-escuela">Crear mi escuela gratis</Link></div>
        </section>
        <footer className="landingFoot">
          <div className="landingInner"><span>{APP_NAME} · {APP_TAGLINE}</span><nav aria-label="Información de Dojirapp"><Link to="/planes">Planes</Link><Link to="/ayuda">Ayuda</Link><Link to="/privacy">Privacidad</Link><Link to="/terminos">Términos</Link><Link to="/cookies">Cookies</Link><Link to="/autorizaciones">Autorizaciones</Link><a href={`mailto:${LEGAL.contactEmail}`}>Contacto</a></nav></div>
        </footer>
      </div>
    </PublicShell>
  )
}

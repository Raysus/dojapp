import LandingPreview from '../components/LandingPreview'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { APP_NAME, APP_TAGLINE, formatPlanPrice, formatSeatCap, planCta, planHref } from '../brand'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { listPublicPlans, type PublicBillingPlan } from '../services/billing.service'
import PublicShell from '../components/PublicShell'
import { DemoButton } from '../components/DemoAccess'
import { LEGAL } from '../legal/constants'
import { IconCheck, IconDojo, IconUser } from '../components/icons'
import '../styles/landing.css'

const BENEFITS = [
  { icon: <IconCheck />, title: 'Organiza tus clases', text: 'Pasa asistencia y encuentra lo que tienes pendiente, sin buscar entre mensajes.' },
  { icon: <IconUser />, title: 'Mantén informadas a las familias', text: 'Alumnos y apoderados consultan horarios, material, avances y comunicados desde su cuenta.' },
  { icon: <IconDojo />, title: 'Ten claros los pagos', text: 'Reúne los saldos de los hermanos y registra abonos y descuentos con su historial.' },
]
const QUESTIONS = [
  { q: '¿Puedo empezar gratis?', a: 'Sí. Puedes crear tu escuela con el plan Hajime. Revisa en los planes el cupo de alumnos y elige otro cuando lo necesites.' },
  { q: '¿Sirve para mi arte marcial?', a: 'Puedes organizar los grados como los usa tu escuela, con cintas o niveles. Comparte el material que corresponde a cada alumno.' },
  { q: '¿Los niños necesitan celular o correo propio?', a: 'No. Su apoderado puede usar su propia cuenta para ver la información de uno o varios hijos, gestionar sus pagos y responder las autorizaciones.' },
  { q: 'Soy apoderado, ¿cómo inscribo a mi hijo?', a: 'Pide el enlace de inscripción a tu escuela. Completa los datos y las autorizaciones, confirma tu correo y espera la revisión del profesor. Si ya tienes una cuenta, entra para ver la información de tus hijos.' },
  { id: 'cobros', q: '¿Cómo recibe los pagos la escuela?', a: 'El profesor puede conectar su cuenta de Mercado Pago. También puede distribuir una transferencia entre hermanos, registrar abonos y aplicar descuentos. Los apoderados responsables pueden seleccionar cobros de sus hijos y pagarlos juntos. Al pagar en línea, Mercado Pago descuenta su propia comisión y Dojirapp el 1% del pago. Por ejemplo, de $30.000, la comisión de Dojirapp es $300; además se descuenta la de Mercado Pago, que depende de las condiciones de la cuenta. El profesor puede revisar el monto bruto, las comisiones y el neto informado en Mensualidades. Los valores sin detalle del proveedor se muestran sin confirmar. Los pagos por internet requieren conexión.' },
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
    description: 'Para probar Dojirapp con un grupo chico, sin costo.',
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
    description: 'Para escuelas grandes. Suma quién está listo para rendir examen.',
    maxActiveStudents: 100,
    priceCents: 41_900,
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
              <p className="landingLead">Organiza tu escuela de artes marciales en un solo lugar.</p>
              <p className="landingHero-description">Desde la asistencia hasta los informes para las familias. Prueba el ejemplo y descubre cómo puede ayudarte.</p>
              <div className="landingActions">
                <Link className="button landingBtn-strike" to="/crear-escuela">Crear mi escuela</Link>
                <DemoButton label="Conocer la app" />
              </div>
              <p className="landingSmall">Puedes empezar gratis.</p>
            </div>
            <div className="landingPreview-stage"><span className="landingPreview-invite" aria-hidden="true">Explora las funciones</span><LandingPreview /></div>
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
              <article><h3>Profesores e instructores</h3><p>Organiza las clases y acompaña el avance de tus alumnos. El profesor a cargo puede compartir informes mensuales con las familias.</p></article>
              <article><h3>Alumnos y apoderados</h3><p>Consulta horarios, material y avances. Los adultos gestionan los pagos y permisos de los menores.</p><Link className="landingTextLink" to="/login">Ya tengo una cuenta → Entrar</Link></article>
            </div>
          </div>
        </section>

        <section className="landingSection" aria-labelledby="tools-title">
          <div className="landingInner landingReading">
            <h2 id="tools-title">Más ayuda para el día a día</h2>
            <p className="landingIntro">Abre el tema que te interese.</p>
            <div className="landingDetails">
              <details id="sin-conexion"><summary>Seguir trabajando cuando no hay señal</summary><div className="landingDetail-body"><p>Antes de salir, descarga las listas y los planes de clase en el dispositivo que usarás. Para tomar examen, descarga también los alumnos convocados y lo que se evaluará.</p><p>Sin señal puedes pasar asistencia y guardar el resumen de la clase y las notas de un examen. Al volver a conectarte, revisa y envía tus registros. Los cierres de clase y los resultados de examen se confirman uno por uno.</p><p className="landingSmall">Los pagos, las inscripciones, los cambios de grado y la emisión de diplomas necesitan conexión.</p></div></details>
              <details id="operacion"><summary>Evaluar y acompañar el avance de cada alumno</summary><div className="landingDetail-body"><p>Define qué evaluar en cada grado y registra las notas del examen. Además, prepara informes mensuales con asistencia, avances y próximos objetivos. Puedes guardarlos como borrador antes de compartirlos con la familia.</p><p>Los criterios se guardan al convocar al alumno. Al confirmar una aprobación con conexión, se actualiza el grado y se genera el diploma.</p></div></details>
              <details id="inscripciones"><summary>Recibir nuevas inscripciones</summary><div className="landingDetail-body"><p>Comparte el enlace o QR de tu escuela. La familia completa sus datos y autorizaciones, confirma el correo y tú revisas su solicitud.</p><p>Las familias pueden usar su propia cuenta para acompañar a los niños. Ellos no necesitan correo ni celular propio.</p><Link className="landingTextLink" to="/autorizaciones">Conocer las autorizaciones</Link></div></details>
              <details id="contenido"><summary>Compartir material y organizar torneos</summary><div className="landingDetail-body"><p>Publica videos, documentos y apuntes para los alumnos del grado que corresponda. Sus apoderados también pueden consultarlos.</p><p>En los torneos que organizas, lleva las llaves y los llamados por tatami. Para kumite tienes tiempo, puntos, advertencias e historial de decisiones. El juez confirma al ganador.</p><p>Comparte una pantalla pública mediante un enlace temporal y revocable. Muestra números de participante, tiempo y puntos, sin sus nombres. La mesa de arbitraje necesita conexión.</p></div></details>
            </div>
          </div>
        </section>

        <section className="landingSection landingSection--soft" id="planes" aria-labelledby="plans-title">
          <div className="landingInner">
            <h2 id="plans-title">Empieza con el espacio que necesitas</h2>
            <p className="landingIntro">Elige según el tamaño de tu escuela. Consulta el detalle si necesitas comparar las herramientas.</p>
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
            <div className="landingDetails">{QUESTIONS.map(item => <details key={item.q} id={item.id}><summary>{item.q}</summary><div className="landingDetail-body"><p>{item.a}</p>{item.id === 'datos' ? <Link className="landingTextLink" to="/autorizaciones">Leer las autorizaciones completas</Link> : null}</div></details>)}</div>
            <p className="landingSmall landingHelp">¿Necesitas ayuda con otra cosa? <Link to="/soporte">Contáctanos</Link>.</p>
          </div>
        </section>

        <section className="landingCta">
          <div className="landingInner"><h2>Tu próxima clase, más organizada</h2><p>Crea tu escuela y empieza con tus primeros alumnos.</p><Link className="button landingBtn-strike" to="/crear-escuela">Crear mi escuela gratis</Link></div>
        </section>
        <footer className="landingFoot">
          <div className="landingInner"><span>{APP_NAME} · {APP_TAGLINE}</span><nav aria-label="Información de Dojirapp"><Link to="/planes">Planes</Link><Link to="/ayuda">Ayuda</Link><Link to="/privacy">Privacidad</Link><Link to="/terminos">Términos</Link><Link to="/cookies">Cookies</Link><Link to="/autorizaciones">Autorizaciones</Link><a href={`mailto:${LEGAL.contactEmail}`}>Contacto</a></nav></div>
        </footer>
      </div>
    </PublicShell>
  )
}

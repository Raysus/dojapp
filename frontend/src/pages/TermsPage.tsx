import { Link } from 'react-router-dom'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { APP_NAME } from '../brand'
import { LEGAL } from '../legal/constants'
import PublicShell from '../components/PublicShell'

export default function TermsPage() {
  useDocumentTitle()

  return (
    <PublicShell current="terms">
      <section className="publicHero">
        <p className="kicker">Legal</p>
        <h1>Términos de uso</h1>
        <p>
          Condiciones para usar {APP_NAME}. Actualizado: {LEGAL.updatedAt}.
        </p>
      </section>

      <article className="card stack privacyDoc">
        <h3>1. Servicio</h3>
        <p>
          {APP_NAME} es software de gestión de escuelas (alumnos, asistencia, grados, contenidos,
          examen, eventos y caja). El acceso se entrega a la escuela u organización según el plan
          contratado.
        </p>

        <h3>2. Cuentas y uso aceptable</h3>
        <ul>
          <li>Debes proporcionar datos veraces y custodiar tus credenciales.</li>
          <li>No uses el servicio para ilegalidades, spam, scraping abusivo o intento de intrusión.</li>
          <li>El profesor/admin de la escuela es responsable de los datos que carga, incluido el de menores.</li>
        </ul>

        <h3>3. Planes y pagos</h3>
        <p>
          Los precios publicados son mensuales, en pesos chilenos e incluyen IVA. Los planes de pago se pagan con
          Mercado Pago y se renuevan solos cada mes hasta que dejes de pagar desde la app; el plan sigue
          hasta el fin del mes ya pagado. Si un cobro falla, la escuela no puede agregar alumnos nuevos
          hasta que se regularice. Los planes a medida se acuerdan directamente con nosotros.
        </p>
        <p>
          Si la escuela conecta su cuenta de Mercado Pago, sus alumnos y apoderados pueden pagar la
          mensualidad desde la app. La escuela recibe el pago en su cuenta de Mercado Pago, que aplica
          su propia tarifa. La comisión de {APP_NAME} se informa en la página de planes y en
          Mensualidades antes de conectar la cuenta. El pago se registra en la Caja. La escuela y la
          familia acuerdan precios y gestionan devoluciones y reclamos. La escuela puede desconectar
          Mercado Pago cuando quiera.
        </p>

        <h3>4. Contenidos y propiedad</h3>
        <p>
          La escuela conserva derechos sobre el material que sube. {APP_NAME} y su marca son del
          operador. No se concede licencia para revender la plataforma.
        </p>

        <h3>5. Disponibilidad</h3>
        <p>
          Buscamos continuidad razonable del servicio, sin garantizar disponibilidad ininterrumpida.
          Habrá mantenciones y, en casos graves, podemos suspender cuentas que pongan en riesgo el
          sistema. La meta de disponibilidad y los tiempos de respuesta del soporte están en{' '}
          <Link to="/soporte">Soporte</Link>.
        </p>

        <h3>6. Limitación de responsabilidad</h3>
        <p>
          En la máxima medida permitida por la ley chilena, el operador no responde por daños
          indirectos, lucro cesante ni decisiones pedagógicas o administrativas de la escuela tomadas con
          base en la información de la app.
        </p>

        <h3>7. Privacidad y acuerdo con escuelas</h3>
        <p>
          El tratamiento de datos personales se rige por la{' '}
          <Link to="/privacy">Política de privacidad</Link>. Profesores e instructores deben aceptar el{' '}
          <Link to="/acuerdo-dojo">acuerdo escuela ↔ encargado</Link> para gestionar alumnos. El uso
          de imagen y otras autorizaciones del alumno se rigen por las{' '}
          <Link to="/autorizaciones">autorizaciones del alumno</Link>.
        </p>

        <h3>8. Ley aplicable</h3>
        <p>
          Estos términos se rigen por las leyes de la República de Chile. Controversias: tribunales
          competentes de Chile, sin perjuicio de derechos irrenunciables del consumidor cuando
          apliquen.
        </p>

        <p className="muted">
          Consultas: <a href={`mailto:${LEGAL.contactEmail}`}>{LEGAL.contactEmail}</a>. Datos
          personales: <a href={`mailto:${LEGAL.privacyEmail}`}>{LEGAL.privacyEmail}</a>.{' '}
          <Link to="/">Volver</Link>
        </p>
      </article>
    </PublicShell>
  )
}

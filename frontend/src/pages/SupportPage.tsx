import { Link } from 'react-router-dom'
import { APP_NAME } from '../brand'
import PublicShell from '../components/PublicShell'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { LEGAL } from '../legal/constants'
import { SUPPORT } from '../legal/support'

export default function SupportPage() {
  useDocumentTitle()

  return (
    <PublicShell current="soporte">
      <section className="publicHero">
        <p className="kicker">Soporte</p>
        <h1>Atención y soporte</h1>
        <p>
          Cuándo respondemos, en cuánto tiempo y qué hacer si algo no funciona. Actualizado:{' '}
          {SUPPORT.updatedAt}.
        </p>
      </section>

      <article className="card stack privacyDoc">
        <h3>1. Antes de escribir</h3>
        <p>
          En la <Link to="/ayuda">Ayuda</Link> están las guías paso a paso: crear la escuela, horario,
          mensualidades, alumnos, lista, exámenes y más.
        </p>

        <h3>2. Cómo pedir ayuda</h3>
        <p>
          Escríbenos a <a href={`mailto:${SUPPORT.email}`}>{SUPPORT.email}</a> desde el correo de tu cuenta.
          Para resolverlo más rápido, cuéntanos:
        </p>
        <ul>
          <li>El nombre de tu escuela.</li>
          <li>Qué intentabas hacer y qué pasó.</li>
          <li>En qué pantalla estabas y, si puedes, una captura.</li>
          <li>Si usas la app en el teléfono o en el computador.</li>
        </ul>
        <p>El equipo de soporte nunca solicitará tu contraseña. No la envíes por correo.</p>

        <h3>3. Horario</h3>
        <p>{SUPPORT.hours}. Los plazos de respuesta se cuentan solo dentro de ese horario.</p>

        <h3>4. Tiempo de primera respuesta</h3>
        <p>
          Estos plazos corresponden a la primera respuesta del equipo de soporte. Después de esa respuesta,
          te informaremos sobre el avance de la solicitud hasta su resolución.
        </p>
        <table className="dataTable">
          <thead>
            <tr>
              <th>Plan</th>
              <th>Primera respuesta</th>
            </tr>
          </thead>
          <tbody>
            {SUPPORT.responseByPlan.map(row => (
              <tr key={row.slug}>
                <td>{row.plan}</td>
                <td>{row.time}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          <strong>Si {APP_NAME} no carga o nadie de tu escuela puede entrar</strong>, respondemos en{' '}
          {SUPPORT.outageResponse}, cualquiera sea tu plan. Pon «Caída» en el asunto del correo.
        </p>

        <h3>5. Disponibilidad</h3>
        <p>
          Nuestra meta es que {APP_NAME} esté disponible el {SUPPORT.uptimeTarget} del tiempo cada mes; eso es
          menos de 4 horas sin servicio al mes. Es una meta, no una garantía con compensación. No cuentan para
          la meta las mantenciones avisadas con anticipación ni las fallas de servicios externos, como Mercado
          Pago o la conexión a internet de quien usa la app.
        </p>
        <p>
          La lista de asistencia se puede pasar sin conexión: se guarda en el teléfono y se envía cuando
          vuelve internet.
        </p>

        <h3>6. Qué cubre</h3>
        <ul>
          <li>Dudas de uso de la app.</li>
          <li>Errores: algo que no funciona como dicen las guías.</li>
          <li>Acceso a cuentas, invitaciones y contraseñas.</li>
          <li>El pago del plan de la escuela y la conexión de Mercado Pago.</li>
        </ul>

        <h3>7. Qué no cubre</h3>
        <ul>
          <li>
            Problemas dentro de tu cuenta de Mercado Pago (retiros, devoluciones, reclamos de un pago): se ven
            con el soporte de Mercado Pago.
          </li>
          <li>Cargar por ti los datos de tu escuela, salvo que lo acordemos aparte.</li>
        </ul>

        <h3>8. Alumnos y apoderados</h3>
        <p>
          Los datos de cada alumno los maneja su escuela. Para cambiar un grado, una mensualidad o una
          asistencia, contacta a tu profesor. Si no puedes entrar a tu cuenta, usa «¿Olvidaste tu contraseña?» en
          la pantalla de entrada o escríbenos.
        </p>

        <h3>9. Datos personales</h3>
        <p>
          Para ver, corregir o borrar tus datos, escribe a{' '}
          <a href={`mailto:${LEGAL.privacyEmail}`}>{LEGAL.privacyEmail}</a> o usa el formulario de la{' '}
          <Link to="/privacidad">Política de privacidad</Link>. Esas solicitudes tienen su propio plazo legal
          de {LEGAL.responseDays} días corridos.
        </p>
      </article>
    </PublicShell>
  )
}

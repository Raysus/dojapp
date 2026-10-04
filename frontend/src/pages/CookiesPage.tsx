import { Link } from 'react-router-dom'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { APP_NAME } from '../brand'
import { LEGAL } from '../legal/constants'
import PublicShell from '../components/PublicShell'

export default function CookiesPage() {
  useDocumentTitle()

  return (
    <PublicShell current="cookies">
      <section className="publicHero">
        <p className="kicker">Legal</p>
        <h1>Cookies y almacenamiento local</h1>
        <p>Qué guardamos en tu dispositivo al usar {APP_NAME}. Actualizado: {LEGAL.updatedAt}.</p>
      </section>

      <article className="card stack privacyDoc">
        <h3>Esenciales (siempre activas)</h3>
        <ul>
          <li>Tokens de sesión (access/refresh) para mantenerte autenticado.</li>
          <li>Preferencias técnicas mínimas de la app (p. ej. borradores de asistencia offline).</li>
          <li>
            Si entras a la escuela de ejemplo, tu nombre, correo y escuela, para no pedírtelos de
            nuevo. Quedan solo en tu dispositivo; se borran al limpiar los datos del sitio.
          </li>
        </ul>
        <p>Sin ellas la app no puede funcionar de forma segura.</p>

        <h3>Analítica / marketing</h3>
        <p>
          {APP_NAME} <strong>no</strong> carga Google Analytics ni píxeles de publicidad por
          defecto. Si en el futuro se habilitan, pediremos consentimiento previo y podrás
          rechazarlos.
        </p>

        <h3>Cómo borrar</h3>
        <p>
          Puedes cerrar sesión (revoca refresh tokens) y borrar datos del sitio desde la
          configuración de tu navegador o app. Más detalle en la{' '}
          <Link to="/privacy">Política de privacidad</Link>.
        </p>

        <p className="muted">
          Contacto: <a href={`mailto:${LEGAL.privacyEmail}`}>{LEGAL.privacyEmail}</a>
        </p>
      </article>
    </PublicShell>
  )
}

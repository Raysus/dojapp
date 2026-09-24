import { Link } from 'react-router-dom';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { APP_NAME } from '../brand';
import PublicShell from '../components/PublicShell';

export default function PrivacyPage() {
  useDocumentTitle();

  return (
    <PublicShell current="privacy">
      <section className="publicHero">
        <p className="kicker">Legal</p>
        <h1>Privacidad</h1>
        <p>Cómo {APP_NAME} trata datos de alumnos, profesores y administradores.</p>
      </section>

      <article className="card stack privacyDoc">
        <p>
          {APP_NAME} es software de gestión de dojos: alumnos, asistencia, grados, contenidos,
          eventos y caja. Esta política describe qué datos se tratan y con qué fin.
        </p>

        <h3>Datos que tratamos</h3>
        <ul>
          <li>Cuenta: nombre, email, rol y contraseña (almacenada con hash).</li>
          <li>Membresías a dojos, grados y progreso de contenidos.</li>
          <li>Registros de asistencia tomados por el staff del dojo.</li>
          <li>Eventos del dojo: título, fecha, hora, lugar y texto publicados por el staff.</li>
          <li>Tokens de sesión (access/refresh) para mantenerte autenticado.</li>
          <li>Solicitudes de plan (nombre, dojo, correo) si escribes desde la página de planes.</li>
        </ul>

        <h3>Finalidad</h3>
        <p>
          Operar el dojo digital: login, listados de alumnos, contenidos por grado, eventos,
          asistencia, métricas y cupos del plan contratado.
        </p>

        <h3>Conservación y seguridad</h3>
        <p>
          Los datos viven en la base del operador de {APP_NAME}. Las contraseñas no se guardan en
          claro. Los refresh tokens se pueden revocar al cerrar sesión.
        </p>

        <h3>Tus derechos</h3>
        <p>
          Puedes solicitar corrección o borrado de tu cuenta al administrador del dojo.
        </p>

        <p className="muted">
          Última actualización: septiembre 2026.{' '}
          <Link to="/">Volver al inicio</Link>
          {' · '}
          <Link to="/login">Entrar</Link>
        </p>
      </article>
    </PublicShell>
  );
}

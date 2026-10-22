import { Link } from 'react-router-dom'
import PublicShell from '../components/PublicShell'
import { APP_NAME } from '../brand'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { CONSENT_CATALOG, CONSENTS_UPDATED } from '../legal/consents'
import { LEGAL } from '../legal/constants'

export default function ConsentsTermsPage() {
  useDocumentTitle()

  return (
    <PublicShell current="terms">
      <section className="publicHero">
        <p className="kicker">Legal · Ley 21.719</p>
        <h1>Autorizaciones del alumno</h1>
        <p>
          Uso de imagen y otras autorizaciones que cada escuela solicita en {APP_NAME}. Vigentes desde
          el {CONSENTS_UPDATED}.
        </p>
      </section>

      <article className="card stack privacyDoc">
        <h3>Cómo funcionan</h3>
        <ul>
          <li>Participación en el dojo y lesiones son obligatorias para activar y mantener la participación. Fotografía y uso de imagen es opcional.</li>
          <li>
            Se guarda tu respuesta, sea cual sea, con fecha y versión del texto. Puedes cambiarla
            cuando quieras desde <strong>Mi entrenamiento → Gestiones → Autorizaciones</strong> o <strong>Mi familia → Gestiones → Autorizaciones</strong>. Se conserva el historial de respuestas.
          </li>
          <li>
            Rechazar o retirar fotografía y uso de imagen no afecta la matrícula ni la participación.
          </li>
          <li>
            Si el alumno es menor de 18 años, responde su padre, madre o tutor/a. El profesor también
            puede registrar una autorización entregada en papel.
          </li>
          <li>
            La <strong>escuela</strong> es responsable del uso de estas autorizaciones; {APP_NAME}{' '}
            las registra como encargado técnico ({LEGAL.controllerName}, RUT {LEGAL.controllerRut}).
          </li>
        </ul>

        {CONSENT_CATALOG.map(def => (
          <section key={def.kind}>
            <h3>{def.title} · {def.required ? 'Obligatoria' : 'Opcional'}</h3>
            {def.body.map(p => (
              <p key={p.slice(0, 40)}>{p}</p>
            ))}
          </section>
        ))}

        <p className="muted">
          Dudas o revocaciones: habla con tu profesor o escribe a{' '}
          <a href={`mailto:${LEGAL.privacyEmail}`}>{LEGAL.privacyEmail}</a>.{' '}
          <Link to="/privacy">Privacidad</Link> · <Link to="/terminos">Términos</Link>
        </p>
      </article>
    </PublicShell>
  )
}

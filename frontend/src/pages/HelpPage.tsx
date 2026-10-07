import { Link, Navigate, useParams } from 'react-router-dom'
import PublicShell from '../components/PublicShell'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { GUIDES, type Guide } from '../help/guides'
import { SUPPORT } from '../legal/support'

const AUDIENCES: Array<{ key: Guide['audience']; title: string }> = [
  { key: 'sensei', title: 'Para el sensei' },
  { key: 'familia', title: 'Para alumnos y apoderados' },
]

function HelpIndex() {
  return (
    <>
      <section className="publicHero">
        <p className="kicker">Ayuda</p>
        <h1>Guías paso a paso</h1>
        <p>Cómo poner en marcha tu escuela y usar Dojirapp en el día a día.</p>
      </section>

      {AUDIENCES.map(group => (
        <section key={group.key} className="stack" style={{ marginBottom: 24 }}>
          <h2>{group.title}</h2>
          <div className="helpGrid">
            {GUIDES.filter(g => g.audience === group.key).map(guide => (
              <Link key={guide.slug} to={`/ayuda/${guide.slug}`} className="card helpCard">
                <strong>{guide.title}</strong>
                <span className="muted">{guide.summary}</span>
              </Link>
            ))}
          </div>
        </section>
      ))}

      <div className="card">
        <h3>¿No encuentras lo que buscas?</h3>
        <p className="muted" style={{ marginTop: 6 }}>
          Escríbenos a <a href={`mailto:${SUPPORT.email}`}>{SUPPORT.email}</a>. En{' '}
          <Link to="/soporte">Soporte</Link> están los horarios y plazos de respuesta.
        </p>
      </div>
    </>
  )
}

function GuideView({ guide }: { guide: Guide }) {
  const related = GUIDES.filter(g => g.audience === guide.audience && g.slug !== guide.slug).slice(0, 4)
  return (
    <>
      <section className="publicHero">
        <p className="kicker">
          <Link to="/ayuda">Ayuda</Link> · {guide.audience === 'sensei' ? 'Sensei' : 'Alumnos y apoderados'}
        </p>
        <h1>{guide.title}</h1>
        <p>{guide.summary}</p>
      </section>

      <article className="card stack privacyDoc">
        {guide.sections.map(section => (
          <section key={section.title} className="stack">
            <h3>{section.title}</h3>
            {section.text ? <p>{section.text}</p> : null}
            {section.steps ? (
              <ol>
                {section.steps.map(step => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            ) : null}
            {section.notes ? (
              <ul>
                {section.notes.map(note => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            ) : null}
          </section>
        ))}
      </article>

      {related.length ? (
        <section className="stack" style={{ marginTop: 24 }}>
          <h2>Otras guías</h2>
          <div className="helpGrid">
            {related.map(g => (
              <Link key={g.slug} to={`/ayuda/${g.slug}`} className="card helpCard">
                <strong>{g.title}</strong>
                <span className="muted">{g.summary}</span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <p className="muted" style={{ marginTop: 24 }}>
        ¿Algo no funciona como dice esta guía? Escríbenos a{' '}
        <a href={`mailto:${SUPPORT.email}`}>{SUPPORT.email}</a>.
      </p>
    </>
  )
}

export default function HelpPage() {
  useDocumentTitle()
  const { guide: slug } = useParams()
  const guide = slug ? GUIDES.find(g => g.slug === slug) : undefined
  if (slug && !guide) return <Navigate to="/ayuda" replace />

  return <PublicShell current="ayuda">{guide ? <GuideView guide={guide} /> : <HelpIndex />}</PublicShell>
}

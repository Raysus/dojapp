import { APP_DESCRIPTOR, APP_NAME, APP_TAGLINE, BRAND_COLOR, BRAND_TYPE, BRAND_VOICE } from '../brand'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import PublicShell from '../components/PublicShell'
import { IconBrand } from '../components/icons'

const SWATCHES = [
  { name: 'Ink', hex: BRAND_COLOR.ink, use: 'Fondo, wordmark en papel' },
  { name: 'Gi', hex: BRAND_COLOR.gi, use: 'Texto sobre tinta, uniforme' },
  { name: 'Gold', hex: BRAND_COLOR.gold, use: 'Acento en oscuro, marca' },
  { name: 'Gold on paper', hex: BRAND_COLOR.goldOnPaper, use: 'Acento sobre papel' },
  { name: 'Strike', hex: BRAND_COLOR.strike, use: 'Acción, CTA de corte' },
  { name: 'Tatami', hex: BRAND_COLOR.tatami, use: 'Piso, estado alcanzado' },
] as const

export default function BrandPage() {
  useDocumentTitle()

  return (
    <PublicShell current="marca">
      <div className="brandBook">
        <section className="brandBook-hero">
          <p className="kicker">Marca</p>
          <div className="brandBook-lockup">
            <span className="brandMark brandMark--lg" aria-hidden="true">
              <IconBrand />
            </span>
            <div>
              <h1>{APP_NAME}</h1>
              <p className="brandBook-tag">{APP_TAGLINE}</p>
            </div>
          </div>
          <p className="brandBook-lead">{APP_DESCRIPTOR}</p>
        </section>

        <section>
          <h2>Símbolo</h2>
          <p>
            Un cinturón anudado que representa la enseñanza y el avance de los alumnos.
            Sus formas simples permiten reconocerlo en la app y en las redes de la escuela.
          </p>
          <div className="brandBook-marks">
            <figure>
              <img src="/brand/mark.svg" alt="" width={96} height={96} />
              <figcaption>Marca principal</figcaption>
            </figure>
            <figure className="is-gi">
              <img src="/brand/mark-on-gi.svg" alt="" width={96} height={96} />
              <figcaption>Sobre fondo claro</figcaption>
            </figure>
            <figure>
              <img src="/brand/icon.png?v=cinturon-20261030" alt="" width={96} height={96} />
              <figcaption>Ícono de app</figcaption>
            </figure>
          </div>
        </section>

        <section>
          <h2>Color</h2>
          <ul className="brandBook-swatches">
            {SWATCHES.map(item => (
              <li key={item.name}>
                <span style={{ background: item.hex }} />
                <strong>{item.name}</strong>
                <code>{item.hex}</code>
                <em>{item.use}</em>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h2>Tipo</h2>
          <div className="brandBook-type">
            <p className="brandBook-display">
              {BRAND_TYPE.display} · {APP_NAME}
            </p>
            <p className="brandBook-sans">
              {BRAND_TYPE.sans} · {APP_TAGLINE}. Títulos en Oswald, cuerpo en Sora. El wordmark va
              en mayúsculas, con tracking abierto.
            </p>
          </div>
        </section>

        <section>
          <h2>Voz</h2>
          <div className="brandBook-voice">
            <div>
              <h3>Sí</h3>
              <ul>
                {BRAND_VOICE.we.map(item => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3>No</h3>
              <ul>
                {BRAND_VOICE.weDont.map(item => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section>
          <h2>Nombre</h2>
          <p>
            Se escribe <strong>Dojirapp</strong>. Una palabra, D mayúscula, dos p. No Dojapp, no
            DojoApp, no Doji Rapp.
          </p>
        </section>
      </div>
    </PublicShell>
  )
}

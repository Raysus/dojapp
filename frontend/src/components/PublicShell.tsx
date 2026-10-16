import { Link } from 'react-router-dom'
import { APP_NAME, APP_TAGLINE } from '../brand'
import { IconBrand } from './icons'
import { LEGAL } from '../legal/constants'
import '../styles/public.css'

type PublicShellProps = {
  children: React.ReactNode
  current?: 'inicio' | 'login' | 'planes' | 'privacy' | 'marca' | 'terms' | 'cookies' | 'soporte' | 'ayuda'
  wide?: boolean
}

export default function PublicShell({ children, current, wide }: PublicShellProps) {
  return (
    <div className="publicShell">
      <header className="publicNav">
        <div className="publicNav-bar">
          <Link to="/" className="brand">
            <span className="brandMark" aria-hidden="true">
              <IconBrand />
            </span>
            <span className="brandText">
              <span className="brandName">{APP_NAME}</span>
              <span className="brandKicker">{APP_TAGLINE}</span>
            </span>
          </Link>
          <nav className="publicNav-links">
            {current === 'inicio' ? null : <Link to="/">Inicio</Link>}
            {current === 'inicio' ? (
              <a href="#contenido">Material</a>
            ) : (
              <Link to="/#contenido">Material</Link>
            )}
            {current === 'inicio' ? <><a href="#roles">Familias</a><a href="#cobros">Cobros</a></> : null}
            {current === 'inicio' ? (
              <a href="#planes">Planes</a>
            ) : (
              <Link to="/planes" aria-current={current === 'planes' ? 'page' : undefined}>
                Planes
              </Link>
            )}
            {current === 'login' ? null : (
              <Link className="button" to="/login">
                Entrar
              </Link>
            )}
          </nav>
        </div>
      </header>
      <main className={wide ? 'publicMain publicMain--wide' : 'publicMain'}>{children}</main>
      {wide ? null : (
        <footer className="publicFoot">
          <span>
            {APP_NAME}
            <small> · {APP_TAGLINE}</small>
          </span>
          <nav>
            <Link to="/marcadores">Marcadores</Link>
            <Link to="/marca" aria-current={current === 'marca' ? 'page' : undefined}>
              Marca
            </Link>
            <Link to="/privacy" aria-current={current === 'privacy' ? 'page' : undefined}>
              Privacidad
            </Link>
            <Link to="/terminos" aria-current={current === 'terms' ? 'page' : undefined}>
              Términos
            </Link>
            <Link to="/cookies" aria-current={current === 'cookies' ? 'page' : undefined}>
              Cookies
            </Link>
            <Link to="/autorizaciones">Autorizaciones</Link>
            <Link to="/ayuda" aria-current={current === 'ayuda' ? 'page' : undefined}>
              Ayuda
            </Link>
            <Link to="/soporte" aria-current={current === 'soporte' ? 'page' : undefined}>
              Soporte
            </Link>
            <a href={`mailto:${LEGAL.contactEmail}`}>{LEGAL.contactEmail}</a>
          </nav>
        </footer>
      )}
    </div>
  )
}

import { useEffect, useRef } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useMyAvatar } from '../hooks/useMyAvatar';
import { APP_NAME } from '../brand';
import { useCurrentDojo } from '../platform/currentDojo';
import { ThemeToggle } from './Theme';
import { IconBrand } from './icons';
import { defaultRouteFor, getTabsForRole, isTabActive, navigationRoleFor, tabDestination } from './mobileTabBar.utils';
import { initialsOf } from './initials';

export default function Header() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const currentDojo = useCurrentDojo();
  const avatar = useMyAvatar();
  const accountMenu = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    if (accountMenu.current) accountMenu.current.open = false;
  }, [location.pathname, location.search]);

  const handleLogout = () => {
    logout();
    if (location.pathname !== '/') navigate('/');
  };

  const navigationRole = user ? navigationRoleFor(user.role, location.pathname) : undefined;
  const familyContext = !!user && navigationRole === 'GUARDIAN' && ['PROFESSOR', 'STUDENT'].includes(user.role);
  const tabs = navigationRole ? getTabsForRole(navigationRole, { dojoId: currentDojo?.id }) : [];
  const ownHome = user?.role === 'PROFESSOR' && currentDojo?.id
    ? `/professor/dojos/${currentDojo.id}`
    : defaultRouteFor(user?.role);
  const home = tabDestination({ to: familyContext ? '/familia' : ownHome }, location.pathname, location.search);

  return (
    <header className="appHeader shellHeader">
      <div className="appHeader-inner">
        <div className="appHeader-left">
          <NavLink to={home} className="brand" aria-label={`${APP_NAME}, inicio`}>
            <span className="brandMark" aria-hidden="true">
              <IconBrand />
            </span>
            <span className="brandText">
              <span className="brandName">{APP_NAME}</span>
            </span>
          </NavLink>

          {tabs.length ? (
            <nav className="nav" aria-label="Principal">
              {tabs.map(tab => {
                const active = isTabActive(tab, location.pathname, location.hash, location.search);
                return (
                  <Link
                    key={tab.label}
                    className={`navLink${active ? ' active' : ''}`}
                    to={tabDestination(tab, location.pathname, location.search)}
                    aria-current={active ? 'page' : undefined}
                  >
                    {tab.label}
                  </Link>
                );
              })}
            </nav>
          ) : null}
        </div>

        <div className="appHeader-right">
          {user ? (
            <>
              {familyContext ? (
                <Link className="shellContextReturn" to={ownHome}>
                  {user.role === 'PROFESSOR' ? 'Volver a mi escuela' : 'Volver a mi entrenamiento'}
                </Link>
              ) : user.role === 'PROFESSOR' && currentDojo?.id ? (
                <Link
                  className="shellSchoolSwitch"
                  to="/professor"
                  title="Cambiar escuela"
                  aria-label={`Cambiar escuela${currentDojo.name ? `: ${currentDojo.name}` : ''}`}
                >
                  <span>{currentDojo.name || 'Mi escuela'}</span>
                  <span aria-hidden="true">⌄</span>
                </Link>
              ) : null}
              <details className="shellAccountMenu" ref={accountMenu} onKeyDown={event => {
                if (event.key === 'Escape' && accountMenu.current) {
                  accountMenu.current.open = false;
                  accountMenu.current.querySelector('summary')?.focus();
                }
              }}>
                <summary aria-label="Abrir opciones de mi cuenta">
                  <span className="shellAccountAvatar" aria-hidden="true">
                    {avatar ? <img src={avatar} alt="" /> : initialsOf(user.name || user.email)}
                  </span>
                  <span className="shellAccountName">{user.name || 'Mi cuenta'}</span>
                  <span aria-hidden="true">⌄</span>
                </summary>
                <div className="shellAccountPanel">
                  <p className="shellAccountIdentity">{user.email}</p>
                  <Link to="/account">Mi cuenta</Link>
                  <Link to="/funciones">Mis funciones</Link>
                  <Link to="/buscar">Buscar en Dojirapp</Link>
                  {user.role !== 'ADMIN' ? <Link to={navigationRole === 'PROFESSOR'
                    ? currentDojo?.id ? `/dojos/${currentDojo.id}/attendance?ver=avisos` : '/professor'
                    : '/avisos'}>Avisos y solicitudes</Link> : null}
                  <Link to="/ayuda">Ayuda</Link>
                  <div className="shellAccountTheme"><span>Apariencia</span><ThemeToggle /></div>
                  <button type="button" onClick={handleLogout}>Cerrar sesión</button>
                </div>
              </details>
            </>
          ) : (
            <><ThemeToggle /><NavLink className="button secondary" to="/login">
              Entrar
            </NavLink></>
          )}
        </div>
      </div>
    </header>
  );
}

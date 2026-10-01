import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { APP_NAME, APP_TAGLINE } from '../brand';
import { useCurrentDojo } from '../platform/currentDojo';
import { ThemeToggle } from './Theme';
import { IconBrand } from './icons';
import { getTabsForRole, isTabActive } from './mobileTabBar.utils';

export default function Header() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const currentDojo = useCurrentDojo();

  const handleLogout = () => {
    logout();
    if (location.pathname !== '/') navigate('/');
  };

  const tabs = user ? getTabsForRole(user.role, { dojoId: currentDojo?.id }) : [];

  return (
    <header className="appHeader">
      <div className="appHeader-inner">
        <div className="appHeader-left">
          <NavLink to="/" className="brand">
            <span className="brandMark" aria-hidden="true">
              <IconBrand />
            </span>
            <span className="brandText">
              <span className="brandName">{APP_NAME}</span>
              <span className="brandKicker">{APP_TAGLINE}</span>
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
                    to={tab.to}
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
          <ThemeToggle />

          {user ? (
            <>
              <span className="userBadge" title={user.email}>
                {user.role === 'PROFESSOR' && currentDojo?.name
                  ? `${user.name || user.email} · ${currentDojo.name}`
                  : user.name || user.email}
              </span>
              <button className="button secondary" type="button" onClick={handleLogout}>
                Salir
              </button>
            </>
          ) : (
            <NavLink className="button secondary" to="/login">
              Entrar
            </NavLink>
          )}
        </div>
      </div>
    </header>
  );
}

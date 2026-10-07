import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useMyAvatar } from '../hooks/useMyAvatar';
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
  const avatar = useMyAvatar();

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
              <Link className="userBadge" to="/account" title={user.email}>
                {avatar ? <img src={avatar} alt="" /> : null}
                <span className="userBadge-text">
                  <span>{user.name || user.email}</span>
                  {user.role === 'PROFESSOR' && currentDojo?.name ? (
                    <span className="userBadge-dojo">{currentDojo.name}</span>
                  ) : null}
                </span>
              </Link>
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

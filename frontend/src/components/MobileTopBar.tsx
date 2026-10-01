import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { APP_NAME } from '../brand';
import { titleForPath } from '../hooks/useDocumentTitle';
import { useMyAvatar } from '../hooks/useMyAvatar';
import { useCurrentDojo } from '../platform/currentDojo';
import { IconBack, IconBrand } from './icons';
import { isRootPath, parentPathFor } from './mobileTabBar.utils';
import { initialsOf } from './initials';

export default function MobileTopBar() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const currentDojo = useCurrentDojo();
  const avatar = useMyAvatar();

  if (!user) return null;

  const { pathname, search } = location;
  const root = isRootPath(user.role, pathname, { dojoId: currentDojo?.id });
  const title = titleForPath(pathname, search) ?? APP_NAME;
  const inDojo =
    user.role === 'PROFESSOR' &&
    !!currentDojo?.name &&
    (pathname.startsWith('/professor/dojos/') || pathname.startsWith('/dojos/'));
  const subtitle = inDojo ? currentDojo!.name : root ? APP_NAME : null;

  const goBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else navigate(parentPathFor(user.role, pathname), { replace: true });
  };

  return (
    <header className="mobileTopBar">
      <div className="mobileTopBar-inner">
        {root ? (
          <span className="mobileTopBar-mark" aria-hidden="true">
            <IconBrand />
          </span>
        ) : (
          <button type="button" className="mobileTopBar-back" onClick={goBack} aria-label="Volver">
            <IconBack />
          </button>
        )}

        <div className="mobileTopBar-titles">
          {subtitle ? <span className="mobileTopBar-kicker">{subtitle}</span> : null}
          <span className="mobileTopBar-title">{title}</span>
        </div>

        {pathname !== '/account' ? (
          <Link
            to="/account"
            className="mobileTopBar-avatar"
            aria-label="Mi cuenta"
            title={user.email}
          >
            {avatar ? <img src={avatar} alt="" /> : initialsOf(user.name || user.email)}
          </Link>
        ) : null}
      </div>
    </header>
  );
}

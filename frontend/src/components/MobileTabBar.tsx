import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useCurrentDojo } from '../platform/currentDojo';
import { getTabsForRole, isTabActive, shouldHideTabBar } from './mobileTabBar.utils';
import TabIcon from './TabIcon';

export default function MobileTabBar() {
  const { user } = useAuth();
  const location = useLocation();
  const currentDojo = useCurrentDojo();

  if (!user || shouldHideTabBar(location.pathname, location.search)) return null;

  const tabs = getTabsForRole(user.role, { dojoId: currentDojo?.id });
  if (!tabs.length) return null;

  return (
    <nav className="mobileTabBar" aria-label="Navegación principal">
      {tabs.map(tab => {
        let destination = tab.to;
        if (location.pathname.startsWith('/familia') && tab.to.startsWith('/familia')) {
          const [path, query = ''] = tab.to.split('?');
          const target = new URLSearchParams(query);
          const current = new URLSearchParams(location.search);
          for (const key of ['hijo', 'dojo']) { const value = current.get(key); if (value) target.set(key, value); }
          destination = target.size ? `${path}?${target}` : path;
        }
        const active = isTabActive(tab, location.pathname, location.hash, location.search);
        return (
          <Link
            key={tab.label}
            to={destination}
            className={`mobileTab${active ? ' active' : ''}`}
            aria-current={active ? 'page' : undefined}
          >
            <span className="mobileTabIcon" aria-hidden="true">
              <TabIcon name={tab.icon} />
            </span>
            <span className="mobileTabLabel">{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

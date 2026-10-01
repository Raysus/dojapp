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
        const active = isTabActive(tab, location.pathname, location.hash, location.search);
        return (
          <Link
            key={tab.label}
            to={tab.to}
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

import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import MobileTabBar from './MobileTabBar';
import MobileTopBar from './MobileTopBar';
import NetworkBanner from './NetworkBanner';
import SyncCenterShortcut from './SyncCenterShortcut';

export default function MobileLayout() {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className="mobileShell">
      <MobileTopBar />
      <NetworkBanner />
      <main className="mobileMain">
        <SyncCenterShortcut />
        <Outlet />
      </main>
      <MobileTabBar />
    </div>
  );
}

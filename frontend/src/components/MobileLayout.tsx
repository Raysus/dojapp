import SetupReturnLink from './SetupReturnLink';
import { useEffect, useRef } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import MobileTabBar from './MobileTabBar';
import MobileTopBar from './MobileTopBar';
import NetworkBanner from './NetworkBanner';
import SyncCenterShortcut from './SyncCenterShortcut';
import { useAuth } from '../auth/AuthContext';

export default function MobileLayout() {
  const { pathname, search } = useLocation();
  const { user } = useAuth();
  const shellRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const shell = shellRef.current;
    if (!shell || typeof ResizeObserver === 'undefined') return;
    const top = shell.querySelector<HTMLElement>('.mobileTopBar-inner');
    const tabs = shell.querySelector<HTMLElement>('.mobileTabBar');
    const measure = () => {
      if (top) shell.style.setProperty('--mobile-top-height', `${top.getBoundingClientRect().height}px`);
      if (tabs) {
        const safeBottom = parseFloat(getComputedStyle(tabs).paddingBottom) || 0;
        shell.style.setProperty('--mobile-tab-height', `${tabs.getBoundingClientRect().height - safeBottom}px`);
      }
    };
    const observer = new ResizeObserver(measure);
    if (top) observer.observe(top);
    if (tabs) observer.observe(tabs);
    measure();
    return () => observer.disconnect();
  }, [pathname, search, user?.sub]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className="mobileShell" ref={shellRef}>
      <MobileTopBar />
      <NetworkBanner />
      <main className="mobileMain">
        <SyncCenterShortcut />
        <SetupReturnLink />
        <Outlet />
      </main>
      <MobileTabBar />
    </div>
  );
}

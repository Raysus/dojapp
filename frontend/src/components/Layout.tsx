import { useEffect } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import Header from './Header';
import MobileLayout from './MobileLayout';
import NetworkBanner from './NetworkBanner';
import ProcessorAgreementGate from './ProcessorAgreementGate';
import PasswordChangeGate from './PasswordChangeGate';
import AppUpdateBar from '../mobile/AppUpdateBar';
import MobileAppProvider from '../mobile/MobileAppProvider';
import { isPhoneShell } from '../platform/native';
import BiometricGate from './BiometricGate';
import DemoBanner from './DemoBanner';
import NativePushBridge from './NativePushBridge';
import ClassRequestsSyncNotice from './ClassRequestsSyncNotice';
import PendingAttendanceNotice from './PendingAttendanceNotice';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useCompactViewport } from '../hooks/useCompactViewport';
import { useAuth } from '../auth/AuthContext';
import { dojoIdFromPath, rememberDojoId } from '../platform/currentDojo';

function useTrackCurrentDojo() {
  const { user } = useAuth();
  const { pathname } = useLocation();

  useEffect(() => {
    if (user?.role !== 'PROFESSOR') return;
    const dojoId = dojoIdFromPath(pathname);
    if (dojoId) rememberDojoId(dojoId);
  }, [pathname, user?.role]);
}

export default function Layout() {
  useDocumentTitle();
  useTrackCurrentDojo();
  const compact = useCompactViewport();

  const shell =
    isPhoneShell() || compact ? (
      <MobileLayout />
    ) : (
      <div className="appShell appShell--web">
        <NetworkBanner />
        <Header />
        <main className="appMain">
          <Outlet />
        </main>
      </div>
    );

  return (
    <BiometricGate>
      <PasswordChangeGate>
        <ProcessorAgreementGate>
          <MobileAppProvider>
            <AppUpdateBar />
            <NativePushBridge />
            <DemoBanner />
            <PendingAttendanceNotice />
            <ClassRequestsSyncNotice />
            <SyncCenterLink />
            {shell}
          </MobileAppProvider>
        </ProcessorAgreementGate>
      </PasswordChangeGate>
    </BiometricGate>
  );
}

function SyncCenterLink() {
  const { user } = useAuth();
  if (!user || user.role === 'ADMIN') return null;
  return <div className="networkBanner"><Link className="link" to="/sincronizacion">Centro de sincronización</Link></div>;
}

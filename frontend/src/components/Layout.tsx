import { Outlet } from 'react-router-dom';
import Header from './Header';
import MobileLayout from './MobileLayout';
import MobileTabBar from './MobileTabBar';
import NetworkBanner from './NetworkBanner';
import ProcessorAgreementGate from './ProcessorAgreementGate';
import PasswordChangeGate from './PasswordChangeGate';
import AppUpdateBar from '../mobile/AppUpdateBar';
import MobileAppProvider from '../mobile/MobileAppProvider';
import { isPhoneShell } from '../platform/native';
import BiometricGate from './BiometricGate';
import NativePushBridge from './NativePushBridge';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export default function Layout() {
  useDocumentTitle();

  const shell = isPhoneShell() ? (
    <MobileLayout />
  ) : (
    <div className="appShell appShell--web">
      <NetworkBanner />
      <Header />
      <main className="appMain">
        <Outlet />
      </main>
      <MobileTabBar />
    </div>
  );

  return (
    <BiometricGate>
      <PasswordChangeGate>
        <ProcessorAgreementGate>
          <MobileAppProvider>
            <AppUpdateBar />
            <NativePushBridge />
            {shell}
          </MobileAppProvider>
        </ProcessorAgreementGate>
      </PasswordChangeGate>
    </BiometricGate>
  );
}

import { Outlet } from 'react-router-dom';
import Header from './Header';
import MobileLayout from './MobileLayout';
import MobileTabBar from './MobileTabBar';
import NetworkBanner from './NetworkBanner';
import ProcessorAgreementGate from './ProcessorAgreementGate';
import { isNativeApp } from '../platform/native';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export default function Layout() {
  useDocumentTitle();

  if (isNativeApp()) {
    return (
      <ProcessorAgreementGate>
        <MobileLayout />
      </ProcessorAgreementGate>
    );
  }

  return (
    <ProcessorAgreementGate>
      <div className="appShell appShell--web">
        <NetworkBanner />
        <Header />
        <main className="appMain">
          <Outlet />
        </main>
        <MobileTabBar />
      </div>
    </ProcessorAgreementGate>
  );
}

import { useDocumentTitle } from '../hooks/useDocumentTitle'
import PublicShell from '../components/PublicShell'
import { InstallGuidePanel } from '../mobile/InstallGuide'

export default function InstallAppPage() {
  useDocumentTitle()

  return (
    <PublicShell>
      <div className="installPage">
        <InstallGuidePanel />
      </div>
    </PublicShell>
  )
}

import { useEffect } from 'react'
import { useBackToClose } from '../hooks/useBackToClose'
import { InstallGuidePanel } from './InstallGuide'

export default function InstallGuideDialog({ onClose }: { onClose: () => void }) {
  useBackToClose(onClose)

  useEffect(() => {
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previous
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  return (
    <div className="installScrim" onClick={onClose}>
      <div
        className="installSheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="install-guide-title"
        onClick={event => event.stopPropagation()}
      >
        <InstallGuidePanel onDismiss={onClose} />
      </div>
    </div>
  )
}

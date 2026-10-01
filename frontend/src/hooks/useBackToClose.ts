import { useEffect, useRef } from 'react';

/**
 * While a modal is open, the phone's back button (or browser back) closes it instead of leaving
 * the screen underneath. Adds one history entry on open and removes it if the modal closes
 * another way.
 */
export function useBackToClose(onClose: () => void, open = true) {
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const marker = `modal-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    let pushed = false;
    const onPop = () => {
      pushed = false;
      closeRef.current();
    };
    // Deferred so StrictMode's mount-unmount-mount does not leave a stray entry behind.
    const timer = window.setTimeout(() => {
      const state = (window.history.state ?? {}) as Record<string, unknown>;
      window.history.pushState({ ...state, modal: marker }, '');
      pushed = true;
      window.addEventListener('popstate', onPop);
    }, 0);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('popstate', onPop);
      const current = window.history.state as { modal?: string } | null;
      if (pushed && current?.modal === marker) window.history.back();
    };
  }, [open]);
}

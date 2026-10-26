import { useEffect, useState } from 'react';
/** Capture wall time outside rendering and update it from the external clock. */
export function useClock(interval = 15000) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), interval);
    return () => window.clearInterval(timer);
  }, [interval]);
  return now;
}

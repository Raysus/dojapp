import { useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import { isDemoEmail, onDemoBlocked } from '../platform/demo';

const FLASH_MS = 5000;

export default function DemoBanner() {
  const { user, logout } = useAuth();
  const [blocked, setBlocked] = useState(false);
  const demo = isDemoEmail(user?.email);

  useEffect(() => {
    if (!demo) return;
    let timer: number | undefined;
    const off = onDemoBlocked(() => {
      setBlocked(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setBlocked(false), FLASH_MS);
    });
    return () => {
      off();
      window.clearTimeout(timer);
    };
  }, [demo]);

  if (!demo) return null;

  /** Full load: the role guards would bounce a client-side navigation to /login first. */
  const leave = async (to: string) => {
    await logout();
    window.location.assign(to);
  };

  return (
    <div className={`demoBanner${blocked ? ' is-blocked' : ''}`} role="status" aria-live="polite">
      <span>
        {blocked ? (
          <>
            <strong>Cambio no guardado.</strong> La escuela de ejemplo es de solo lectura.
          </>
        ) : (
          <>
            <strong>Escuela de ejemplo.</strong> Explora las funciones sin guardar cambios.
          </>
        )}
      </span>
      <span className="demoBanner-actions">
        <button type="button" onClick={() => void leave('/planes')}>
          Crear mi escuela
        </button>
        <button type="button" onClick={() => void leave('/')}>
          Salir del ejemplo
        </button>
      </span>
    </div>
  );
}

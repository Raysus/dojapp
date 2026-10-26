import { useEffect, useState } from 'react';
import { api } from '../api/axios';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { apiErrorMessage } from '../utils/apiError';
type Diagnostic = {
  id: string;
  category: string;
  transport: string;
  state: string;
  createdAt: string;
  userId?: string;
};
type Page = {
  rows: Diagnostic[];
  nextCursor: string | null;
  summary: { state: string; count: number }[];
  meaning: string;
};
const labels: Record<string, string> = {
  PENDING: 'Intento sin finalizar',
  PROVIDER_ACCEPTED: 'Aceptado por el proveedor',
  EXPIRED_DEVICE: 'Registro del dispositivo vencido',
  NOT_CONFIGURED: 'Transporte sin configurar',
  RETRYABLE_FAILURE: 'Fallo temporal del proveedor',
};
export default function PushDiagnosticsCard({ admin }: { admin: boolean }) {
  const online = useNetworkStatus();
  const [all, setAll] = useState(false),
    [cursor, setCursor] = useState<string | undefined>(),
    [revision, setRevision] = useState(0),
    [data, setData] = useState<Page | null>(null),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!online) return;
    let mounted = true;
    void api
      .get<Page>('/push/diagnostics', { params: { scope: all && admin ? 'all' : 'mine', cursor } })
      .then((r) => {
        if (mounted) {
          setData(r.data);
          setError('');
        }
      })
      .catch((e) => {
        if (mounted) {
          setData(null);
          setError(apiErrorMessage(e) ?? 'No se pudo consultar el diagnóstico.');
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [all, admin, cursor, revision, online]);
  return (
    <section className="card stack">
      <h2>Diagnóstico de avisos</h2>
      <p>
        Intentos registrados durante los últimos 30 días. “Aceptado por el proveedor” no confirma que el teléfono
        recibió o mostró el aviso. No se guardan tokens, destinos ni contenido del mensaje.
      </p>
      {admin && (
        <label>
          <input
            type="checkbox"
            checked={all}
            onChange={(e) => {
              setAll(e.target.checked);
              setCursor(undefined);
              setData(null);
              setLoading(true);
            }}
          />{' '}
          Revisar todas las cuentas (administración)
        </label>
      )}
      {!online && <p role="status">Necesitas conexión para consultar los diagnósticos.</p>}
      {error && <p role="alert">{error}</p>}
      <button
        className="button"
        type="button"
        disabled={!online || loading}
        onClick={() => {
          setCursor(undefined);
          setLoading(true);
          setRevision((v) => v + 1);
        }}
      >
        Actualizar diagnóstico
      </button>
      {data && (
        <>
          <ul>
            {data.summary.map((s) => (
              <li key={s.state}>
                {labels[s.state] ?? 'Otro estado'}: {s.count}
              </li>
            ))}
          </ul>
          {!data.rows.length && (
            <p>
              No hay intentos registrados para este ámbito. Los avisos anteriores a esta función no tienen diagnóstico
              retrospectivo.
            </p>
          )}
          {data.rows.map((row) => (
            <div key={row.id} className="stack">
              <strong>{labels[row.state] ?? 'Otro estado'}</strong>
              <span>
                {new Date(row.createdAt).toLocaleString('es-CL')} ·{' '}
                {row.transport === 'fcm' ? 'App nativa' : 'Navegador'} · {row.category}
              </span>
              {row.userId && <span>Cuenta: {row.userId}</span>}
            </div>
          ))}
          {data.nextCursor && (
            <button
              className="button"
              type="button"
              disabled={!online || loading}
              onClick={() => {
                setLoading(true);
                setCursor(data.nextCursor ?? undefined);
              }}
            >
              Ver intentos anteriores
            </button>
          )}
        </>
      )}
      <p>
        Ante un registro vencido, vuelve a activar los avisos en el dispositivo. Los reintentos dependen del flujo de
        cada aviso; este panel no reenvía mensajes ni garantiza un nuevo intento para todos los tipos.
      </p>
    </section>
  );
}

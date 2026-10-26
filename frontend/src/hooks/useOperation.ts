import { useSelectionReset } from './useSelectionReset';
import { useEffect, useState } from 'react';
import { api } from '../api/axios';
import { useNetworkStatus } from './useNetworkStatus';
import { familyError } from '../services/family-operations.service';
export function useOperation<T>(url: string, revision = 0) {
  const online = useNetworkStatus(),
    [data, setData] = useState<T | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [version, setVersion] = useState(0);
  useSelectionReset([url, online, version, revision], () => {
    setData(null);
    setError('');
  });
  useEffect(() => {
    let live = true;

    if (online)
      api
        .get<T>(url)
        .then((r) => {
          if (live) setData(r.data);
        })
        .catch((e) => {
          if (live) setError(familyError(e));
        });
    return () => {
      live = false;
    };
  }, [url, online, version, revision]);
  const refresh = () => setVersion((v) => v + 1);
  const act = async (path: string, body: unknown = {}, method = "post") => {
    if (!online || busy) return false;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api.request({ url: path, data: body, method });
      refresh();
      setNotice("Guardado correctamente.");
      return true;
    } catch (e) {
      setError(familyError(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { data, error, notice, busy, online, act, refresh, setError };
}

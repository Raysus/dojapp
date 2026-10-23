import { useEffect, useState } from 'react';

type Result<T> = {
  load: () => Promise<T>;
  revision: unknown;
  data: T | null;
  error: unknown;
};

/** Pass a memoized loader. Data from a different query is never exposed. */
export function useAsyncResource<T>(load: () => Promise<T>, enabled = true, revision: unknown = 0) {
  const [result, setResult] = useState<Result<T> | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void Promise.resolve().then(load).then(
      data => { if (active) setResult({ load, revision, data, error: null }); },
      error => { if (active) setResult({ load, revision, data: null, error: error || new Error('No se pudo cargar la información.') }); },
    );
    return () => { active = false; };
  }, [load, enabled, revision]);
  const current = enabled && result?.load === load && result.revision === revision ? result : null;
  return { data: current?.data ?? null, error: current?.error ?? null, loading: enabled && !current };
}

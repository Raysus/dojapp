import { useEffect, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import {
  readPreference,
  savePreference,
  type Preference,
} from "../services/workflow.service";
import { apiErrorMessage } from "../utils/apiError";
export function useWorkflowPreference<T>(
  scope: string,
  kind: string,
  initial: T,
) {
  const { user } = useAuth(),
    [state, setState] = useState<{
      identity: string;
      value: Preference<T>;
    } | null>(null),
    [error, setError] = useState(""),
    [retry, setRetry] = useState(0),
    [saving, setSaving] = useState(false);
  const identity = [user?.sub, scope, kind].join(":");
  const active = state?.identity === identity ? state.value : null;
  useEffect(() => {
    let live = true;
    readPreference<T>(scope, kind)
      .then((data) => {
        if (live) {
          setState({ identity, value: data });
          setError("");
        }
      })
      .catch((e) => {
        if (live)
          setError(
            apiErrorMessage(e) ?? "No se pudo consultar la configuración.",
          );
      });
    return () => {
      live = false;
    };
  }, [scope, kind, identity, retry]);
  const save = async (payload: T) => {
    if (!active || saving) return false;
    setSaving(true);
    setError("");
    try {
      setState({
        identity,
        value: await savePreference(scope, kind, payload, active.version),
      });
      return true;
    } catch (e) {
      setError(
        apiErrorMessage(e) ?? "No se pudo guardar. Actualiza la configuración.",
      );
      return false;
    } finally {
      setSaving(false);
    }
  };
  return {
    data: active?.payload ?? initial,
    ready: !!active,
    saving,
    error,
    save,
    reload: () => {
      setState(null);
      setRetry((n) => n + 1);
    },
  };
}

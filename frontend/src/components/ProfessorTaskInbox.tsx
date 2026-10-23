import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { listEnrollments } from "../services/enrollment.service";
import { getPaymentReconciliation } from "../services/fees.service";
import { getDojoConsents } from "../services/consents.service";
import { listClosureDrafts } from "../platform/classClosureDraft";
import { listExamDrafts } from "../platform/examOffline";
import {
  OPERATIONS_CHANGED,
  operationKeys,
  readOperation,
  type AttendanceSyncState,
} from "../platform/operationsStorage";
import { ActionRow } from "./AppUi";
import { IconClipboard, IconRefresh, IconSignature, IconWallet } from "./icons";

type InboxProps = { dojoId: string; professor: boolean; compact?: boolean };
export default function ProfessorTaskInbox(props: InboxProps) {
  const { user } = useAuth();
  const [revision, setRevision] = useState(0);
  return <TaskInboxContent key={`${user?.sub}:${props.dojoId}:${props.professor}:${revision}`} {...props} onRetry={() => setRevision(v => v + 1)} />;
}
function TaskInboxContent({ dojoId, professor, compact = false, onRetry }: InboxProps & { onRetry: () => void }) {
  const { user } = useAuth();
  const actorId = user?.sub;
  const [counts, setCounts] = useState({
    enrollments: 0,
    consents: 0,
    payments: 0,
    local: 0,
  });
  const [loading, setLoading] = useState(true);
  const [errors, setErrors] = useState<string[]>([]);
  const base = `/dojos/${dojoId}`;
  const loadLocal = useCallback(async () => {
    if (!actorId) return 0;
    const [closures, exams, keys] = await Promise.all([
      listClosureDrafts(actorId),
      listExamDrafts(actorId, dojoId),
      operationKeys(`attendance_sync:${actorId}:${dojoId}:`),
    ]);
    const states = await Promise.all(
      keys.map((k) => readOperation<AttendanceSyncState>(k)),
    );
    return (
      closures.filter((c) => c.dojoId === dojoId).length +
      exams.length +
      states.filter((s) => s?.dojoId === dojoId && s.state !== "received")
        .length
    );
  }, [actorId, dojoId]);
  useEffect(() => {
    let alive = true;
    void Promise.allSettled([
      professor
        ? listEnrollments(dojoId).then(
            (rows) => rows.filter((r) => r.status === "PENDING_REVIEW").length,
          )
        : Promise.resolve(0),
      getDojoConsents(dojoId).then(
        (data) =>
          data.students.filter((s) => s.canParticipate === false).length,
      ),
      professor
        ? getPaymentReconciliation(dojoId).then(
            (rows) => rows.length,
          )
        : Promise.resolve(0),
      loadLocal(),
    ]).then((results) => {
      if (!alive) return;
      const values = results.map((r) =>
        r.status === "fulfilled" ? r.value : 0,
      );
      setCounts({
        enrollments: values[0],
        consents: values[1],
        payments: values[2],
        local: values[3],
      });
      const labels = [
        "inscripciones",
        "autorizaciones",
        "pagos en línea",
        "borradores locales",
      ];
      setErrors(
        results.flatMap((r, i) => (r.status === "rejected" ? [labels[i]] : [])),
      );
      setLoading(false);
    });
    const update = () => {
      void loadLocal()
        .then((local) => {
          if (alive) setCounts((c) => ({ ...c, local }));
        })
        .catch(() => {
          if (alive)
            setErrors((prev) => [...new Set([...prev, "borradores locales"])]);
        });
    };
    for (const name of [OPERATIONS_CHANGED, "storage", "focus"])
      window.addEventListener(name, update);
    return () => {
      alive = false;
      for (const name of [OPERATIONS_CHANGED, "storage", "focus"])
        window.removeEventListener(name, update);
    };
  }, [dojoId, professor, loadLocal]);
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div
        style={{
          display: "flex",
          gap: 12,
          alignItems: "center",
          flexWrap: "wrap",
        }}
      >
        {!compact ? <h3>Tareas pendientes</h3> : null}
        <button
          className="button small ghost"
          type="button"
          disabled={loading}
          onClick={onRetry}
        >
          Actualizar pendientes
        </button>
      </div>
      {loading ? <p role="status">Consultando pendientes…</p> : null}
      {counts.enrollments ? (
        <ActionRow
          to={`${base}/inscripciones`}
          icon={<IconClipboard />}
          tone="gold"
          title={`${counts.enrollments} inscripciones por revisar`}
          detail="Correo verificado. Revisa los datos y aprueba o rechaza la solicitud."
        />
      ) : null}
      {counts.consents ? (
        <ActionRow
          to={`${base}/consents`}
          icon={<IconSignature />}
          tone="strike"
          title={`${counts.consents} alumnos sin autorización obligatoria vigente`}
          detail="Revisa participación y lesiones. La autorización de imagen es opcional y no impide participar."
        />
      ) : null}
      {counts.payments ? (
        <ActionRow
          to={`${base}/mensualidades`}
          icon={<IconWallet />}
          tone="strike"
          title={`${counts.payments} intentos de pago requieren revisión`}
          detail="Consulta la referencia antes de volver a cobrar. Incluye los últimos intentos disponibles."
        />
      ) : null}
      {counts.local ? (
        <ActionRow
          to="/sincronizacion"
          icon={<IconRefresh />}
          tone="gold"
          title={`${counts.local} borradores o envíos por revisar`}
          detail="De esta cuenta y dispositivo: cierres, evaluaciones y asistencias con problemas de envío."
        />
      ) : null}
      {errors.length ? (
        <p className="alert error" role="alert">
          No se pudo consultar: {errors.join(", ")}. Actualiza con conexión; no
          significa que esté todo al día.
        </p>
      ) : !loading && !Object.values(counts).some(Boolean) ? (
        <p className="muted">
          Sin pendientes en inscripciones, autorizaciones obligatorias, últimos
          intentos de pago y borradores consultados.
        </p>
      ) : null}
    </div>
  );
}

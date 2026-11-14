import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/axios";
import PageHeader from "../components/ui/PageHeader";
import DelegatedEnrollmentStage, { type DelegatedEnrollment } from "../components/DelegatedEnrollmentStage";
import { ENROLLMENT_STAGES } from "../platform/enrollmentStage";
import type { LedgerKind, LedgerStatus } from "../services/finance.service";
import { apiErrorMessage } from "../utils/apiError";
type School = { id: string; name: string };
type Row = {
  id?: string;
  userId?: string;
  role?: string;
  user?: { id: string; name: string; email: string };
  student?: { name: string };
  studentId?: string;
  name?: string;
  title?: string;
  kind?: LedgerKind;
  status?: string;
  occurredOn?: string;
  amountCents?: number;
  currency?: string;
  updatedAt?: string;
  reviewStage?: string;
  stageUpdatedAt?: string | null;
  trialDate?: string | null;
  trialReserved?: boolean;
  verifiedAt?: string;
};
function isEnrollment(row: Row): row is Row & DelegatedEnrollment {
  return Boolean(row.id && row.name && row.reviewStage && row.verifiedAt &&
    row.stageUpdatedAt !== undefined && row.trialDate !== undefined && typeof row.trialReserved === "boolean");
}
const financeKind: Record<LedgerKind, string> = {
  INCOME: "Ingreso",
  EXPENSE: "Egreso",
};
const financeStatus: Record<LedgerStatus, string> = {
  PENDING: "Pendiente",
  PAID: "Pagado",
  CANCELLED: "Anulado",
};
const documentStatus: Record<string, string> = {
  PENDING: "Pendiente de revisión",
  ACCEPTED: "Aceptado",
  REUPLOAD: "Corrección solicitada",
  WITHDRAWN: "Retirado",
};
// The ledger stores a calendar date, so UTC keeps the same day on every device.
const ledgerDay = new Intl.DateTimeFormat("es-CL", { dateStyle: "medium", timeZone: "UTC" });
const modules = [
  ["finance", "finance.read", "Finanzas"],
  ["users", "users.read", "Integrantes"],
  ["documents", "documents.read", "Documentos"],
  ["team", "team.read", "Equipo"],
  ["enrollments", "enrollments.read", "Inscripciones"],
] as const;
export default function DelegatedManagementPage() {
  const [schools, setSchools] = useState<School[]>([]),
    [dojo, setDojo] = useState(""),
    [module, setModule] = useState(""),
    [month, setMonth] = useState(() =>
      new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Santiago",
        year: "numeric",
        month: "2-digit",
      })
        .format(new Date())
        .replace("/", "-")
    );
  const [checks, setChecks] = useState<{
      key: string;
      permissions: Record<string, boolean>;
    } | null>(null),
    [data, setData] = useState<{
      key: string;
      items: Row[];
      next?: string | null;
    } | null>(null),
    [revision, setRevision] = useState(0),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [paging, setPaging] = useState(false),
    [busy, setBusy] = useState(false),
    [email, setEmail] = useState("");
  const submitting = useRef(false);
  const checksKey = [dojo, revision].join(":"),
    key = [checksKey, module, month].join(":"),
    current = data?.key === key ? data : null,
    permissions = checks?.key === checksKey ? checks.permissions : {};
  const canOpen = modules.some(([id, permission]) => id === module && permissions[permission]);
  const loading = paging || Boolean(dojo && !error && (checks?.key !== checksKey || (canOpen && !current)));
  useEffect(() => {
    let live = true;
    api
      .get<School[]>("/authorization/directory")
      .then((r) => {
        if (live) setSchools(r.data);
      })
      .catch((e) => {
        if (live)
          setError(apiErrorMessage(e) || "No se pudo cargar el directorio");
      });
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (!dojo) return;
    let live = true;
    api
      .get<{ permissions: Record<string, boolean> }>(
        `/authorization/dojos/${dojo}/checks`
      )
      .then((r) => {
        if (live) setChecks({ key: checksKey, permissions: r.data.permissions });
      })
      .catch((e) => {
        if (live)
          setError(apiErrorMessage(e) || "No se pudieron comprobar permisos");
      });
    return () => {
      live = false;
    };
  }, [dojo, checksKey]);
  useEffect(() => {
    if (!dojo || !canOpen) return;
    let live = true;
    api
      .get(`/authorization/dojos/${dojo}/management/${module}`, {
        params: module === "finance" ? { month } : {},
      })
      .then((r) => {
        if (live)
          setData({
            key,
            items: Array.isArray(r.data) ? r.data : r.data.items,
            next: r.data.next,
          });
      })
      .catch((e) => {
        if (live) setError(apiErrorMessage(e) || "Sin acceso a este módulo");
      });
    return () => {
      live = false;
    };
  }, [dojo, module, month, key, canOpen]);
  async function more() {
    if (!current?.next || loading) return;
    setPaging(true);
    try {
      const r = await api.get(
        `/authorization/dojos/${dojo}/management/${module}`,
        {
          params: {
            cursor: current.next,
            ...(module === "finance" ? { month } : {}),
          },
        }
      );
      setData({
        key,
        items: [...current.items, ...r.data.items],
        next: r.data.next,
      });
    } catch (e) {
      setError(apiErrorMessage(e) || "No se pudo cargar la siguiente página");
    } finally {
      setPaging(false);
    }
  }
  async function mutate(action: () => Promise<unknown>, question: string) {
    if (submitting.current || !window.confirm(question)) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      setNotice("Cambio guardado y auditado");
      setRevision((v) => v + 1);
    } catch (e) {
      setError(
        apiErrorMessage(e) ||
          "No se pudo guardar; actualiza antes de reintentar"
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  async function download(row: Row) {
    setError("");
    try {
      const r = await api.get(
        `/authorization/dojos/${dojo}/management/students/${row.studentId}/documents/${row.id}/download`,
        { responseType: "blob" }
      );
      const url = URL.createObjectURL(r.data),
        a = document.createElement("a");
      a.href = url;
      a.download = row.name || "documento";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError("No se pudo descargar. Comprueba que tu permiso siga vigente.");
    }
  }
  function review(row: Row, status: string) {
    const note = window.prompt(
      status === "REUPLOAD"
        ? "Explica la corrección necesaria"
        : "Nota de revisión (opcional)"
    );
    if (note === null) return;
    void mutate(
      () =>
        api.post(
          `/authorization/dojos/${dojo}/management/students/${row.studentId}/documents/${row.id}/review`,
          { status, note, expectedUpdatedAt: row.updatedAt }
        ),
      `¿Confirmar ${
        status === "ACCEPTED" ? "aceptación" : "solicitud de corrección"
      } del documento?`
    );
  }
  return (
    <div className="stack">
      <PageHeader
        title="Gestión delegada"
        subtitle="Cada módulo requiere un permiso explícito para esta escuela."
        back={{ to: "/funciones", label: "Mis funciones" }}
      />
      <Link to="/academico">Abrir espacio académico</Link>
      {error && (
        <p role="alert" className="alert error">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <label>
        Escuela
        <select
          value={dojo}
          disabled={busy || loading}
          onChange={(e) => {
            setDojo(e.target.value);
            setModule("");
            setEmail("");
            setNotice("");
            setError("");
          }}
        >
          <option value="">Selecciona una escuela</option>
          {schools.map((s) => (
            <option value={s.id} key={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      {dojo && (
        <label>
          Módulo
          <select
            value={canOpen ? module : ""}
            disabled={busy || loading}
            onChange={(e) => {
              setModule(e.target.value);
              setNotice("");
              setError("");
            }}
          >
            <option value="">Selecciona un módulo autorizado</option>
            {modules
              .filter((m) => permissions[m[1]])
              .map((m) => (
                <option key={m[0]} value={m[0]}>
                  {m[2]}
                </option>
              ))}
          </select>
        </label>
      )}
      {dojo &&
        checks?.key === checksKey &&
        !modules.some((m) => permissions[m[1]]) && (
          <p>
            No tienes permisos de gestión delegada para esta escuela. Los
            permisos académicos se utilizan en el espacio académico.
          </p>
        )}
      {module && checks?.key === checksKey && !canOpen && modules.some(([, permission]) => permissions[permission]) && (
        <p role="status">El permiso de este módulo cambió. Elige otro módulo disponible.</p>
      )}
      {module === "finance" && canOpen && (
        <label>
          Mes
          <input
            type="month"
            value={month}
            disabled={busy || loading}
            onChange={(e) => {
              setMonth(e.target.value);
              setError("");
            }}
          />
        </label>
      )}
      <button
        type="button"
        disabled={busy || loading || !dojo}
        onClick={() => {
          setError("");
          setRevision((v) => v + 1);
        }}
      >
        Actualizar permisos y datos
      </button>
      {loading && !current && <p role="status">Cargando…</p>}
      {current?.items.length === 0 && (
        <p>No hay registros para esta selección.</p>
      )}
      {canOpen && current?.items.map((row, i) => (
        <section
          className="card stack"
          key={row.id || row.userId || row.user?.id || i}
        >
          <h2>
            {row.user?.name ||
              row.student?.name ||
              row.name ||
              row.title ||
              "Registro"}
          </h2>
          {row.user?.email && <p>{row.user.email}</p>}
          {row.role && (
            <p>
              {row.role === "PROFESSOR"
                ? "Responsable docente"
                : row.role === "INSTRUCTOR"
                ? "Instructor"
                : row.role === "STUDENT"
                ? "Alumno"
                : row.role}
            </p>
          )}
          {row.title && <p>{row.title}</p>}
          {module === "finance" && row.kind && row.occurredOn && (
            <p>
              {financeKind[row.kind]} ·{" "}
              <time dateTime={row.occurredOn.slice(0, 10)}>
                {ledgerDay.format(new Date(row.occurredOn))}
              </time>
            </p>
          )}
          {row.amountCents !== undefined && (
            <p>
              {new Intl.NumberFormat("es-CL", {
                style: "currency",
                currency: row.currency || "CLP",
              }).format(row.amountCents)}
            </p>
          )}
          {row.status && (
            <p>Estado: {module === "finance" ? financeStatus[row.status as LedgerStatus] ?? row.status
              : module === "documents" ? documentStatus[row.status] ?? row.status : row.status}</p>
          )}
          {module === "enrollments" && isEnrollment(row) && <>
            <p>{ENROLLMENT_STAGES[row.reviewStage] ?? "Solicitud verificada"}</p>
            <p>Correo confirmado el {ledgerDay.format(new Date(row.verifiedAt))}</p>
            {row.trialDate && <p>Prueba {row.trialReserved ? "reservada" : "coordinada"} el {ledgerDay.format(new Date(row.trialDate))}</p>}
            {permissions["enrollments.stage.write"] && <DelegatedEnrollmentStage key={`${row.id}:${row.stageUpdatedAt}`} dojoId={dojo} row={row}
              onSaved={() => { setNotice("Etapa guardada."); setRevision(value => value + 1); }} />}
          </>}
          {module === "documents" && (
            <>
              {row.student?.name && <p>{row.name}</p>}
              <div className="actions">
                {permissions["documents.download"] && (
                  <button disabled={busy} onClick={() => void download(row)}>
                    Descargar
                  </button>
                )}
                {permissions["documents.review"] &&
                  ["PENDING", "REUPLOAD"].includes(row.status || "") && (
                    <>
                      <button
                        disabled={busy}
                        onClick={() => review(row, "ACCEPTED")}
                      >
                        Aceptar
                      </button>
                      <button
                        disabled={busy}
                        onClick={() => review(row, "REUPLOAD")}
                      >
                        Pedir corrección
                      </button>
                    </>
                  )}
              </div>
            </>
          )}
          {module === "team" &&
            permissions["team.write"] &&
            row.role === "INSTRUCTOR" && (
              <button
                disabled={busy}
                onClick={() =>
                  void mutate(
                    () =>
                      api.post(
                        `/authorization/dojos/${dojo}/management/team/remove`,
                        { email: row.user?.email }
                      ),
                    `¿Retirar a ${row.user?.name} de esta escuela?`
                  )
                }
              >
                Retirar instructor
              </button>
            )}
        </section>
      ))}
      {current?.next && (
        <button disabled={busy || loading} onClick={() => void more()}>
          Cargar siguientes
        </button>
      )}
      {module === "team" && permissions["team.write"] && (
        <form
          className="card stack"
          onSubmit={(e) => {
            e.preventDefault();
            void mutate(
              () =>
                api.post(`/authorization/dojos/${dojo}/management/team/add`, {
                  email,
                }),
              `¿Agregar como instructor a ${email}?`
            );
          }}
        >
          <h2>Agregar instructor existente</h2>
          <p>
            Debe tener una cuenta docente adulta y verificada. Esta acción no
            crea cuentas ni envía invitaciones.
          </p>
          <label>
            Correo
            <input
              type="email"
              required
              value={email}
              disabled={busy || loading}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <button disabled={busy || loading}>Agregar instructor</button>
        </form>
      )}
    </div>
  );
}

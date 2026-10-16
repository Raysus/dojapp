import { useEffect, useState, type FormEvent } from "react";
import {
  getStudentAccess,
  saveStudentAccess,
  type AccessMode,
  type StudentAccess,
} from "../services/enrollment.service";
import { apiErrorMessage } from "../utils/apiError";
export default function StudentAccessCard({
  dojoId,
  studentId,
}: {
  dojoId: string;
  studentId: string;
}) {
  const [access, setAccess] = useState<StudentAccess | null>(null);
  const [form, setForm] = useState({
    accessMode: "INDEPENDENT" as AccessMode,
    birthDate: "",
    email: "",
    paymentGuardianId: "",
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(
    null,
  );
  const apply = (value: StudentAccess) => {
    setAccess(value);
    setForm({
      accessMode: value.accessMode,
      birthDate: value.birthDate,
      email: value.email,
      paymentGuardianId:
        value.guardians.find((g) => g.paymentResponsible)?.guardianId ?? "",
    });
  };
  useEffect(() => {
    let alive = true;
    getStudentAccess(dojoId, studentId)
      .then((value) => {
        if (alive) apply(value);
      })
      .catch((e) => {
        if (alive)
          setMessage({
            ok: false,
            text: apiErrorMessage(e) ?? "No se pudo cargar el acceso.",
          });
      });
    return () => {
      alive = false;
    };
  }, [dojoId, studentId]);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      apply(
        await saveStudentAccess(dojoId, studentId, {
          ...form,
          email: form.accessMode !== "MANAGED" ? form.email : undefined,
          paymentGuardianId: form.paymentGuardianId || undefined,
        }),
      );
      setMessage({
        ok: true,
        text: "Acceso actualizado. Se conserva el historial. Si habilitaste el acceso propio, envía la invitación desde la ficha.",
      });
    } catch (e) {
      setMessage({
        ok: false,
        text: apiErrorMessage(e) ?? "No se pudo actualizar el acceso.",
      });
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card stack">
      <h3>Acceso y responsable</h3>
      {message ? (
        <p
          className={`alert ${message.ok ? "success" : "error"}`}
          role="status"
        >
          {message.text}
        </p>
      ) : null}
      {access ? (
        <form className="form stack" onSubmit={(e) => void save(e)}>
          <fieldset
            className="stack"
            style={{ border: 0, padding: 0, margin: 0 }}
            disabled={!access.canEdit || busy}
          >
            <p className="muted">
              Los menores necesitan un apoderado responsable de pagos y
              autorizaciones. Solo el profesor responsable puede cambiar esta
              modalidad.
            </p>
            <div className="formGrid">
              <label className="fieldLabel">
                Modalidad de acceso
                <select
                  className="input"
                  value={form.accessMode}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      accessMode: e.target.value as AccessMode,
                    }))
                  }
                >
                  <option value="MANAGED">Gestionado por apoderado</option>
                  <option value="SHARED">Compartido con apoderado</option>
                  <option value="INDEPENDENT">Propio del alumno adulto</option>
                </select>
              </label>
              <label className="fieldLabel">
                Fecha de nacimiento
                <input
                  className="input"
                  type="date"
                  required
                  value={form.birthDate}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, birthDate: e.target.value }))
                  }
                />
              </label>
              {form.accessMode !== "MANAGED" ? (
                <label className="fieldLabel">
                  Correo propio del alumno
                  <input
                    className="input"
                    type="email"
                    required
                    value={form.email}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, email: e.target.value }))
                    }
                  />
                </label>
              ) : null}
              <label className="fieldLabel">
                Apoderado responsable de pagos
                <select
                  className="input"
                  value={form.paymentGuardianId}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      paymentGuardianId: e.target.value,
                    }))
                  }
                >
                  <option value="">
                    {form.accessMode === "INDEPENDENT"
                      ? "Alumno adulto"
                      : "Seleccionar apoderado"}
                  </option>
                  {access.guardians.map((g) => (
                    <option key={g.guardianId} value={g.guardianId}>
                      {g.guardian.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {!access.guardians.length && form.accessMode !== "INDEPENDENT" ? (
              <p>Agrega primero un apoderado en la sección siguiente.</p>
            ) : null}
            <p>
              Participación:{" "}
              {access.participation === "ACTIVE"
                ? "Habilitada"
                : access.participation === "SUSPENDED"
                  ? "Suspendida por autorización obligatoria rechazada"
                  : "Pendiente de autorizaciones obligatorias"}
            </p>
            <button className="button secondary" disabled={busy} type="submit">
              {busy ? "Guardando…" : "Guardar acceso y responsable"}
            </button>
          </fieldset>
        </form>
      ) : null}
    </section>
  );
}

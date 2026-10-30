import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { formatClp } from "../brand";
import PageHeader from "../components/ui/PageHeader";
import LoadingCard from "../components/ui/LoadingCard";
import {
  getNetworkErrorMessage,
  useNetworkStatus,
} from "../hooks/useNetworkStatus";
import { professorDojoPath } from "../platform/routes";
import { WEEKDAYS } from "../platform/schedule";
import {
  getSchoolSetup,
  saveSchoolSetup,
  type SchoolSetup,
  type StudentApproach,
} from "../services/dojoSetup.service";
import { getDojoConsents } from "../services/consents.service";
import { apiErrorMessage } from "../utils/apiError";
import "../styles/school-setup.css";

const steps = [
  "Escuela y responsable",
  "Grupos y horarios",
  "Modalidad de cobro",
  "Alumnos y apoderados",
  "Revisión final",
];
type Save = (
  action: Parameters<typeof saveSchoolSetup>[1],
  input: object,
) => Promise<void>;

export default function SchoolSetupPage() {
  const { dojoId } = useParams();
  return dojoId ? <SetupEditor key={dojoId} dojoId={dojoId} /> : null;
}
function SetupEditor({ dojoId }: { dojoId: string }) {
  const online = useNetworkStatus();
  const [data, setData] = useState<SchoolSetup | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [retry, setRetry] = useState(0);
  const [notice, setNotice] = useState("");
  const latch = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    let live = true;
    getSchoolSetup(dojoId)
      .then((result) => {
        if (live) {
          setData(result);
          setDirty(false);
          setError(null);
        }
      })
      .catch((e) => {
        if (live)
          setError(
            getNetworkErrorMessage(e) ??
              apiErrorMessage(e) ??
              "No se pudo consultar la configuración.",
          );
      });
    return () => {
      live = false;
    };
  }, [dojoId, retry]);
  useEffect(() => {
    heading.current?.focus();
  }, [data?.step]);
  const save: Save = async (action, input) => {
    if (!data || latch.current || !online) return;
    if (action === "step" && dirty) {
      setError(
        "Guarda los cambios de este paso antes de cambiar a otro. También puedes actualizar la configuración guardada para descartarlos.",
      );
      return;
    }
    latch.current = true;
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      const next = await saveSchoolSetup(dojoId, action, {
        ...input,
        version: data.version,
      });
      if (mounted.current) {
        setData(next);
        setDirty(false);
        setNotice(
          action === "complete"
            ? "Configuración inicial finalizada."
            : "Cambios guardados.",
        );
      }
    } catch (e) {
      if (mounted.current)
        setError(
          getNetworkErrorMessage(e) ??
            apiErrorMessage(e) ??
            "No se pudo confirmar el guardado. Actualiza para comprobar el estado antes de repetirlo.",
        );
    } finally {
      latch.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  const home = professorDojoPath(dojoId);
  return (
    <div
      className="schoolSetup stack"
      onClickCapture={(event) => {
        if (
          dirty &&
          event.target instanceof Element &&
          event.target.closest("a")
        ) {
          event.preventDefault();
          setError("Guarda los cambios de este paso antes de salir.");
        }
      }}
    >
      <PageHeader
        title="Prepara tu escuela"
        subtitle="Configura lo esencial para comenzar a trabajar con Dojirapp."
        back={{ to: home, label: "Inicio de la escuela" }}
      />
      <p className="muted">
        Los cambios se guardan al confirmar cada paso. Puedes salir y continuar
        desde otro dispositivo.
      </p>
      {!online ? (
        <p className="alert" role="status">
          Necesitas conexión para consultar y guardar esta configuración.
        </p>
      ) : null}
      {error ? (
        <div className="alert error" role="alert">
          <p>{error}</p>
          {dirty ? (
            <p>Al actualizar se reemplazarán los cambios sin guardar.</p>
          ) : null}
          <button
            type="button"
            className="button secondary"
            disabled={busy || !online}
            onClick={() => {
              setNotice("");
              setData(null);
              setRetry((v) => v + 1);
            }}
          >
            Actualizar configuración guardada
          </button>
        </div>
      ) : null}
      {notice ? <p role="status">{notice}</p> : null}
      {!data ? (
        !error ? (
          <LoadingCard message="Consultando la configuración…" />
        ) : null
      ) : (
        <>
          <nav aria-label="Pasos de configuración" className="setupSteps">
            <ol>
              {steps.map((label, i) => (
                <li key={label}>
                  <button
                    type="button"
                    disabled={busy || !online}
                    aria-current={data.step === i + 1 ? "step" : undefined}
                    onClick={() => void save("step", { step: i + 1 })}
                  >
                    <span>{i + 1}</span>
                    {label}
                  </button>
                </li>
              ))}
            </ol>
          </nav>
          <section className="card stack" aria-labelledby="setup-step-title">
            <p className="kicker">
              Paso {data.step} de 5 · {data.school.name}
            </p>
            <h2 ref={heading} tabIndex={-1} id="setup-step-title">
              {steps[data.step - 1]}
            </h2>
            <fieldset
              className="setupFields"
              disabled={busy || !online}
              onChangeCapture={() => setDirty(true)}
            >
              <StepForm
                key={`${data.step}:${data.version}`}
                data={data}
                dojoId={dojoId}
                save={save}
              />
            </fieldset>
            {busy ? <p role="status">Guardando configuración…</p> : null}
          </section>
          <div className="formActions">
            {data.step > 1 ? (
              <button
                className="button ghost"
                type="button"
                disabled={busy || !online}
                onClick={() => void save("step", { step: data.step - 1 })}
              >
                Paso anterior
              </button>
            ) : null}
            <Link className="button ghost" to={home}>
              Volver al inicio
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
function StepForm({
  data,
  dojoId,
  save,
}: {
  data: SchoolSetup;
  dojoId: string;
  save: Save;
}) {
  const [details, setDetails] = useState({
    address: data.school.address ?? "",
    city: data.school.city ?? "",
    email: data.school.email ?? "",
    whatsapp: data.school.whatsapp ?? "",
  });
  const [group, setGroup] = useState({
    name: "",
    weekday: "1",
    startTime: "19:00",
    endTime: "20:00",
    capacity: "",
  });
  const [feeMode, setFeeMode] = useState("PAID");
  const [amount, setAmount] = useState("");
  const [dueDay, setDueDay] = useState("5");
  const [approach, setApproach] = useState<StudentApproach>(
    data.studentApproach ?? (data.students ? "MANUAL" : "LATER"),
  );
  const [validation, setValidation] = useState("");
  const base = `/dojos/${dojoId}`;
  const submit = (e: FormEvent, action: Parameters<Save>[0], input: object) => {
    e.preventDefault();
    void save(action, input);
  };
  if (data.step === 1)
    return (
      <form
        className="stack"
        onSubmit={(e) =>
          submit(
            e,
            "details",
            Object.fromEntries(
              Object.entries(details).map(([k, v]) => [k, v.trim() || null]),
            ),
          )
        }
      >
        <dl className="setupSummary">
          <div>
            <dt>Escuela</dt>
            <dd>{data.school.name}</dd>
          </div>
          <div>
            <dt>Disciplina y estilo</dt>
            <dd>
              {[data.school.art, data.school.style].filter(Boolean).join(" · ")}
            </dd>
          </div>
          <div>
            <dt>Responsable</dt>
            <dd>
              {data.responsible.name} · {data.responsible.email}
            </dd>
          </div>
        </dl>
        <p className="muted">
          Revisa estos datos. El contacto es opcional y se utilizará en la
          página de la escuela si decides publicarla.
        </p>
        <label className="fieldLabel">
          Dirección
          <input
            className="input"
            value={details.address}
            maxLength={160}
            onChange={(e) =>
              setDetails({ ...details, address: e.target.value })
            }
            autoComplete="street-address"
          />
        </label>
        <label className="fieldLabel">
          Comuna o ciudad
          <input
            className="input"
            value={details.city}
            maxLength={80}
            onChange={(e) => setDetails({ ...details, city: e.target.value })}
            autoComplete="address-level2"
          />
        </label>
        <label className="fieldLabel">
          Correo de contacto
          <input
            className="input"
            type="email"
            value={details.email}
            maxLength={120}
            onChange={(e) => setDetails({ ...details, email: e.target.value })}
            autoComplete="email"
          />
        </label>
        <label className="fieldLabel">
          Teléfono de contacto
          <input
            className="input"
            type="tel"
            value={details.whatsapp}
            maxLength={20}
            onChange={(e) =>
              setDetails({ ...details, whatsapp: e.target.value })
            }
            autoComplete="tel"
          />
        </label>
        <p>
          {data.responsible.verified
            ? "Correo del responsable verificado."
            : "El correo del responsable está pendiente de verificación."}{" "}
          <Link to="/account">Revisar mi cuenta y verificaciones</Link>
        </p>
        <button className="button" type="submit">
          Guardar y continuar
        </button>
      </form>
    );
  if (data.step === 2)
    return (
      <div className="stack">
        <p>
          Agrega al menos un grupo. Después podrás asignar alumnos, ajustar
          horarios y registrar vacaciones.
        </p>
        {data.classes.length ? (
          <ul className="content-list">
            {data.classes.map((c) => (
              <li key={c.id}>
                <strong>{c.name}</strong> ·{" "}
                {WEEKDAYS.find((d) => d.value === c.weekday)?.label} ·{" "}
                {c.startTime}
                {c.endTime ? `–${c.endTime}` : ""}
                {c.capacity ? ` · ${c.capacity} cupos` : ""}
              </li>
            ))}
          </ul>
        ) : (
          <p>No hay grupos configurados.</p>
        )}
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            if (!group.name.trim() || group.endTime <= group.startTime) {
              setValidation(
                "Revisa el nombre y la hora de término de la clase.",
              );
              return;
            }
            void save("class", {
              name: group.name.trim(),
              weekday: Number(group.weekday),
              startTime: group.startTime,
              endTime: group.endTime,
              capacity: group.capacity ? Number(group.capacity) : null,
            });
          }}
        >
          <h3>{data.classes.length ? "Agregar otro grupo" : "Primer grupo"}</h3>
          <label className="fieldLabel">
            Nombre y destinatarios
            <input
              className="input"
              required
              maxLength={80}
              placeholder="Ejemplo: Infantil, 6 a 12 años"
              value={group.name}
              onChange={(e) => setGroup({ ...group, name: e.target.value })}
            />
          </label>
          <label className="fieldLabel">
            Día
            <select
              className="input"
              value={group.weekday}
              onChange={(e) => setGroup({ ...group, weekday: e.target.value })}
            >
              {WEEKDAYS.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
          <div className="setupColumns">
            <label className="fieldLabel">
              Hora de inicio
              <input
                className="input"
                type="time"
                required
                value={group.startTime}
                onChange={(e) =>
                  setGroup({ ...group, startTime: e.target.value })
                }
              />
            </label>
            <label className="fieldLabel">
              Hora de término
              <input
                className="input"
                type="time"
                required
                value={group.endTime}
                onChange={(e) =>
                  setGroup({ ...group, endTime: e.target.value })
                }
              />
            </label>
          </div>
          <label className="fieldLabel">
            Cupos (opcional)
            <input
              className="input"
              type="number"
              min={1}
              max={1000}
              step={1}
              value={group.capacity}
              onChange={(e) => setGroup({ ...group, capacity: e.target.value })}
            />
          </label>
          {validation ? <p role="alert">{validation}</p> : null}
          <button className="button secondary" type="submit">
            Guardar grupo
          </button>
        </form>
        <Link to={`${base}/horario?configuracion=1`}>
          Administrar grupos y asignar alumnos
        </Link>
        <button
          className="button"
          type="button"
          disabled={!data.classes.length}
          onClick={() => void save("step", { step: 3 })}
        >
          Continuar con modalidad de cobro
        </button>
      </div>
    );
  if (data.step === 3)
    return data.plan ? (
      <div className="stack">
        <p>
          La escuela ya tiene una modalidad configurada:{" "}
          <strong>
            {data.plan.name} · {formatClp(data.plan.amountCents)}
          </strong>
          .
        </p>
        <p>
          Los valores, descuentos y cobros existentes se administran desde
          Mensualidades.
        </p>
        <Link to={`${base}/mensualidades?configuracion=1`}>
          Revisar mensualidades
        </Link>
        <button
          className="button"
          type="button"
          onClick={() => void save("step", { step: 4 })}
        >
          Continuar con alumnos y apoderados
        </button>
      </div>
    ) : (
      <form
        className="stack"
        onSubmit={(e) =>
          submit(e, "fees", {
            amountCents: feeMode === "FREE" ? 0 : Number(amount),
            dueDay: Number(dueDay),
          })
        }
      >
        <label className="fieldLabel">
          Modalidad
          <select
            className="input"
            value={feeMode}
            onChange={(e) => setFeeMode(e.target.value)}
          >
            <option value="PAID">Con mensualidad</option>
            <option value="FREE">Sin mensualidad</option>
          </select>
        </label>
        {feeMode === "PAID" ? (
          <>
            <label className="fieldLabel">
              Mensualidad general (CLP)
              <input
                className="input"
                type="number"
                min={1}
                max={10000000}
                required
                step={1}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </label>
            <label className="fieldLabel">
              Día de vencimiento
              <select
                className="input"
                value={dueDay}
                onChange={(e) => setDueDay(e.target.value)}
              >
                {Array.from({ length: 28 }, (_, i) => (
                  <option key={i + 1}>{i + 1}</option>
                ))}
              </select>
            </label>
          </>
        ) : (
          <p>Se registrará una mensualidad de $0.</p>
        )}
        <p className="muted">
          Este paso guarda la modalidad sin generar deudas ni activar cobros
          automáticos. Puedes gestionar transferencias o efectivo desde Finanzas
          y conectar pagos en línea más adelante.
        </p>
        <button className="button" type="submit">
          Guardar modalidad y continuar
        </button>
      </form>
    );
  if (data.step === 4)
    return (
      <form
        className="stack"
        onSubmit={(e) => submit(e, "students", { approach })}
      >
        <p>
          {data.students
            ? `La escuela tiene ${data.students} alumnos registrados.`
            : "Puedes terminar la configuración antes de tener alumnos."}{" "}
          Elige cómo deseas incorporarlos.
        </p>
        <label className="fieldLabel">
          Incorporación de alumnos
          <select
            className="input"
            value={approach}
            onChange={(e) => setApproach(e.target.value as StudentApproach)}
          >
            <option value="LATER">Los agregaré más adelante</option>
            <option value="MANUAL">Registrar alumnos individualmente</option>
            <option value="IMPORT">Importar una planilla</option>
            <option value="ENROLLMENT">
              Recibir solicitudes de inscripción
            </option>
          </select>
        </label>
        <p>
          Los menores pueden tener un perfil gestionado por su apoderado, sin
          correo ni teléfono propios. El adulto administra las autorizaciones y
          los pagos que le correspondan.
        </p>
        <p>
          Para participar se requieren las autorizaciones de participación y
          lesiones vigentes. Fotografías y uso de imagen son opcionales.
        </p>
        <button className="button" type="submit">
          Guardar elección y revisar
        </button>
      </form>
    );
  return <Review data={data} dojoId={dojoId} save={save} />;
}
function Review({
  data,
  dojoId,
  save,
}: {
  data: SchoolSetup;
  dojoId: string;
  save: Save;
}) {
  const [consents, setConsents] = useState<
    { pending: number } | "error" | null
  >(null);
  useEffect(() => {
    let live = true;
    getDojoConsents(dojoId)
      .then((result) => {
        if (live)
          setConsents({
            pending: result.students.filter((s) => !s.canParticipate).length,
          });
      })
      .catch(() => {
        if (live) setConsents("error");
      });
    return () => {
      live = false;
    };
  }, [dojoId]);
  const base = `/dojos/${dojoId}`;
  const checks = [
    data.detailsReviewed,
    data.classes.length > 0,
    !!data.plan,
    !!data.studentApproach,
  ];
  return (
    <div className="stack">
      <ul className="content-list">
        {steps.slice(0, 4).map((s, i) => (
          <li key={s}>
            <strong>{s}:</strong> {checks[i] ? "Configurado" : "Pendiente"}{" "}
            <button
              className="button ghost small"
              type="button"
              onClick={() => void save("step", { step: i + 1 })}
            >
              Revisar {s.toLocaleLowerCase("es")}
            </button>
          </li>
        ))}
      </ul>
      <h3>Participación de alumnos</h3>
      {!data.students ? (
        <p>
          Aún no hay alumnos. Puedes preparar la escuela y agregarlos después.
        </p>
      ) : consents === null ? (
        <p>Consultando autorizaciones…</p>
      ) : consents === "error" ? (
        <p role="alert">
          No se pudieron comprobar las autorizaciones. Revísalas antes de
          registrar la participación de alumnos.
        </p>
      ) : (
        <p>
          {consents.pending
            ? `${consents.pending} alumnos requieren revisión de sus autorizaciones obligatorias.`
            : "Los alumnos consultados tienen sus autorizaciones obligatorias vigentes."}
        </p>
      )}
      <Link to={`${base}/consents`}>Revisar autorizaciones</Link>
      {!data.ready ? (
        <p role="alert">Completa los pasos pendientes antes de finalizar.</p>
      ) : data.completedAt ? (
        <p>
          La configuración inicial está finalizada. Puedes ajustar los datos
          desde cada herramienta.
        </p>
      ) : (
        <button
          className="button"
          type="button"
          onClick={() => void save("complete", {})}
        >
          Finalizar configuración inicial
        </button>
      )}
      <h3>Comienza a trabajar</h3>
      <div className="setupLinks">
        <Link
          className="button secondary"
          to={`${professorDojoPath(dojoId)}/alumnos`}
        >
          Registrar alumnos
        </Link>
        <Link className="button secondary" to={`${base}/importar-alumnos`}>
          Importar planilla
        </Link>
        <Link className="button secondary" to={`${base}/inscripciones`}>
          Preparar y compartir inscripción
        </Link>
        <Link className="button secondary" to={`${base}/horario`}>
          Asignar alumnos a grupos
        </Link>
        <Link className="button secondary" to={`${base}/attendance`}>
          Abrir lista de asistencia
        </Link>
      </div>
      <details>
        <summary>Configura más herramientas (opcional)</summary>
        <ul className="content-list">
          <li>
            <Link to={`${base}/pagina`}>Página pública de la escuela</Link>
          </li>
          <li>
            <Link to={`${base}/mensualidades`}>
              Pagos en línea y descuentos
            </Link>
          </li>
          <li>
            <Link to={`${base}/exams`}>Exámenes y evaluación teórica</Link>
          </li>
          <li>
            <Link to={`${base}/gestion/encuestas`}>Encuestas</Link>
          </li>
          <li>
            <Link to={`${base}/gestion/inventario`}>Inventario</Link>
          </li>
        </ul>
      </details>
    </div>
  );
}

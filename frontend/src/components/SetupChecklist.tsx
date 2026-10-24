import { getEnrollmentSettings } from "../services/enrollment.service";
import { getDojoConsents } from "../services/consents.service";
import { useEffect, useState, type ReactNode } from "react";
import { getDojoSetup, type DojoSetup } from "../services/dojoSetup.service";
import { professorDojoPath } from "../platform/routes";
import { ActionRow, SectionTitle } from "./AppUi";
import { IconCalendar, IconFlag, IconUser, IconWallet } from "./icons";

type Step = {
  key: string;
  done: boolean;
  to: string;
  icon: ReactNode;
  title: string;
  detail: string;
};

/** Live setup status with one recommended next step and optional details. */
export default function SetupChecklist({ dojoId }: { dojoId: string }) {
  const [retry, setRetry] = useState(0);
  return <SetupChecklistContent key={`${dojoId}:${retry}`} dojoId={dojoId} onRetry={() => setRetry(v => v + 1)} />;
}
function SetupChecklistContent({ dojoId, onRetry }: { dojoId: string; onRetry: () => void }) {
  const [extra, setExtra] = useState<{
    dojoId: string;
    enrollment: boolean | null;
    pending: number | null;
  } | null>(null);
  const [error, setError] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [loaded, setLoaded] = useState<{
    dojoId: string;
    setup: DojoSetup;
  } | null>(null);

  useEffect(() => {
    let mounted = true;
    void Promise.allSettled([
      getEnrollmentSettings(dojoId),
      getDojoConsents(dojoId),
    ]).then(([enrollment, consents]) => {
      if (!mounted) return;
      setExtra({
        dojoId,
        enrollment:
          enrollment.status === "fulfilled" ? enrollment.value.open : null,
        pending:
          consents.status === "fulfilled"
            ? consents.value.students.filter((s) => !s.canParticipate).length
            : null,
      });
      if (enrollment.status === "rejected" || consents.status === "rejected")
        setError(true);
    });
    getDojoSetup(dojoId)
      .then((setup) => mounted && setLoaded({ dojoId, setup }))
      .catch(() => mounted && setError(true));
    return () => {
      mounted = false;
    };
  }, [dojoId]);

  const setup = loaded?.dojoId === dojoId ? loaded.setup : null;
  if (!setup)
    return (
      <section className="card stack" aria-label="Puesta en marcha">
        <h3>Prepara tu escuela</h3>
        {error ? (
          <>
            <p role="alert">
              No pudimos comprobar la configuración. No significa que esté
              completa.
            </p>
            <button
              type="button"
              className="button secondary"
              onClick={onRetry}
            >
              Reintentar
            </button>
          </>
        ) : (
          <p>Cargando pasos…</p>
        )}
      </section>
    );

  const base = `/dojos/${dojoId}`;
  const steps: Step[] = [
    {
      key: "schedule",
      done: setup.schedule,
      to: `${base}/horario`,
      icon: <IconCalendar />,
      title: "Configura el horario de clases",
      detail: "Días, horas y a quién va dirigida cada clase.",
    },
    {
      key: "fees",
      done: setup.fees,
      to: `${base}/mensualidades`,
      icon: <IconWallet />,
      title: "Define el valor de la mensualidad",
      detail: "Configura la mensualidad general y los convenios o descuentos que correspondan.",
    },
    {
      key: "students",
      done: setup.students,
      to: `${professorDojoPath(dojoId)}/alumnos`,
      icon: <IconUser />,
      title: "Agrega a tu primer alumno",
      detail:
        "Los niños pueden tener un perfil gestionado por su apoderado, sin correo propio.",
    },
    {
      key: "page",
      done: setup.page,
      to: `${base}/pagina`,
      icon: <IconFlag />,
      title: "Publica la página de tu escuela",
      detail: "Para compartir el horario y recibir clases de prueba.",
    },
  ];
  if (extra?.dojoId === dojoId)
    steps.splice(
      3,
      0,
      {
        key: "consents",
        done: setup.students && extra.pending === 0,
        to: `${base}/consents`,
        icon: <IconUser />,
        title: "Revisa las autorizaciones para participar",
        detail:
          extra.pending === null
            ? "Estado no disponible. Vuelve a consultar con conexión."
            : `${extra.pending} alumnos sin autorizaciones obligatorias vigentes. Imagen siempre es opcional.`,
      },
      {
        key: "enrollment",
        done: extra.enrollment === true,
        to: `${base}/inscripciones`,
        icon: <IconUser />,
        title: "Abre y comparte las inscripciones (opcional)",
        detail:
          "El formulario reúne datos del alumno, apoderado y las tres autorizaciones.",
      },
    );
  if (setup.onlinePayments !== null) {
    steps.push({
      key: "onlinePayments",
      done: setup.onlinePayments,
      to: `${base}/mensualidades`,
      icon: <IconWallet />,
      title: "Cobra la mensualidad con Mercado Pago (opcional)",
      detail: "Las familias pagan desde la app y el dinero llega a tu cuenta.",
    });
  }

  const required = steps.filter(
    (step) => !["onlinePayments", "page", "enrollment"].includes(step.key),
  );
  const completed = !!extra && !error && required.every((step) => step.done);
  const next = steps.find((step) => !step.done && required.includes(step));
  const shown =
    expanded || completed ? steps : steps.filter((step) => step === next);
  const doneCount = steps.filter((step) => step.done).length;

  return (
    <section
      className="stack"
      style={{ gap: 10 }}
      aria-label="Puesta en marcha"
    >
      <SectionTitle
        action={
          <span className="muted">
            {doneCount} de {steps.length} pasos completados
          </span>
        }
      >
        {completed ? "Configuración de tu escuela" : "Pon en marcha tu escuela"}
      </SectionTitle>
      {error ? (
        <p role="alert">
          No se pudo comprobar toda la configuración.{" "}
          <button
            type="button"
            className="button ghost small"
            onClick={onRetry}
          >
            Reintentar
          </button>
        </p>
      ) : null}
      <progress
        max={steps.length}
        value={doneCount}
        aria-label="Avance de configuración"
        style={{ width: "100%", accentColor: "var(--gold)" }}
      />
      {next && !completed ? (
        <p className="muted">Siguiente paso recomendado</p>
      ) : null}
      <div className="actionList">
        {shown.map((step) => (
          <ActionRow
            key={step.key}
            to={step.to}
            icon={step.icon}
            tone={step.done ? "tatami" : "gold"}
            title={step.title}
            detail={step.detail}
            trailing={
              step.done ? (
                <span className="pill pill-ready">Listo</span>
              ) : undefined
            }
          />
        ))}
      </div>
      {!completed ? (
        <button
          type="button"
          className="button ghost small"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? "Ver solo el siguiente paso" : "Ver todos los pasos"}
        </button>
      ) : (
        <p className="muted">
          La configuración básica está lista. Puedes revisar los pasos
          opcionales cuando lo necesites.
        </p>
      )}
    </section>
  );
}

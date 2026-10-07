import { useEffect, useState, type ReactNode } from 'react';
import { getDojoSetup, type DojoSetup } from '../services/dojoSetup.service';
import { professorDojoPath } from '../platform/routes';
import { ActionRow, SectionTitle } from './AppUi';
import { IconCalendar, IconFlag, IconUser, IconWallet } from './icons';

type Step = {
  key: string;
  done: boolean;
  to: string;
  icon: ReactNode;
  title: string;
  detail: string;
};

/** First steps for a new school; disappears once the required ones are done. */
export default function SetupChecklist({ dojoId }: { dojoId: string }) {
  const [loaded, setLoaded] = useState<{ dojoId: string; setup: DojoSetup } | null>(null);

  useEffect(() => {
    let mounted = true;
    getDojoSetup(dojoId)
      .then(setup => mounted && setLoaded({ dojoId, setup }))
      .catch(() => undefined);
    return () => {
      mounted = false;
    };
  }, [dojoId]);

  const setup = loaded?.dojoId === dojoId ? loaded.setup : null;
  if (!setup) return null;

  const base = `/dojos/${dojoId}`;
  const steps: Step[] = [
    {
      key: 'schedule',
      done: setup.schedule,
      to: `${base}/horario`,
      icon: <IconCalendar />,
      title: 'Arma el horario de clases',
      detail: 'Días, horas y a quién va dirigida cada clase.',
    },
    {
      key: 'fees',
      done: setup.fees,
      to: `${base}/mensualidades`,
      icon: <IconWallet />,
      title: 'Pon cuánto cuesta la mensualidad',
      detail: 'La general y, si tienes, convenios o descuentos.',
    },
    {
      key: 'students',
      done: setup.students,
      to: `${professorDojoPath(dojoId)}/alumnos`,
      icon: <IconUser />,
      title: 'Agrega a tu primer alumno',
      detail: 'Le llega un correo para entrar con su cuenta.',
    },
    {
      key: 'page',
      done: setup.page,
      to: `${base}/pagina`,
      icon: <IconFlag />,
      title: 'Publica la página de tu escuela',
      detail: 'Para compartir el horario y recibir clases de prueba.',
    },
  ];
  if (setup.onlinePayments !== null) {
    steps.push({
      key: 'onlinePayments',
      done: setup.onlinePayments,
      to: `${base}/mensualidades`,
      icon: <IconWallet />,
      title: 'Cobra la mensualidad con Mercado Pago (opcional)',
      detail: 'Las familias pagan desde la app y el dinero llega a tu cuenta.',
    });
  }

  const required = steps.filter(step => step.key !== 'onlinePayments');
  if (required.every(step => step.done)) return null;
  const doneCount = steps.filter(step => step.done).length;

  return (
    <section className="stack" style={{ gap: 10 }} aria-label="Puesta en marcha">
      <SectionTitle
        action={
          <span className="muted">
            {doneCount} de {steps.length}
          </span>
        }
      >
        Pon en marcha tu escuela
      </SectionTitle>
      <div className="actionList">
        {steps.map(step => (
          <ActionRow
            key={step.key}
            to={step.to}
            icon={step.icon}
            tone={step.done ? 'tatami' : 'gold'}
            title={step.title}
            detail={step.detail}
            trailing={step.done ? <span className="pill pill-ready">Listo</span> : undefined}
          />
        ))}
      </div>
    </section>
  );
}

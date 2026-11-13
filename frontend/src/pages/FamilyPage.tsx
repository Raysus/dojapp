import {GroupChangeCard} from '../components/ContinuityTools';
import ClassPassBalance from '../components/ClassPassBalance';
import EnrollmentRenewalCard from '../components/EnrollmentRenewalCard';
import {StudentDocuments} from '../components/StudentDocuments';
import { FamilySurveys } from '../components/FamilySurveys';
import { ExamTheoryPanel } from '../components/ExamTheoryPanel';
import { PickupCard, LearningGoals, ExamReadiness } from '../components/StudentDevelopment';
import SchoolAnnouncements from '../components/SchoolAnnouncements';
import FamilyAgenda from '../components/FamilyAgenda';
import FamilyReports from '../components/FamilyReports';
import FamilyPayments from '../components/FamilyPayments';
import { medalsText } from "../platform/tournament";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import ChildConsents from "../components/ChildConsents";
import {
  MaterialSection,
  ProgressSection,
  ScheduleCard,
  UpcomingEventsCard,
} from "../components/StudentDashboard";
import { BudoBookCard } from "../components/MyBudoCard";
import MyFeeCard from "../components/MyFeeCard";
import MyTournamentCalls from "../components/tournament/MyTournamentCalls";
import ClassRequestsCard from "../components/ClassRequestsCard";
import FamilyNavigation from "../components/FamilyNavigation";
import LoadingCard from "../components/ui/LoadingCard";
import PageHeader from "../components/ui/PageHeader";
import EmptyState from "../components/ui/EmptyState";
import { IconFamily } from "../components/icons";
import { getNetworkErrorMessage } from "../hooks/useNetworkStatus";
import {
  getMyChildren,
  type Child,
} from "../services/guardians.service";
import type { MyConsentBlock } from "../services/consents.service";
import { apiErrorMessage } from "../utils/apiError";
import { getMyFunctions } from '../services/schoolFunctions.service';
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

const VIEWS = {
  resumen: "Inicio",
  agenda: "Agenda familiar",
  material: "Material",
  clases: "Clases",
  progreso: "Progreso",
  evaluacion: "Evaluación",
  informes: "Informes",
  pagos: "Pagos",
  firmas: "Autorizaciones",
  documentos: "Documentos",
  encuestas: "Encuestas",
} as const;
type View = keyof typeof VIEWS;
type FamilyArea = 'inicio' | 'clases' | 'progreso' | 'gestiones';
const FAMILY_AREAS: { key: FamilyArea; label: string; first: View; views: View[] }[] = [
  { key: 'inicio', label: 'Inicio', first: 'resumen', views: ['resumen'] },
  { key: 'clases', label: 'Clases', first: 'clases', views: ['clases', 'agenda', 'material'] },
  { key: 'progreso', label: 'Progreso', first: 'progreso', views: ['progreso', 'evaluacion', 'informes'] },
  { key: 'gestiones', label: 'Gestiones', first: 'pagos', views: ['pagos', 'firmas', 'documentos', 'encuestas'] },
];
export default function FamilyPage() {
  const { user } = useAuth();
  const [revision, setRevision] = useState(0);
  return <FamilyContent key={`${user?.sub}:${revision}`} onRetry={() => setRevision(v => v + 1)} />;
}
function FamilyEntry() {
  const [assigned, setAssigned] = useState<boolean | null>(null);
  useEffect(() => {
    let active = true;
    void getMyFunctions().then(result => {
      if (active) setAssigned(result.assignments.length > 0 || (result.academicAssignments ?? 0) > 0);
    }).catch(() => { if (active) setAssigned(false); });
    return () => { active = false; };
  }, []);
  if (assigned === null) return <LoadingCard message="Consultando tus funciones…" />;
  return <EmptyState icon={<IconFamily />}
    title={assigned ? 'Tienes funciones asignadas' : 'Aún no hay alumnos vinculados'}
    description={assigned ? 'Consulta las escuelas y las tareas que tienes asignadas.' : 'Pide a la escuela su enlace de inscripción o que te vincule como apoderado desde la ficha del alumno.'}
    action={assigned ? <Link className="button" to="/funciones">Abrir Mis funciones</Link> : undefined}
  />;
}
function FamilyContent({ onRetry }: { onRetry: () => void }) {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const requestedView = params.get("ver") ?? "resumen";
  const view: View =
    Object.hasOwn(VIEWS, requestedView) ? (requestedView as View) : "resumen";
  const area = FAMILY_AREAS.find(item => item.views.includes(view)) ?? FAMILY_AREAS[0];
  const [children, setChildren] = useState<Child[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    getMyChildren()
      .then((rows) => {
        if (alive) setChildren(rows);
      })
      .catch((e) => {
        if (alive)
          setError(
            apiErrorMessage(e) ??
              getNetworkErrorMessage(e) ??
              "No se pudo cargar la información de tu familia.",
          );
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);
  const familyPaymentSummary = view === 'pagos' && params.get('resumen') === '1';
  const requestedSchool = params.get('dojo');
  const childInSchool = children.find(c => c.dojos.some(d => d.dojoId === requestedSchool));
  const selected = familyPaymentSummary && requestedSchool
    ? childInSchool
    : children.find(c => c.studentId === params.get('hijo')) ?? childInSchool ?? children[0];
  const dojo =
    selected?.dojos.find((d) => d.dojoId === params.get("dojo")) ??
    selected?.dojos[0];
  const familyUrl = (nextView: View) =>
    `/familia?${new URLSearchParams({ hijo: selected?.studentId ?? "", dojo: dojo?.dojoId ?? "", ver: nextView })}`;
  const choose = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    next.set(key, value);
    if (key === "hijo") { next.delete("dojo"); next.delete("resumen"); }
    setParams(next);
  };
  const replaceConsents = (studentId: string, block: MyConsentBlock) => {
    const required = block.consents.filter(
      (c) => c.kind === "PARTICIPATION" || c.kind === "RISK_ACK",
    );
    const participation =
      required.length === 2 && required.every((c) => c.state === "GRANTED")
        ? "ACTIVE"
        : required.some((c) => c.state === "DENIED")
          ? "SUSPENDED"
          : "PENDING_CONSENTS";
    setChildren((rows) =>
      rows.map((child) =>
        child.studentId !== studentId
          ? child
          : {
              ...child,
              dojos: child.dojos.map((d) =>
                d.dojoId !== block.dojoId
                  ? d
                  : { ...d, consents: block, participation },
              ),
            },
      ),
    );
  };
  if (loading) return <LoadingCard message="Cargando tu familia…" />;
  return (
    <div className="screen">
      <PageHeader
        title={area.key === 'inicio' ? 'Mi familia' : area.label}
        subtitle="Elige a tu hijo y encuentra sus clases, progreso y gestiones."
        action={
          user?.role === "STUDENT" ? (
            <Link className="button secondary" to="/student">
              Mi entrenamiento
            </Link>
          ) : user?.role === "PROFESSOR" ? (
            <Link className="button secondary" to="/professor">
              Mi escuela
            </Link>
          ) : undefined
        }
      />
      {error ? (
        <div className="alert error" role="alert">
          {error}
          <button
            className="button secondary"
            onClick={onRetry}
          >
            Reintentar
          </button>
        </div>
      ) : null}
      {!error && !selected ? (
        familyPaymentSummary && children.length
          ? <EmptyState icon={<IconFamily />} title="Escuela fuera de esta cuenta" action={<Link to="/familia?ver=pagos">Ver pagos disponibles</Link>} />
          : <FamilyEntry />
      ) : null}
      {selected && dojo ? (
        <>
          <div className="card formGrid familyNavigation-context">
            <label className="fieldLabel">
              Alumno
              <select
                className="input"
                value={selected.studentId}
                onChange={(e) => choose("hijo", e.target.value)}
              >
                {children.map((child) => (
                  <option key={child.studentId} value={child.studentId}>
                    {child.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="fieldLabel">
              Escuela
              <select
                className="input"
                value={dojo.dojoId}
                onChange={(e) => choose("dojo", e.target.value)}
              >
                {selected.dojos.map((d) => (
                  <option key={d.dojoId} value={d.dojoId}>
                    {d.dojoName}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <FamilyNavigation
            label={`Opciones de ${area.label.toLowerCase()}`}
            sections={area.views.map(key => ({
              to: familyUrl(key),
              label: key === 'clases' ? 'Horario y actividades' : key === 'progreso' ? 'Mi avance' : VIEWS[key],
              active: key === view,
              badge: key === 'firmas' ? dojo.consents?.pendingCount || undefined : undefined,
            }))}
          />
          {view === 'resumen' ? <SchoolAnnouncements key={dojo.dojoId} dojoId={dojo.dojoId} /> : null}
          {dojo.participation !== "ACTIVE" ? (
            <div className="alert" role="status">
              <strong>
                {dojo.participation === "SUSPENDED"
                  ? "Participación suspendida"
                  : "Autorizaciones obligatorias pendientes"}
              </strong>
              <p>
                {selected.name} necesita las aceptaciones vigentes de
                participación y lesiones para participar en el dojo.
              </p>
              <Link to={familyUrl("firmas")}>Revisar autorizaciones</Link>
            </div>
          ) : null}
          <div
            key={`${selected.studentId}:${dojo.dojoId}:${view}`}
            className="stack familyNavigation-content"
          >
            {view === "agenda" ? <FamilyAgenda /> : null}
            {view === "encuestas" ? <FamilySurveys key={dojo.dojoId} dojoId={dojo.dojoId} /> : null}
            {view === "resumen" ? (
              <>
                <EnrollmentRenewalCard dojoId={dojo.dojoId} studentId={selected.studentId} schoolName={dojo.dojoName}
                  documentsPath={familyUrl('documentos')} consentsPath={familyUrl('firmas')} />
                <section className="heroCard">
                  <span className="heroKicker">{dojo.dojoName}</span>
                  <h2>{selected.name}</h2>
                  <p>{dojo.stats?.grade ?? "Grado pendiente de asignación"}</p>
                  <p>
                    {selected.relation
                      ? `Eres su ${selected.relation.toLocaleLowerCase("es")} · `
                      : ""}
                    {medalsText(dojo.tournaments.medals)}
                  </p>
                  <p>
                    {dojo.stats
                      ? `${dojo.stats.attendance.attendedClasses}/${dojo.stats.attendance.totalClasses} clases`
                      : ""}
                  </p>
                  <div className="heroStats">
                    <div className="heroStat">
                      <span className="heroStatValue">
                        {dojo.stats?.attendance.percentage ?? 0}%
                      </span>
                      <span>Asistencia</span>
                    </div>
                    <div className="heroStat">
                      <span className="heroStatValue">
                        {dojo.contents?.contents.length ?? 0}
                      </span>
                      <span>Materiales</span>
                    </div>
                  </div>
                  <div className="heroActions">
                    <Link className="button gold" to={familyUrl("clases")}>
                      Ver clases
                    </Link>
                    <Link className="button onInk" to={familyUrl("progreso")}>
                      Ver progreso
                    </Link>
                  </div>
                </section>
                <PickupCard dojoId={dojo.dojoId} studentId={selected.studentId}/>
                {dojo.stats?.examCall.called ? (
                  <div className="card">
                    <h3>
                      Llamado a examen
                      {dojo.stats.examCall.targetGrade
                        ? ` · ${dojo.stats.examCall.targetGrade}`
                        : ""}
                    </h3>
                    <p>
                      {dojo.stats.examCall.notes ||
                        "El profesor avisará fecha y hora."}
                    </p>
                    <Link to={familyUrl('evaluacion')}>Ver preparación y evaluación</Link>
                  </div>
                ) : null}
                <div className="actionList">
                  <Link className="button secondary" to={familyUrl('agenda')}>Agenda de todos mis hijos</Link>
                  <Link className="button secondary" to={familyUrl('material')}>Material de estudio</Link>
                </div>
                <UpcomingEventsCard
                  events={dojo.events.slice(0, 3)}
                  title="Próximas actividades"
                />
              </>
            ) : null}
            {view === "material" ? (
              <MaterialSection
                studentId={selected.studentId}
                data={{ items: dojo.contents ? [dojo.contents] : [] }}
              />
            ) : null}
            {view === "documentos" ? <StudentDocuments key={`${dojo.dojoId}:${selected.studentId}`} dojoId={dojo.dojoId} studentId={selected.studentId} /> : null}
            {view === "clases" ? (
              <>
                <ClassRequestsCard
                  dojoId={dojo.dojoId}
                  studentId={selected.studentId}
                  slots={dojo.schedule?.slots ?? []}
                />
                {dojo.schedule ? (
                  <ScheduleCard block={dojo.schedule} showDojo={false} />
                ) : (
                  <p>No hay horario publicado.</p>
                )}
                <GroupChangeCard key={`${dojo.dojoId}:${selected.studentId}`} dojoId={dojo.dojoId} studentId={selected.studentId} />
                <ClassPassBalance dojoId={dojo.dojoId} studentId={selected.studentId} />
                <MyTournamentCalls studentId={selected.studentId} dojoId={dojo.dojoId} />
                <UpcomingEventsCard
                  events={dojo.events}
                  title="Próximas actividades"
                />
              </>
            ) : null}
            {view === "progreso" ? (
              <><ProgressSection
                data={{
                  stats: dojo.stats ? [dojo.stats] : [],
                  statsWarning: null,
                }}
                book={
                  <BudoBookCard results={dojo.tournaments} book={dojo.budo} />
                }
              />
              <LearningGoals dojoId={dojo.dojoId} studentId={selected.studentId}/>
              </>
            ) : null}
            {view === 'evaluacion' ? <>
              <h2 className="familyNavigation-contentHeading">Preparación y evaluación</h2>
              <ExamReadiness dojoId={dojo.dojoId} studentId={selected.studentId}/>
              <ExamTheoryPanel dojoId={dojo.dojoId} studentId={selected.studentId}/>
            </> : null}
            {view === 'informes' ? <FamilyReports dojoId={dojo.dojoId} studentId={selected.studentId} /> : null}
            {view === "pagos" ? (
              <><FamilyPayments dojoId={dojo.dojoId}/>{familyPaymentSummary ? (
                <Link className="button secondary" to={familyUrl('pagos')}>Ver pagos de {firstName(selected.name)}</Link>
              ) : dojo.fee ? (
                <MyFeeCard
                  fee={dojo.fee}
                  studentId={selected.studentId}
                  title={`Pagos de ${firstName(selected.name)}`}
                />
              ) : (
                <p>No hay cobros configurados.</p>
              )
              }</>
            ) : null}
            {view === "firmas" && dojo.consents ? (
              <ChildConsents
                studentId={selected.studentId}
                childName={selected.name}
                block={dojo.consents}
                showDojo={false}
                onSaved={(block) => replaceConsents(selected.studentId, block)}
              />
            ) : null}
          </div>
          {dojo.enrollmentUrl ? (
            <Link
              className="button secondary"
              to={`${dojo.enrollmentUrl}?otroHijo=1`}
            >
              Inscribir otro hijo
            </Link>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

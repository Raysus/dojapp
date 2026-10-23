import {GroupChangeCard} from '../components/ContinuityTools';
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
import ConsentChoiceList from "../components/consents/ConsentChoiceList";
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
import { CONSENT_CATALOG } from "../legal/consents";
import {
  getMyChildren,
  signChildConsents,
  type Child,
} from "../services/guardians.service";
import type { MyConsentBlock } from "../services/consents.service";
import {
  changedDecisions,
  initialSelection,
  type ConsentSelection,
} from "../utils/consents";
import { apiErrorMessage } from "../utils/apiError";
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;
function ChildConsents({
  studentId,
  childName,
  block,
  showDojo,
  onSaved,
}: {
  studentId: string;
  childName: string;
  block: MyConsentBlock;
  showDojo: boolean;
  onSaved: (block: MyConsentBlock) => void;
}) {
  const [open, setOpen] = useState(block.pendingCount > 0);
  const [selection, setSelection] = useState<ConsentSelection>(() =>
    initialSelection(block.consents),
  );
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);

  const save = async () => {
    const decisions = changedDecisions(block.consents, selection);
    if (!decisions.length) {
      setMessage({ kind: 'success', text: 'No hay cambios que guardar.' });
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const updated = await signChildConsents(studentId, block.dojoId, decisions);
      if (updated) {
        onSaved(updated);
        setSelection(initialSelection(updated.consents));
        if (!updated.pendingCount) setOpen(false);
      }
      setMessage({
        kind: "success",
        text: "Respuestas guardadas a tu nombre. La participación requiere mantener aceptadas las dos autorizaciones obligatorias.",
      });
    } catch (err) {
      setMessage({
        kind: 'error',
        text: apiErrorMessage(err) ?? 'No se pudieron guardar las respuestas.',
      });
    } finally {
      setSaving(false);
    }
  };

  const answered = CONSENT_CATALOG.filter(def => selection[def.kind] !== undefined).length;
  const changes = changedDecisions(block.consents, selection).length;

  return (
    <div className="card familyConsents">
      <button
        type="button"
        className="familyConsents-toggle"
        aria-expanded={open}
        aria-label={`Autorizaciones de ${firstName(childName)}`}
        onClick={() => setOpen(v => !v)}
      >
        <span>{showDojo ? block.dojoName : 'Autorizaciones'}</span>
        <span className="familyConsents-status">
          {block.pendingCount ? (
            <span className="pill pill-consent-PENDING">{block.pendingCount} por responder</span>
          ) : (
            <span className="pill pill-consent-GRANTED">
              {block.consents.some(
                (c) =>
                  ["PARTICIPATION", "RISK_ACK"].includes(c.kind) &&
                  c.state === "DENIED",
              )
                ? "Participación suspendida"
                : "Al día"}
            </span>
          )}
          <span className="familyConsents-chevron" aria-hidden="true">
            {open ? '▴' : '▾'}
          </span>
        </span>
      </button>
      {open ? (
        <div className="stack" style={{ marginTop: 12 }}>
          <p className="muted">
            Participación y lesiones son obligatorias. El uso de imagen es
            opcional y puedes cambiarlo en cualquier momento. Retirar una
            obligatoria suspende la participación.
          </p>
          <ConsentChoiceList
            idPrefix={`${studentId}-${block.dojoId}`}
            current={block.consents}
            selection={selection}
            onChange={(kind, granted) => {
              setSelection(prev => ({ ...prev, [kind]: granted }));
              setMessage(null);
            }}
            disabled={saving}
          />
          <div className="consentSaveBar">
            <span className="muted">
              {answered} de {CONSENT_CATALOG.length} respondidas
            </span>
            <button
              className="button"
              type="button"
              disabled={saving || !changes}
              onClick={() => void save()}
            >
              {saving ? 'Guardando…' : 'Guardar como apoderado/a'}
            </button>
          </div>
        </div>
      ) : null}
      {message ? (
        <div className={`alert ${message.kind}`} style={{ marginTop: 12 }}>
          {message.text}
        </div>
      ) : null}
    </div>
  );
}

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
  const selected =
    children.find((c) => c.studentId === params.get("hijo")) ?? children[0];
  const dojo =
    selected?.dojos.find((d) => d.dojoId === params.get("dojo")) ??
    selected?.dojos[0];
  const familyUrl = (nextView: View) =>
    `/familia?${new URLSearchParams({ hijo: selected?.studentId ?? "", dojo: dojo?.dojoId ?? "", ver: nextView })}`;
  const choose = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    next.set(key, value);
    if (key === "hijo") next.delete("dojo");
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
        <EmptyState
          icon={<IconFamily />}
          title="Aún no hay alumnos vinculados"
          description="Pide a la escuela su enlace de inscripción o que te vincule como apoderado desde la ficha del alumno."
        />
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
                <MyTournamentCalls
                  studentId={selected.studentId}
                  dojoId={dojo.dojoId}
                />
                {dojo.schedule ? (
                  <ScheduleCard block={dojo.schedule} showDojo={false} />
                ) : (
                  <p>No hay horario publicado.</p>
                )}
                <GroupChangeCard key={`${dojo.dojoId}:${selected.studentId}`} dojoId={dojo.dojoId} studentId={selected.studentId} />
                <ClassRequestsCard
                  dojoId={dojo.dojoId}
                  studentId={selected.studentId}
                  slots={dojo.schedule?.slots ?? []}
                />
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
              <><FamilyPayments dojoId={dojo.dojoId}/>{dojo.fee ? (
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

import { PickupCard, LearningGoals, ExamReadiness } from '../components/StudentDevelopment';
import { ExamTheoryPanel } from '../components/ExamTheoryPanel';
import { FamilyReportEditor } from '../components/FamilyReports';
import StudentAccessCard from "../components/StudentAccessCard";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams, useNavigate, useLocation } from "react-router-dom";
import {
  getStudentDetail,
  getStudentVisibleContents,
  assignStudentGrade,
  callStudentToExam,
  cancelStudentExamCall,
  sendStudentPasswordLink,
  type VisibleContentsResponse,
} from '../services/students.service';
import axios from 'axios';
import type { ExamCallInfo, ExamCallStatus, Student } from '../types/student';
import StudentDetailSkeleton from '../components/StudentDetailSkeleton';
import { getAttendanceMetrics, resolveExamResult, type ExamResult } from '../services/professor.service';
import { getDojoGrades } from '../services/dojos.service';
import { professorDojoPath } from '../platform/routes';
import PageHeader from '../components/ui/PageHeader';
import StatCard from '../components/ui/StatCard';
import StudentProfileCard from '../components/StudentProfileCard';
import GuardiansCard from '../components/GuardiansCard';
import StudentRutField from '../components/StudentRutField';
import StudentGradeCard from '../components/StudentGradeCard';
import StudentBudoCard from '../components/StudentBudoCard';
import ExamRubricForm from '../components/ExamRubricForm';
import { emptyRubric, formatScore, RUBRIC_PARTS, rubricToEvaluation } from '../platform/examRubric';
import { getStudentConsents, type CurrentConsent } from '../services/consents.service';
import { CONSENT_BY_KIND, CONSENT_STATE_LABEL } from '../legal/consents';

export default function StudentDetail() {
  const { dojoId, studentId } = useParams();
  const navigate = useNavigate();
  const { hash } = useLocation();

  const goBack = () => {
    if (dojoId) navigate(`${professorDojoPath(dojoId)}/alumnos`);
    else navigate('/professor');
  };

  const [student, setStudent] = useState<Student | null>(null);
  const [visible, setVisible] = useState<VisibleContentsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!loading && hash) document.getElementById(hash.slice(1))?.scrollIntoView?.({ block: 'center' });
  }, [loading, hash, studentId]);
  const [attendancePct, setAttendancePct] = useState<number | null>(null);
  const [attendanceMeta, setAttendanceMeta] = useState<{ attended: number; total: number } | null>(null);
  const [grades, setGrades] = useState<Array<{ id: string; name: string; order: number }>>([]);
  const [gradeId, setGradeId] = useState<string>('');
  const [savingGrade, setSavingGrade] = useState(false);
  const [gradeError, setGradeError] = useState<string | null>(null);
  const [examCall, setExamCall] = useState<ExamCallInfo | null>(null);
  const [examSaving, setExamSaving] = useState(false);
  const [examError, setExamError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [missingGrade, setMissingGrade] = useState(false);
  const [consents, setConsents] = useState<CurrentConsent[] | null>(null);
  const [linkSending, setLinkSending] = useState(false);
  const [linkNotice, setLinkNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [rubric, setRubric] = useState(emptyRubric);
  const [accessVersion, setAccessVersion] = useState(0);
  const [gradeVersion, setGradeVersion] = useState(0);

  const reloadVisible = useCallback(async () => {
    if (!dojoId || !studentId) return;
    try {
      const v = await getStudentVisibleContents(dojoId, studentId);
      setVisible(v);
      setGradeId(v.gradeId ?? '');
      setMissingGrade(false);
    } catch {
      setVisible(null);
      setMissingGrade(true);
    }
  }, [dojoId, studentId]);

  useEffect(() => {
    let mounted = true;

    async function load() {
      if (!dojoId || !studentId) return;

      try {
        setLoading(true);
        setLoadError(null);

        const [s, metrics, dojoGrades] = await Promise.all([
          getStudentDetail(dojoId, studentId),
          getAttendanceMetrics(dojoId),
          getDojoGrades(dojoId),
        ]);

        if (!mounted) return;

        setStudent(s as Student);
        setExamCall((s as Student).examCall ?? { called: false });
        setGrades(dojoGrades);

        void getStudentConsents(dojoId, studentId)
          .then(c => {
            if (mounted) setConsents(c.current);
          })
          .catch(() => undefined);

        const m = metrics.students.find(x => x.userId === studentId);
        setAttendancePct(m ? m.attendancePercentage : 0);
        setAttendanceMeta(
          m ? { attended: m.attendedClasses, total: m.totalClasses } : { attended: 0, total: metrics.totalClasses },
        );

        await reloadVisible();
      } catch (e) {
        console.error(e);
        if (mounted) setLoadError('No se pudo cargar el detalle del alumno.');
      } finally {
        if (mounted) setLoading(false);
      }
    }

    void load();
    return () => {
      mounted = false;
    };
  }, [dojoId, studentId, reloadVisible]);

  const currentGradeLabel = useMemo(() => {
    const fallback = visible?.grade ?? '';
    const g = grades.find(x => x.id === gradeId);
    return g?.name ?? fallback;
  }, [grades, gradeId, visible?.grade]);

  const nextGrade = useMemo(() => {
    const current = grades.find(g => g.id === gradeId);
    if (!current) return null;
    return grades.find(g => g.order === current.order + 1) ?? null;
  }, [grades, gradeId]);

  const reloadStudent = async () => {
    if (!dojoId || !studentId) return;
    const s = await getStudentDetail(dojoId, studentId);
    setStudent(s);
    setExamCall(s.examCall ?? { called: false });
  };

  const handleSaveGrade = async () => {
    if (!dojoId || !studentId || !gradeId) return;
    setSavingGrade(true);
    setGradeError(null);
    try {
      await assignStudentGrade(dojoId, studentId, gradeId);
      await reloadStudent();
      await reloadVisible();
      setGradeVersion(v => v + 1);
    } catch (e) {
      console.error(e);
      setGradeError('No se pudo guardar el grado');
    } finally {
      setSavingGrade(false);
    }
  };

  const handleToggleExamCall = async () => {
    if (!dojoId || !studentId) return;
    setExamSaving(true);
    setExamError(null);
    try {
      if (examCall?.called) {
        await cancelStudentExamCall(dojoId, studentId);
        await reloadStudent();
      } else {
        await callStudentToExam(dojoId, studentId, {
          targetGradeId: nextGrade?.id,
        });
        await reloadStudent();
      }
    } catch (e) {
      console.error(e);
      setExamError(
        examCall?.called
          ? 'No se pudo quitar el llamado a examen'
          : 'No se pudo registrar el llamado a examen',
      );
    } finally {
      setExamSaving(false);
    }
  };

  const handleSendPasswordLink = async () => {
    if (!dojoId || !studentId) return;
    setLinkSending(true);
    setLinkNotice(null);
    try {
      const res = await sendStudentPasswordLink(dojoId, studentId);
      setLinkNotice({
        ok: true,
        text:
          res.kind === 'invite'
            ? `Invitación enviada a ${res.email}. El enlace vale 7 días.`
            : `Enlace para restablecer enviado a ${res.email}. Vale 24 horas.`,
      });
    } catch (e) {
      const msg = axios.isAxiosError(e)
        ? (e.response?.data as { message?: string | string[] } | undefined)?.message
        : undefined;
      setLinkNotice({ ok: false, text: typeof msg === 'string' ? msg : 'No se pudo enviar el correo.' });
    } finally {
      setLinkSending(false);
    }
  };

  const handleExamResult = async (result: ExamResult) => {
    if (!dojoId || !studentId) return;
    const evaluation = rubricToEvaluation(rubric);
    if (!evaluation.ok) {
      setExamError(evaluation.error);
      return;
    }
    if (result === 'PASSED' && !window.confirm('¿Confirmar aprobación? Se actualizará el grado del alumno y se emitirá su diploma.')) {
      return;
    }
    setExamSaving(true);
    setExamError(null);
    try {
      await resolveExamResult(dojoId, studentId, result, { ...evaluation, callId: examCall?.id, expectedUpdatedAt: examCall?.updatedAt });
      setRubric(emptyRubric());
      await reloadStudent();
      await reloadVisible();
      setGradeVersion(v => v + 1);
    } catch (e) {
      console.error(e);
      const message = axios.isAxiosError(e) ? e.response?.data?.message : undefined;
      setExamError(typeof message === 'string' ? message : 'No se pudo registrar el resultado del examen');
    } finally {
      setExamSaving(false);
    }
  };

  const examStatusLabel = (status: ExamCallStatus) => {
    if (status === 'PASSED') return 'Aprobado';
    if (status === 'FAILED') return 'No aprobado';
    if (status === 'DEFERRED') return 'Aplazado';
    if (status === 'CANCELLED') return 'Cancelado';
    return 'Pendiente';
  };

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString('es-CL', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });

  if (loading) return <StudentDetailSkeleton />;

  if (loadError || !student) {
    return (
      <div className="stack">
        <div className="alert error">{loadError ?? 'Alumno no encontrado'}</div>
        <button className="button secondary" type="button" onClick={goBack}>
          ← Alumnos
        </button>
      </div>
    );
  }

  const canEditGrade = grades.length > 0;

  return (
    <div className="stack">
      <PageHeader
        title={student.name}
        subtitle={
          visible
            ? `${visible.dojoName} · ${currentGradeLabel}`
            : `${student.email} · Sin grado asignado en esta escuela`
        }
        back={
          dojoId ? { to: `${professorDojoPath(dojoId)}/alumnos`, label: 'Alumnos' } : undefined
        }
      />
      <nav className="actionBar" aria-label="Secciones de la ficha">
        <a className="link" href="#student-profile">Datos del alumno</a>
        <a className="link" href="#student-grade">Grado</a>
        <a className="link" href="#exam-call">Convocatoria</a>
        <a className="link" href="#exam-theory">Evaluación teórica</a>
      </nav>

      <div className="card" id="student-profile">
        <div className="formGrid">
          <div>
            <div className="muted">Correo</div>
            <div style={{ fontWeight: 700, marginTop: 4 }}>{student.email}</div>
          </div>
          <div>
            <div className="muted">Grado actual</div>
            <div style={{ fontWeight: 700, marginTop: 4 }}>
              {currentGradeLabel || 'Sin grado'}
            </div>
          </div>
          {dojoId && studentId ? (
            <StudentRutField
              dojoId={dojoId}
              studentId={studentId}
              rut={student.rut}
              locked={student.rutLocked}
              onSaved={rut => {
                setStudent(prev => (prev ? { ...prev, rut } : prev));
                setLinkNotice(null);
              }}
            />
          ) : null}
        </div>
        <div className="row" style={{ marginTop: 14, gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            className="button secondary"
            type="button"
            onClick={() => void handleSendPasswordLink()}
            disabled={linkSending}
          >
            {linkSending ? 'Enviando…' : 'Enviar enlace de contraseña'}
          </button>
          <span className="muted" style={{ fontSize: 13 }}>
            Le llega un correo para crear o restablecer su contraseña.
          </span>
        </div>
        {linkNotice ? (
          <div className={`alert ${linkNotice.ok ? 'success' : 'error'}`} role="status" style={{ marginTop: 10 }}>
            {linkNotice.text}
          </div>
        ) : null}
      </div>

      {missingGrade ? (
        <div className="alert error">
          Este alumno no tiene grado asignado. Selecciona uno abajo para desbloquear contenidos y métricas.
        </div>
      ) : null}

      <div className="stat-grid stat-grid--two">
        <StatCard
          label="Asistencia"
          value={`${attendancePct ?? 0}%`}
          hint={
            attendanceMeta
              ? `${attendanceMeta.attended}/${attendanceMeta.total} clases`
              : 'Sin datos de asistencia'
          }
          accent="success"
        />
        <StatCard
          label="Contenidos visibles"
          value={visible?.contents?.length ?? 0}
          hint="Según grado actual"
        />
      </div>

      {dojoId && studentId ? (
        <StudentGradeCard dojoId={dojoId} studentId={studentId} refreshKey={gradeVersion} />
      ) : null}

      {dojoId && studentId ? <StudentProfileCard dojoId={dojoId} studentId={studentId} /> : null}

      {dojoId && studentId ? (
        <>
          <StudentAccessCard
            key={`access-${accessVersion}`}
            dojoId={dojoId!}
            studentId={studentId!}
          />
          <GuardiansCard
            onChanged={() => setAccessVersion((v) => v + 1)}
            dojoId={dojoId}
            studentId={studentId}
            studentName={student.name}
          />
        </>
      ) : null}

      {dojoId && studentId ? (
        <StudentBudoCard
          dojoId={dojoId}
          studentId={studentId}
          studentName={student.name}
          onTransferred={toDojoName => {
            window.alert(`${student.name} ahora es alumno de ${toDojoName}.`);
            goBack();
          }}
        />
      ) : null}

      {dojoId && studentId ? <FamilyReportEditor key={`${dojoId}-${studentId}`} dojoId={dojoId} studentId={studentId} /> : null}

      {consents ? (
        <div className="card">
          <div className="dojo-cardHeader">
            <h3 style={{ margin: 0 }}>Autorizaciones</h3>
            <button
              className="button ghost"
              type="button"
              onClick={() => navigate(`/dojos/${dojoId}/consents?student=${studentId}`)}
            >
              Registrar / historial
            </button>
          </div>
          <div className="student-pills">
            {consents.map(c => (
              <span
                key={c.kind}
                className={`pill pill-consent-${c.state}`}
                title={CONSENT_BY_KIND[c.kind]?.title}
              >
                {CONSENT_BY_KIND[c.kind]?.label ?? c.kind}: {CONSENT_STATE_LABEL[c.state]}
              </span>
            ))}
          </div>
        </div>
      ) : null}

      <div className="card" id="student-grade">
        <h3>Editar grado del alumno</h3>
        <p className="muted" style={{ marginTop: 6 }}>
          Cambiar el grado actualiza qué contenidos puede ver el alumno.
        </p>

        <div className="row" style={{ marginTop: 14, flexWrap: 'wrap' }}>
          <select
            className="input"
            style={{ maxWidth: 280 }}
            value={gradeId}
            onChange={e => setGradeId(e.target.value)}
            disabled={!canEditGrade || savingGrade}
          >
            <option value="" disabled>
              Selecciona un grado
            </option>
            {grades.map(g => (
              <option key={g.id} value={g.id}>
                {g.order}. {g.name}
              </option>
            ))}
          </select>

          <button className="button" type="button" onClick={() => void handleSaveGrade()} disabled={!gradeId || savingGrade}>
            {savingGrade ? 'Guardando…' : 'Guardar grado'}
          </button>
        </div>

        {gradeError ? <p className="alert error" style={{ marginTop: 12 }}>{gradeError}</p> : null}
      </div>

      {dojoId && studentId ? <><PickupCard dojoId={dojoId} studentId={studentId}/><LearningGoals dojoId={dojoId} studentId={studentId}/><div id="exam-preparation"><ExamReadiness dojoId={dojoId} studentId={studentId}/></div></> : null}

      <div className="card" id="exam-call">
        <h3>Llamado a examen</h3>
        <p className="muted" style={{ marginTop: 6 }}>
          {examCall?.called
            ? 'El alumno verá en su panel que está convocado a examen.'
            : 'Marca al alumno como convocado. Podrá verlo en su panel de entrenamiento.'}
        </p>

        {examCall?.called ? (
          <p className="exam-callNotice" role="status" style={{ marginTop: 12 }}>
            Convocado a examen
            {examCall.targetGrade ? ` · ${examCall.targetGrade}` : ''}
          </p>
        ) : null}

        <div className="row" style={{ marginTop: 14, flexWrap: 'wrap' }}>
          <button
            className={`button${examCall?.called ? ' secondary' : ''}`}
            type="button"
            onClick={() => void handleToggleExamCall()}
            disabled={examSaving || !gradeId}
          >
            {examSaving
              ? 'Guardando…'
              : examCall?.called
                ? 'Quitar llamado a examen'
                : nextGrade
                  ? `Llamar a examen (${nextGrade.name})`
                  : 'Llamar a examen'}
          </button>
        </div>

        {!gradeId ? (
          <p className="muted" style={{ marginTop: 12 }}>
            Asigna un grado antes de convocar a examen.
          </p>
        ) : null}

        {examError && !examCall?.called ? <p className="alert error" style={{ marginTop: 12 }}>{examError}</p> : null}
      </div>

      {dojoId && studentId ? <div id="exam-theory"><ExamTheoryPanel dojoId={dojoId} studentId={studentId} /></div> : null}
      {examCall?.called ? (
        <div className="card">
          <h3>Resultado de examen</h3>
          <p className="muted" style={{ marginTop: 6 }}>
            La pauta queda en su historial. Si aprueba, se emite un diploma con folio verificable.
          </p>
          <p><Link className="link" to={`/dojos/${dojoId}/exams`}>Abrir lista de examen y guardar borradores sin conexión</Link></p>
          <ExamRubricForm rubric={examCall.rubric} idPrefix="student-rubric" value={rubric} onChange={setRubric} disabled={examSaving} />
          <div className="row" style={{ marginTop: 14, flexWrap: 'wrap' }}>
            <button className="button" type="button" disabled={examSaving} onClick={() => void handleExamResult('PASSED')}>
              Aprobó
            </button>
            <button className="button secondary" type="button" disabled={examSaving} onClick={() => void handleExamResult('FAILED')}>
              No aprobó
            </button>
            <button className="button ghost" type="button" disabled={examSaving} onClick={() => void handleExamResult('DEFERRED')}>
              Aplazó
            </button>
          </div>
          {examError ? <p className="alert error" style={{ marginTop: 12 }}>{examError}</p> : null}
        </div>
      ) : null}

      {(student.gradeHistory?.length || student.examHistory?.length) ? (
        <div className="card">
          <h3>Historial</h3>
          {student.gradeHistory?.length ? (
            <>
              <h4 style={{ marginTop: 14 }}>Grados</h4>
              <ul className="timeline">
                {student.gradeHistory.map(row => (
                  <li key={row.id}>
                    <div className="timeline-title">
                      {row.fromGrade ? `${row.fromGrade} → ${row.toGrade}` : row.toGrade}
                    </div>
                    <div className="muted">
                      {formatDate(row.promotedAt)} · {row.promotedBy}
                      {row.viaExam ? ' · examen' : ''}
                      {row.finalScore != null ? ` · nota ${formatScore(row.finalScore)}` : ''}
                    </div>
                    {row.certificateCode ? (
                      <a className="link" href={`/diploma/${row.certificateCode}`} target="_blank" rel="noopener">
                        Ver diploma
                      </a>
                    ) : null}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {student.examHistory?.length ? (
            <>
              <h4 style={{ marginTop: 14 }}>Exámenes</h4>
              <ul className="timeline">
                {student.examHistory.map(row => (
                  <li key={row.id}>
                    <div className="timeline-title">
                      {examStatusLabel(row.status)}
                      {row.targetGrade ? ` · ${row.targetGrade}` : ''}
                    </div>
                    <div className="muted">
                      {formatDate(row.calledAt)}
                      {row.resolvedBy ? ` · ${row.resolvedBy}` : ` · ${row.calledBy}`}
                      {row.notes ? ` · ${row.notes}` : ''}
                    </div>
                    {row.scores && Object.keys(row.scores).length ? (
                      <div className="examScores">
                        {RUBRIC_PARTS.filter(p => row.scores?.[p.key] != null).map(p => (
                          <span key={p.key} className="pill">
                            {p.label} {formatScore(row.scores![p.key]!)}
                          </span>
                        ))}
                        {row.finalScore != null ? (
                          <span className="pill examScores-final">Final {formatScore(row.finalScore)}</span>
                        ) : null}
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      ) : null}

      {visible?.contents?.length ? (
        <div className="card">
          <h3>Contenidos visibles</h3>
          <ul className="content-list" style={{ marginTop: 12 }}>
            {visible.contents.map(c => (
              <li key={c.id} className="content-item unlocked">
                <div className="content-listItem">
                  <div className="content-listItemMain">
                    <div className="content-listItemTitle">{c.title}</div>
                    <div className="content-listItemMeta">{c.type}</div>
                  </div>
                  <span className="content-typeBadge">{c.type}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

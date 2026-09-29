import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  getAttendanceByClass,
  getAttendanceMetrics,
  getDojoProgressMetrics,
  type AttendanceByClass,
  type AttendanceMetrics,
  type DojoProgressMetric,
} from '../services/professor.service';
import { professorDojoPath } from '../platform/routes';
import { slotTimeLabel, weekdayLabel } from '../platform/schedule';
import PageHeader from '../components/ui/PageHeader';
import StatCard from '../components/ui/StatCard';
import LoadingCard from '../components/ui/LoadingCard';

export default function DojoStats() {
  const { dojoId } = useParams();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [progress, setProgress] = useState<DojoProgressMetric[]>([]);
  const [attendance, setAttendance] = useState<AttendanceMetrics | null>(null);
  const [byClass, setByClass] = useState<AttendanceByClass | null>(null);

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        setLoading(true);
        setError(null);
        const [p, a, c] = await Promise.all([
          getDojoProgressMetrics(dojoId!),
          getAttendanceMetrics(dojoId!),
          getAttendanceByClass(dojoId!).catch(() => null),
        ]);
        if (!mounted) return;
        setProgress(p);
        setAttendance(a);
        setByClass(c);
      } catch {
        if (!mounted) return;
        setError('No se pudieron cargar las estadísticas de la escuela.');
      } finally {
        if (mounted) setLoading(false);
      }
    }

    if (dojoId) void load();
    return () => {
      mounted = false;
    };
  }, [dojoId]);

  const summary = useMemo(() => {
    const students = progress.length;
    const avgProgress = students
      ? Math.round(progress.reduce((acc, s) => acc + (s.percentage ?? 0), 0) / students)
      : 0;
    const totalCompleted = progress.reduce((acc, s) => acc + (s.completed ?? 0), 0);
    const totalItems = progress.reduce((acc, s) => acc + (s.total ?? 0), 0);
    return { students, avgProgress, totalCompleted, totalItems };
  }, [progress]);

  if (loading) {
    return (
      <div className="stack">
        <PageHeader title="Estadísticas de la escuela" subtitle="Resumen de progreso y asistencia." />
        <LoadingCard message="Cargando métricas…" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="stack">
        <PageHeader
          title="Estadísticas de la escuela"
          action={
            <Link className="link" to={dojoId ? professorDojoPath(dojoId) : '/professor'}>
              ← Volver
            </Link>
          }
        />
        <div className="alert error">{error}</div>
      </div>
    );
  }

  return (
    <div className="stack">
      <PageHeader
        title="Estadísticas de la escuela"
        subtitle="Progreso de contenidos y asistencia por alumno."
        action={
          <Link className="link" to={dojoId ? professorDojoPath(dojoId) : '/professor'}>
            ← Volver
          </Link>
        }
      />

      <div className="stat-grid">
        <StatCard label="Alumnos" value={summary.students} />
        <StatCard label="Progreso promedio" value={`${summary.avgProgress}%`} accent="success" />
        <StatCard label="Completados" value={summary.totalCompleted} hint={`de ${summary.totalItems} items`} />
        <StatCard
          label="Asistencia promedio"
          value={`${attendance?.avgAttendancePercentage ?? 0}%`}
          hint={`${attendance?.totalClasses ?? 0} clases registradas`}
        />
        <StatCard
          label="Listos para examen"
          value={progress.filter(s => s.readyForExam && !s.examCalled).length}
        />
        <StatCard
          label="Inactivos"
          value={progress.filter(s => s.inactive).length}
          hint="14 días o más sin asistir"
        />
      </div>

      {byClass && byClass.classes.some(c => c.sessions > 0) ? (
        <div className="card">
          <h3>Asistencia por clase</h3>
          <p className="muted">
            Últimas {byClass.weeks} semanas. Cada barra es una sesión; sirve para ver qué horario se está
            vaciando.
          </p>
          <ul className="classStats">
            {byClass.classes.map(c => {
              const max = Math.max(1, ...c.recent.map(r => r.present));
              return (
                <li key={c.slotId || 'day'}>
                  <div className="classStatsHead">
                    <span>
                      <strong>{c.name}</strong>{' '}
                      <span className="muted">
                        {c.weekday ? `${weekdayLabel(c.weekday)} ${slotTimeLabel(c)}` : ''}
                        {c.archived ? ' · ya no está en el horario' : ''}
                      </span>
                    </span>
                    <span className="muted">
                      {c.sessions ? `${c.avgPresent} por clase · ${c.sessions} sesiones` : 'Sin sesiones'}
                    </span>
                  </div>
                  {c.recent.length ? (
                    <div className="classStatsBars" aria-hidden>
                      {c.recent.map(r => (
                        <span
                          key={r.date}
                          style={{ height: `${Math.round((r.present / max) * 100)}%` }}
                          title={`${r.date.slice(0, 10)} · ${r.present} presentes`}
                        />
                      ))}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      <div className="card">
        <h3>Detalle por alumno</h3>
        <div className="tableWrap">
          <table className="dataTable">
            <thead>
              <tr>
                <th>Alumno</th>
                <th>Grado</th>
                <th>Progreso</th>
                <th>Completado</th>
                <th>Asistencia</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {progress.map(s => {
                const att = attendance?.students?.find(x => x.userId === s.userId);
                return (
                  <tr key={s.userId}>
                    <td>{s.name}</td>
                    <td>{s.grade ?? '—'}</td>
                    <td>{s.percentage ?? 0}%</td>
                    <td>
                      {s.completed ?? 0}/{s.total ?? 0}
                    </td>
                    <td>{att ? `${att.attendancePercentage}%` : `${s.attendancePercentage ?? 0}%`}</td>
                    <td>
                      <span className="student-pills">
                        {s.examCalled ? <span className="pill pill-exam">Convocado</span> : null}
                        {s.readyForExam && !s.examCalled ? (
                          <span className="pill pill-ready">Listo</span>
                        ) : null}
                        {s.inactive ? <span className="pill pill-inactive">Inactivo</span> : null}
                        {!s.examCalled && s.requirementGaps?.length ? (
                          <span className="pill" title={s.requirementGaps.join(' · ')}>
                            {s.requirementGaps[0]}
                          </span>
                        ) : null}
                        {!s.examCalled && !s.readyForExam && !s.inactive && !s.requirementGaps?.length ? '—' : null}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

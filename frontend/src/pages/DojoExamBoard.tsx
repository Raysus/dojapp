import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus';
import { professorDojoPath } from '../platform/routes';
import {
  getExamBoard,
  resolveExamResult,
  type ExamBoardPending,
  type ExamResult,
} from '../services/professor.service';
import EmptyState from '../components/ui/EmptyState';
import LoadingCard from '../components/ui/LoadingCard';
import PageHeader from '../components/ui/PageHeader';
import { IconUser } from '../components/icons';
import ExamRubricForm from '../components/ExamRubricForm';
import { emptyRubric, rubricToEvaluation, type RubricDraft } from '../platform/examRubric';

const RESULT_LABEL: Record<ExamResult, string> = {
  PASSED: 'Aprobó',
  FAILED: 'No aprobó',
  DEFERRED: 'Aplazó',
};

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('es-CL', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export default function DojoExamBoard() {
  const { dojoId } = useParams();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<ExamBoardPending[]>([]);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, RubricDraft>>({});
  const [openId, setOpenId] = useState<string | null>(null);
  const [passed, setPassed] = useState<Array<{ id: string; name: string; grade: string | null; code: string | null }>>([]);

  useEffect(() => {
    let mounted = true;
    async function load() {
      if (!dojoId) return;
      try {
        setLoading(true);
        setError(null);
        const data = await getExamBoard(dojoId);
        if (!mounted) return;
        setPending(data.pending ?? []);
      } catch (e) {
        if (!mounted) return;
        setError(getNetworkErrorMessage(e) ?? 'No se pudo cargar el examen.');
      } finally {
        if (mounted) setLoading(false);
      }
    }
    void load();
    return () => {
      mounted = false;
    };
  }, [dojoId]);

  const resolve = async (row: ExamBoardPending, result: ExamResult) => {
    if (!dojoId) return;
    if (result === 'PASSED' && !window.confirm(`¿Confirmar que ${row.name} aprobó el examen? Se actualizará su grado.`)) {
      return;
    }
    const evaluation = rubricToEvaluation(drafts[row.id] ?? emptyRubric());
    if (!evaluation.ok) {
      setOpenId(row.id);
      setError(evaluation.error);
      return;
    }
    setSavingId(row.studentId);
    setError(null);
    try {
      const saved = (await resolveExamResult(dojoId, row.studentId, result, evaluation)) as {
        certificateCode?: string | null;
        targetGrade?: { name: string } | null;
      };
      setPending(prev => prev.filter(item => item.id !== row.id));
      if (result === 'PASSED') {
        setPassed(prev => [
          { id: row.id, name: row.name, grade: saved?.targetGrade?.name ?? null, code: saved?.certificateCode ?? null },
          ...prev,
        ]);
      }
    } catch (e) {
      setError(getNetworkErrorMessage(e) ?? `No se pudo registrar: ${RESULT_LABEL[result]}.`);
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="stack">
      <PageHeader
        title="Examen"
        subtitle="Pon nota por parte y registra el resultado. El aprobado sube de grado y recibe su diploma."
        action={
          <Link className="link" to={dojoId ? professorDojoPath(dojoId) : '/professor'}>
            ← Volver
          </Link>
        }
      />

      {error ? (
        <div className="alert error" role="alert">
          {error}
        </div>
      ) : null}

      {passed.length ? (
        <div className="card examBoard-passed" role="status">
          <h3>Aprobados hoy</h3>
          <ul className="examBoard-passedList">
            {passed.map(row => (
              <li key={row.id}>
                <span>
                  <strong>{row.name}</strong>
                  {row.grade ? ` · ${row.grade}` : ''}
                </span>
                {row.code ? (
                  <Link className="button small secondary" to={`/diploma/${row.code}`} target="_blank" rel="noopener">
                    Ver diploma
                  </Link>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {loading ? (
        <LoadingCard message="Cargando convocados…" />
      ) : pending.length === 0 ? (
        <EmptyState
          icon={<IconUser />}
          title="Nadie convocado"
          description="Cuando llames a un alumno a examen desde su ficha, aparecerá aquí para registrar el resultado."
        />
      ) : (
        <div className="card">
          <h3>Convocados ({pending.length})</h3>
          <ul className="content-list" style={{ marginTop: 12 }}>
            {pending.map(row => (
              <li key={row.id} className="examBoard-row">
                <div className="content-listItem">
                  <div className="content-listItemMain">
                    <div className="content-listItemTitle">{row.name}</div>
                    <div className="content-listItemMeta">
                      {row.currentGrade?.name ?? 'Sin grado'}
                      {row.targetGrade ? ` → ${row.targetGrade.name}` : ''}
                      {` · convocado ${formatDate(row.calledAt)}`}
                    </div>
                    {row.notes ? <p className="muted" style={{ marginTop: 6 }}>{row.notes}</p> : null}
                  </div>
                  <button
                    className="button small ghost"
                    type="button"
                    aria-expanded={openId === row.id}
                    onClick={() => setOpenId(prev => (prev === row.id ? null : row.id))}
                  >
                    {openId === row.id ? 'Ocultar pauta' : 'Pauta'}
                  </button>
                </div>
                {openId === row.id ? (
                  <ExamRubricForm
                    idPrefix={`rubric-${row.id}`}
                    value={drafts[row.id] ?? emptyRubric()}
                    disabled={savingId === row.studentId}
                    onChange={next => setDrafts(prev => ({ ...prev, [row.id]: next }))}
                  />
                ) : null}
                <div className="examBoard-actions">
                  <button
                    className="button"
                    type="button"
                    disabled={savingId === row.studentId}
                    onClick={() => void resolve(row, 'PASSED')}
                  >
                    Aprobó
                  </button>
                  <button
                    className="button secondary"
                    type="button"
                    disabled={savingId === row.studentId}
                    onClick={() => void resolve(row, 'FAILED')}
                  >
                    No aprobó
                  </button>
                  <button
                    className="button ghost"
                    type="button"
                    disabled={savingId === row.studentId}
                    onClick={() => void resolve(row, 'DEFERRED')}
                  >
                    Aplazó
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

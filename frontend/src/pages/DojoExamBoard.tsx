import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
import { schoolBack } from "../platform/routes";
import {
  getExamBoard,
  resolveExamResult,
  type ExamBoardPending,
  type ExamResult,
} from "../services/professor.service";
import { refreshOperationSchools } from "../services/operationSchools.service";
import { getMyDojos } from "../services/dojos.service";
import { getStudentsByDojo, type DojoStudentListItem } from "../services/students.service";
import {
  currentOperationActor,
  operationToken,
} from "../services/operationSession";
import { prepareExamShell } from "../platform/offlineShell";
import { writeOperation } from "../platform/operationsStorage";
import {
  examBoardKey,
  listExamDrafts,
  loadPreparedExam,
  removeExamDraft,
  saveExamDraft,
  type ExamDraft,
} from "../platform/examOffline";
import {
  emptyRubric,
  meetsRubric,
  rubricToEvaluation,
  type RubricDraft,
} from "../platform/examRubric";
import { apiErrorMessage } from "../utils/apiError";
import EmptyState from "../components/ui/EmptyState";
import LoadingCard from "../components/ui/LoadingCard";
import PageHeader from "../components/ui/PageHeader";
import { IconUser } from "../components/icons";
import ExamRubricForm from "../components/ExamRubricForm";
import ExamRubricSettings from "../components/ExamRubricSettings";
import { ExamTheorySettingsPanel } from "../components/ExamTheorySettings";
const LABEL: Record<ExamResult, string> = {
  PASSED: "Aprobó",
  FAILED: "No aprobó",
  DEFERRED: "Aplazó",
};

export default function DojoExamBoard() {
  const { dojoId } = useParams();
  const { user } = useAuth();
  if (!dojoId || !user) return null;
  return (
    <ExamBoard
      key={`${user.sub}:${dojoId}`}
      dojoId={dojoId}
      actorId={user.sub}
    />
  );
}
function ExamBoard({ dojoId, actorId }: { dojoId: string; actorId: string }) {
  const online = useNetworkStatus();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [storageError, setStorageError] = useState(false);
  const [pending, setPending] = useState<ExamBoardPending[]>([]);
  const [drafts, setDrafts] = useState<Record<string, ExamDraft>>({});
  const records = useRef<Record<string, ExamDraft>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [preparedAt, setPreparedAt] = useState<string | null>(null);
  const [fresh, setFresh] = useState(false);
  const [professor, setProfessor] = useState(false);
  const [candidates, setCandidates] = useState<DojoStudentListItem[] | null>(null);
  const [candidate, setCandidate] = useState('');
  const [candidateLoading, setCandidateLoading] = useState(false);
  const [passed, setPassed] = useState<
    Array<{ id: string; name: string; code: string | null }>
  >([]);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const active = () => mounted.current && currentOperationActor() === actorId;
  const refresh = async () => {
    const data = await getExamBoard(dojoId);
    if (active()) {
      setPending(data.pending);
      setFresh(true);
    }
    return data.pending;
  };
  useEffect(() => {
    let alive = true;
    void (async () => {
      setLoading(true);
      setFresh(false);
      setError(null);
      try {
        const [local, cache] = await Promise.all([
          listExamDrafts(actorId, dojoId),
          loadPreparedExam(actorId, dojoId),
        ]);
        if (!alive) return;
        setStorageError(false);
        records.current = Object.fromEntries(local.map((d) => [d.row.id, d]));
        setDrafts(records.current);
        setPreparedAt(cache?.savedAt ?? null);
        if (online) {
          try {
            const data = await getExamBoard(dojoId);
            if (alive) {
              setPending(data.pending);
              setFresh(true);
            }
          } catch (e) {
            if (apiErrorMessage(e)) throw e;
            if (alive) {
              setPending(cache?.pending ?? []);
              setError(
                "No se pudo actualizar la lista. Se muestra la copia local; los permisos se comprobarán al confirmar.",
              );
            }
          }
          void getMyDojos()
            .then((schools: Array<{ id: string; myRole?: string }>) => {
              if (alive)
                setProfessor(
                  schools.some(
                    (s) => s.id === dojoId && s.myRole === "PROFESSOR",
                  ),
                );
            })
            .catch(() => undefined);
        } else setPending(cache?.pending ?? []);
      } catch (e) {
        if (alive)
          setError(
            apiErrorMessage(e) ??
              "No se pudieron leer los exámenes. Recarga antes de editar.",
          );
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [actorId, dojoId, online]);
  const persist = async (
    row: ExamBoardPending,
    value: RubricDraft,
    result?: ExamResult,
  ) => {
    const previous = records.current[row.id];
    const next: ExamDraft = {
      actorId,
      dojoId,
      row: previous?.row ?? { ...row, email: "" },
      draft: value,
      result,
      requestId: crypto.randomUUID(),
      savedAt: new Date().toISOString(),
    };
    records.current = { ...records.current, [row.id]: next };
    setDrafts(records.current);
    try {
      await saveExamDraft(next, previous?.requestId);
      return next;
    } catch (e) {
      setStorageError(true);
      setError(
        e instanceof Error
          ? e.message
          : "No se pudo guardar. Recarga antes de continuar.",
      );
      throw e;
    }
  };
  const edit = (row: ExamBoardPending, value: RubricDraft) => {
    setMessage("");
    void persist(row, value)
      .then(() => {
        if (active()) setMessage("Borrador guardado en este dispositivo.");
      })
      .catch(() => undefined);
  };
  const resolve = async (row: ExamBoardPending, result: ExamResult) => {
    if (busy || storageError) return;
    setError(null);
    setMessage("");
    setBusy(row.id);
    try {
      const existing = records.current[row.id];
      const value = existing?.draft ?? emptyRubric();
      const evaluation = rubricToEvaluation(value);
      if (!evaluation.ok) throw new Error(evaluation.error);
      const source = existing?.row ?? row;
      if (
        result === "PASSED" &&
        source.rubric &&
        !meetsRubric(value, source.rubric)
      )
        throw new Error(
          "Completa los criterios y revisa los mínimos de la pauta antes de aprobar.",
        );
      const savedDraft =
        existing?.result === result
          ? existing
          : await persist(row, value, result);
      if (!online) {
        setMessage(
          "Resultado guardado como borrador. Con conexión deberás revisarlo y confirmar el envío; todavía no cambia el grado.",
        );
        return;
      }
      if (
        !window.confirm(
          `¿Confirmar «${LABEL[result]}» para ${row.name}?${result === "PASSED" ? " Se actualizará su grado y diploma." : ""}`,
        )
      )
        return;
      const token = await operationToken(actorId);
      const saved = await resolveExamResult(
        dojoId,
        row.studentId,
        result,
        {
          ...evaluation,
          callId: savedDraft.row.id,
          expectedUpdatedAt: savedDraft.row.updatedAt,
          requestId: savedDraft.requestId,
        },
        token,
      );
      const removed = await removeExamDraft(savedDraft);
      if (!removed)
        throw new Error(
          "Resultado recibido, pero otra pestaña editó el borrador. Recarga y revisa antes de descartarlo.",
        );
      if (!active()) return;
      const next = { ...records.current };
      delete next[row.id];
      records.current = next;
      setDrafts(next);
      setPending((prev) => prev.filter((item) => item.id !== row.id));
      // Keep the downloaded list from offering an already received result offline.
      const cache = await loadPreparedExam(actorId, dojoId);
      if (cache)
        await writeOperation(examBoardKey(actorId, dojoId), {
          ...cache,
          pending: cache.pending.filter((item) => item.id !== row.id),
        });
      if (result === "PASSED")
        setPassed((prev) => [
          { id: row.id, name: row.name, code: saved.certificateCode ?? null },
          ...prev,
        ]);
      setMessage("Resultado recibido por la escuela.");
    } catch (e) {
      if (active())
        setError(
          apiErrorMessage(e) ??
            (e instanceof Error
              ? e.message
              : "No se pudo confirmar. El borrador sigue guardado."),
        );
    } finally {
      if (active()) setBusy(null);
    }
  };
  const rows = [
    ...pending,
    ...Object.values(drafts)
      .filter((d) => !pending.some((p) => p.id === d.row.id))
      .map((d) => d.row),
  ];
  return (
    <div className="stack">
      <PageHeader
        title="Examen"
        subtitle="Evalúa por criterio, guarda borradores y confirma los resultados con conexión."
        back={schoolBack(dojoId)}
      />
      <section className="card stack">
        <h2>Convocar a examen</h2>
        {candidates ? <>
          <label>Alumno<select className="input" value={candidate} onChange={event => setCandidate(event.target.value)}>
            <option value="">Selecciona un alumno</option>
            {candidates.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
          </select></label>
          {candidate && <Link className="button" to={`/dojos/${dojoId}/students/${candidate}#exam-call`}>Abrir convocatoria del alumno</Link>}
        </> : <button className="button secondary" type="button" disabled={!online || candidateLoading} onClick={() => {
          setCandidateLoading(true);
          void getStudentsByDojo(dojoId).then(setCandidates)
            .catch(err => setError(apiErrorMessage(err) ?? 'No se pudo cargar la lista de alumnos.'))
            .finally(() => setCandidateLoading(false));
        }}>{candidateLoading ? 'Cargando alumnos…' : 'Elegir alumno para convocar'}</button>}
      </section>
      {error ? (
        <div className="alert error" role="alert">
          {error}
        </div>
      ) : null}
      {message ? <p role="status">{message}</p> : null}
      {storageError ? <button className="button secondary" type="button" onClick={() => window.location.reload()}>Recargar borradores antes de continuar</button> : null}
      <section className="card stack">
        <h3>Exámenes sin conexión</h3>
        <p>
          Descarga esta lista y sus pautas antes de la jornada. Las notas se
          guardan en este dispositivo y cuenta. Aprobar, actualizar grados y
          emitir diplomas requiere conexión y confirmación.
        </p>
        <p className="muted">
          {preparedAt
            ? `Última descarga: ${new Date(preparedAt).toLocaleString("es-CL")}`
            : "Esta lista aún no está preparada para abrir sin conexión."}{" "}
          · {Object.keys(drafts).length} borradores
        </p>
        <button
          type="button"
          className="button secondary"
          disabled={!online || !!busy || loading}
          onClick={() => {
            setBusy("prepare");
            setError(null);
            void (async () => {
              const latest = await refresh();
              await refreshOperationSchools(actorId);
              await prepareExamShell(dojoId);
              const savedAt = new Date().toISOString();
              await writeOperation(examBoardKey(actorId, dojoId), {
                dojoId,
                savedAt,
                pending: latest.map((r) => ({
                  ...r,
                  email: "",
                })),
              });
              if (active()) {
                setPreparedAt(savedAt);
                setMessage(
                  "Lista y pautas descargadas. Los borradores existentes se conservaron.",
                );
              }
            })()
              .catch((e) => {
                if (active())
                  setError(apiErrorMessage(e) ?? (e as Error).message);
              })
              .finally(() => {
                if (active()) setBusy(null);
              });
          }}
        >
          Preparar lista y pautas
        </button>
      </section>
      {professor && online ? <ExamRubricSettings dojoId={dojoId} /> : null}
      {professor && online ? <ExamTheorySettingsPanel key={dojoId} dojoId={dojoId} canEdit /> : null}
      {passed.length ? (
        <div className="card">
          <h3>Aprobados recibidos en esta sesión</h3>
          <ul>
            {passed.map((p) => (
              <li key={p.id}>
                {p.name}{" "}
                {p.code ? (
                  <Link
                    to={`/diploma/${p.code}`}
                    target="_blank"
                    rel="noopener"
                  >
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
      ) : !rows.length ? (
        <EmptyState
          icon={<IconUser />}
          title={online ? "Nadie convocado" : "Sin lista descargada"}
          description={
            online
              ? "Convoca alumnos desde su ficha para registrar su evaluación."
              : "Prepara la lista con conexión antes de la jornada."
          }
        />
      ) : (
        <section className="card">
          <h3>Convocados y borradores ({rows.length})</h3>
          <ul className="content-list">
            {rows.map((row) => {
              const local = drafts[row.id];
              const current = pending.find((p) => p.id === row.id);
              const changed =
                !!local &&
                fresh &&
                (!current || current.updatedAt !== local.row.updatedAt);
              const source = local?.row ?? row;
              return (
                <li key={row.id} className="examBoard-row">
                  <div className="content-listItem">
                    <div>
                      <strong>{row.name}</strong>
                      <p><Link to={`/dojos/${dojoId}/students/${row.studentId}#exam-preparation`}>Ver preparación y ficha del alumno</Link></p>
                      {row.theory?.required ? <p>
                        Teoría: {row.theory.passed ? "aprobada" : "pendiente de aprobación"}
                        {!online ? " (según la última descarga)" : ""}.{" "}
                        <Link to={`/dojos/${dojoId}/students/${row.studentId}#exam-theory`}>Revisar evaluación</Link>
                      </p> : null}
                      <p className="muted">
                        {row.currentGrade?.name ?? "Sin grado"} →{" "}
                        {row.targetGrade?.name ?? "Siguiente grado"} ·{" "}
                        {source.rubric?.title ?? "Pauta básica"}
                      </p>
                      {local ? (
                        <p>
                          Borrador local
                          {local.result ? ` · ${LABEL[local.result]}` : ""} ·{" "}
                          {new Date(local.savedAt).toLocaleString("es-CL")}
                        </p>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      className="button small ghost"
                      aria-expanded={openId === row.id}
                      onClick={() =>
                        setOpenId(openId === row.id ? null : row.id)
                      }
                    >
                      Pauta
                    </button>
                  </div>
                  {changed ? (
                    <div className="alert error">
                      <p>
                        La convocatoria cambió o ya fue resuelta. Conservamos
                        tus notas. Revisa la lista actual antes de confirmar.
                      </p>
                      {current ? (
                        <button
                          type="button"
                          className="button secondary"
                          disabled={!!busy}
                          onClick={() => {
                            if (
                              !window.confirm(
                                "¿Aplicar tus notas a la convocatoria actual? Revisa su pauta antes de confirmar el resultado.",
                              )
                            )
                              return;
                            const next = {
                              ...local!,
                              row: { ...current, email: "" },
                              result: undefined,
                              requestId: crypto.randomUUID(),
                              savedAt: new Date().toISOString(),
                            };
                            void saveExamDraft(next, local!.requestId)
                              .then(() => {
                                records.current = {
                                  ...records.current,
                                  [row.id]: next,
                                };
                                setDrafts(records.current);
                              })
                              .catch((e) => setError((e as Error).message));
                          }}
                        >
                          Revisar con convocatoria actual
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                  {openId === row.id ? (
                    <ExamRubricForm
                      idPrefix={`rubric-${row.id}`}
                      value={local?.draft ?? emptyRubric()}
                      rubric={source.rubric}
                      disabled={!!busy || changed || storageError}
                      onChange={(v) => edit(row, v)}
                    />
                  ) : null}
                  <div className="examBoard-actions">
                    {(["PASSED", "FAILED", "DEFERRED"] as ExamResult[]).map(
                      (result) => (
                        <button
                          type="button"
                          className={`button${result === "PASSED" ? "" : " secondary"}`}
                          key={result}
                          disabled={
                            !!busy || storageError || (changed && local?.result !== result)
                          }
                          onClick={() => void resolve(row, result)}
                        >
                          {online ? LABEL[result] : `Guardar: ${LABEL[result]}`}
                        </button>
                      ),
                    )}
                    {local ? (
                      <button
                        type="button"
                        className="button ghost"
                        disabled={!!busy}
                        onClick={() => {
                          if (
                            !window.confirm(
                              "¿Eliminar este borrador local? No cambia ningún resultado recibido por la escuela.",
                            )
                          )
                            return;
                          void removeExamDraft(local)
                            .then((removed) => {
                              if (!removed)
                                throw new Error(
                                  "El borrador cambió en otra pestaña. Recarga para revisarlo.",
                                );
                              const next = { ...records.current };
                              delete next[row.id];
                              records.current = next;
                              setDrafts(next);
                            })
                            .catch(() =>
                              setError("No se pudo eliminar el borrador."),
                            );
                        }}
                      >
                        Descartar borrador
                      </button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

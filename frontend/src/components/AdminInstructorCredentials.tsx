import { useSelectionReset } from '../hooks/useSelectionReset';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthContext';
import {
  getInstructorDocumentForReview,
  listInstructorCredentials,
  reviewInstructorCredentials,
  type AdminInstructorCredential,
  type InstructorCredentialStatus,
} from '../services/users.service';
import { apiErrorMessage } from '../utils/apiError';
import '../styles/instructor-credentials.css';

const statuses: Record<InstructorCredentialStatus, string> = {
  DECLARED: 'Sin comprobante',
  PENDING: 'Pendiente de revisión',
  VERIFIED: 'Grado verificado',
  REUPLOAD: 'Requiere corrección',
};

function failure(error: unknown, fallback: string) {
  if (!navigator.onLine) return 'Sin conexión. Conéctate a internet para revisar las acreditaciones.';
  return apiErrorMessage(error) ?? fallback;
}

function ReviewQueue() {
  const { user } = useAuth();
  const [status, setStatus] = useState<InstructorCredentialStatus | ''>('PENDING');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [total, setTotal] = useState(0);
  const [items, setItems] = useState<AdminInstructorCredential[]>([]);
  const [selected, setSelected] = useState<AdminInstructorCredential | null>(null);
  const [decision, setDecision] = useState<'VERIFIED' | 'REUPLOAD'>('VERIFIED');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<'review' | 'download' | null>(null);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const reviewPanel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!selected) return;
    reviewPanel.current?.scrollIntoView?.({
      block: 'start',
      behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ? 'auto' : 'smooth',
    });
  }, [selected]);

  useSelectionReset([status, page, revision], () => {
    setLoading(true);
    setError(null);
    setSelected(null);
  });
  useEffect(() => {
    let active = true;

    void Promise.resolve().then(() => listInstructorCredentials({ status: status || undefined, page })).then(result => {
      if (!active) return;
      setItems(result.items);
      setTotal(result.total);
      setPageSize(result.pageSize);
    }).catch(reason => {
      if (active) {
        setItems([]);
        setTotal(0);
        setError(failure(reason, 'No se pudieron cargar las acreditaciones.'));
      }
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [status, page, revision]);

  function select(item: AdminInstructorCredential) {
    setSelected(item);
    setDecision(item.document ? 'VERIFIED' : 'REUPLOAD');
    setNote('');
    setError(null);
    setSuccess(null);
  }

  async function download() {
    if (busy || !selected?.document) return;
    setBusy('download');
    setError(null);
    try {
      const blob = await getInstructorDocumentForReview(selected.user.id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = selected.document.name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (reason) {
      setError(failure(reason, 'No se pudo descargar el comprobante privado.'));
    } finally { setBusy(null); }
  }

  async function review(event: FormEvent) {
    event.preventDefault();
    if (!selected || busy || selected.user.id === user?.sub) return;
    if (note.trim().length < 3) {
      setError('Escribe una observación de al menos 3 caracteres para registrar el resultado.');
      return;
    }
    setBusy('review');
    setError(null);
    setSuccess(null);
    try {
      await reviewInstructorCredentials(selected.user.id, {
        expectedVersion: selected.version,
        status: decision,
        note: note.trim(),
      });
      setSuccess(decision === 'VERIFIED'
        ? 'Revisión registrada. El grado figura como verificado.'
        : 'Solicitud de corrección registrada. El profesor puede consultar las observaciones en su cuenta.');
      setRevision(value => value + 1);
    } catch (reason) {
      setError(failure(reason, 'No se pudo registrar la revisión. Actualiza la lista si los antecedentes cambiaron.'));
    } finally { setBusy(null); }
  }

  const reviewable = selected && (selected.status === 'PENDING' || selected.status === 'REUPLOAD');

  return (
    <div className="stack instructorCredentials-adminBody">
      <p className="muted">Revisa el grado declarado y el comprobante privado antes de registrar una decisión. La acreditación no modifica los permisos ni el grado de los alumnos.</p>
      <div className="instructorCredentials-toolbar">
        <label className="fieldLabel">
          Estado de acreditación
          <select className="input" value={status} disabled={!!busy} onChange={event => {
            setStatus(event.target.value as InstructorCredentialStatus | '');
            setPage(1);
          }}>
            <option value="">Todos los estados</option>
            {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <button className="button secondary" type="button" disabled={loading || !!busy} onClick={() => setRevision(value => value + 1)}>Actualizar lista</button>
      </div>
      {error ? <div className="alert error" role="alert">{error}</div> : null}
      {success ? <div className="alert success" role="status">{success}</div> : null}
      {loading ? <p className="muted" role="status">Cargando acreditaciones…</p> : items.length ? (
        <>
          <p className="muted">{total} {total === 1 ? 'acreditación registrada' : 'acreditaciones registradas'} con el filtro seleccionado.</p>
          <ul className="instructorCredentials-list">
            {items.map(item => (
              <li key={item.user.id}>
                <div className="instructorCredentials-listSummary">
                  <strong>{item.user.name}</strong>
                  <span>{item.grade}{item.discipline ? ` · ${item.discipline}` : ''}</span>
                  <span className={`instructorCredentials-status is-${item.status.toLowerCase()}`}>{statuses[item.status]}</span>
                </div>
                <button className="button secondary" type="button" disabled={!!busy} aria-expanded={selected?.user.id === item.user.id}
                  onClick={() => select(item)}>Ver antecedentes</button>
              </li>
            ))}
          </ul>
          {total > pageSize ? <div className="instructorCredentials-actions">
            <button className="button secondary" type="button" disabled={page <= 1 || !!busy} onClick={() => setPage(value => value - 1)}>Anterior</button>
            <span className="muted">Página {page} de {Math.ceil(total / pageSize)}</span>
            <button className="button secondary" type="button" disabled={page * pageSize >= total || !!busy} onClick={() => setPage(value => value + 1)}>Siguiente</button>
          </div> : null}
        </>
      ) : !error ? <p className="muted">No hay acreditaciones con el estado seleccionado.</p> : null}
      {selected ? (
        <div ref={reviewPanel} className="instructorCredentials-review stack">
          <div className="instructorCredentials-heading">
            <h3>Antecedentes de {selected.user.name}</h3>
            <button className="button ghost small" type="button" disabled={!!busy} onClick={() => setSelected(null)}>Cerrar detalle</button>
          </div>
          <dl className="instructorCredentials-facts">
            <div><dt>Correo electrónico</dt><dd>{selected.user.email}</dd></div>
            <div><dt>Grado declarado</dt><dd>{selected.grade}</dd></div>
            <div><dt>Arte marcial o estilo</dt><dd>{selected.discipline || 'No informado'}</dd></div>
            <div><dt>Entidad que otorga el grado</dt><dd>{selected.awardingBody || 'No informada'}</dd></div>
            <div><dt>Estado</dt><dd>{statuses[selected.status]}</dd></div>
            <div><dt>Última actualización</dt><dd>{new Date(selected.updatedAt).toLocaleString('es-CL')}</dd></div>
          </dl>
          {selected.document ? <>
            <p className="instructorCredentials-fileName">{selected.document.name}</p>
            <button className="button secondary" type="button" disabled={!!busy} onClick={() => void download()}>
              {busy === 'download' ? 'Descargando…' : 'Descargar comprobante privado'}
            </button>
          </> : <p className="muted">No hay un comprobante adjunto.</p>}
          {selected.reviewNote ? <div><strong>Observaciones de la última revisión</strong><p>{selected.reviewNote}</p></div> : null}
          {selected.user.id === user?.sub ? <p className="muted">La cuenta que registra el grado no puede verificar sus propios antecedentes.</p>
            : reviewable ? (
              <form className="form" onSubmit={event => void review(event)}>
                <label className="fieldLabel">
                  Resultado de la revisión
                  <select className="input" value={decision} disabled={!!busy} onChange={event => setDecision(event.target.value as typeof decision)}>
                    <option value="VERIFIED" disabled={!selected.document}>Verificar grado</option>
                    <option value="REUPLOAD">Solicitar corrección</option>
                  </select>
                </label>
                <label className="fieldLabel">
                  Observaciones para el profesor
                  <textarea className="input" value={note} onChange={event => setNote(event.target.value)} rows={3}
                    required minLength={3} maxLength={1000} disabled={!!busy} />
                </label>
                <button className="button" type="submit" disabled={!!busy || (decision === 'VERIFIED' && !selected.document)}>
                  {busy === 'review' ? 'Registrando…' : 'Registrar revisión'}
                </button>
              </form>
            ) : <p className="muted">{selected.status === 'VERIFIED'
              ? 'Revisión finalizada. Una modificación del grado o del comprobante iniciará una nueva revisión.'
              : 'La revisión se habilitará cuando el profesor adjunte un comprobante.'}</p>}
        </div>
      ) : null}
    </div>
  );
}

export default function AdminInstructorCredentials() {
  const [expanded, setExpanded] = useState(false);
  return (
    <section className="card instructorCredentials">
      <details onToggle={event => setExpanded(event.currentTarget.open)}>
        <summary className="instructorCredentials-adminSummary">Acreditaciones de profesores</summary>
        {expanded ? <ReviewQueue /> : null}
      </details>
    </section>
  );
}

import { useSelectionReset } from '../hooks/useSelectionReset';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  getMyInstructorCredentials,
  getMyInstructorDocument,
  removeMyInstructorDocument,
  updateMyInstructorCredentials,
  uploadMyInstructorDocument,
  type InstructorCredential,
  type InstructorCredentialStatus,
} from '../services/users.service';
import { apiErrorMessage } from '../utils/apiError';
import '../styles/instructor-credentials.css';

const MAX_DOCUMENT_SIZE = 3 * 1024 * 1024;
const DOCUMENT_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png']);
const statusLabels: Record<InstructorCredentialStatus, string> = {
  DECLARED: 'Sin comprobante',
  PENDING: 'Pendiente de revisión',
  VERIFIED: 'Grado verificado',
  REUPLOAD: 'Requiere corrección',
};

function failure(error: unknown, fallback: string) {
  if (!navigator.onLine) return 'Sin conexión. Conéctate a internet para gestionar la acreditación.';
  return apiErrorMessage(error) ?? fallback;
}

function downloadDocument(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function InstructorCredentialsCard() {
  const [credential, setCredential] = useState<InstructorCredential | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [revision, setRevision] = useState(0);
  const [grade, setGrade] = useState('');
  const [discipline, setDiscipline] = useState('');
  const [awardingBody, setAwardingBody] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState<'data' | 'upload' | 'download' | 'remove' | null>(null);
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useSelectionReset([revision], () => {
    setLoading(true);
    setError(null);
  });
  useEffect(() => {
    let active = true;

    void Promise.resolve().then(() => getMyInstructorCredentials()).then(result => {
      if (!active) return;
      setCredential(result.credential);
      setCanManage(result.canManage);
      setGrade(result.credential?.grade ?? '');
      setDiscipline(result.credential?.discipline ?? '');
      setAwardingBody(result.credential?.awardingBody ?? '');
      setLoaded(true);
      setFile(null);
      if (fileInput.current) fileInput.current.value = '';
    }).catch(reason => {
      if (active) setError(failure(reason, 'No se pudieron cargar los antecedentes profesionales.'));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [revision]);

  const changed = grade.trim() !== (credential?.grade ?? '') ||
    discipline.trim() !== (credential?.discipline ?? '') ||
    awardingBody.trim() !== (credential?.awardingBody ?? '');

  async function saveData(event: FormEvent) {
    event.preventDefault();
    if (busy || !canManage) return;
    setBusy('data');
    setError(null);
    setSuccess(null);
    try {
      const result = await updateMyInstructorCredentials({
        grade: grade.trim(), discipline: discipline.trim(), awardingBody: awardingBody.trim(),
        expectedVersion: credential?.version ?? null,
      });
      setCredential(result.credential);
      setGrade(result.credential?.grade ?? '');
      setDiscipline(result.credential?.discipline ?? '');
      setAwardingBody(result.credential?.awardingBody ?? '');
      const savedStatus = result.credential?.status;
      setSuccess(savedStatus === 'VERIFIED'
        ? 'Antecedentes guardados. El grado mantiene su verificación.'
        : savedStatus === 'PENDING'
          ? 'Antecedentes guardados. El comprobante está pendiente de revisión.'
          : savedStatus === 'REUPLOAD'
            ? 'Antecedentes guardados. Revisa las observaciones y adjunta el comprobante corregido.'
            : 'Antecedentes guardados. Adjunta el comprobante para solicitar la revisión del grado.');
    } catch (reason) {
      setError(failure(reason, 'No se pudieron guardar los antecedentes profesionales.'));
    } finally { setBusy(null); }
  }

  async function upload(event: FormEvent) {
    event.preventDefault();
    if (busy || !file || !credential || changed) return;
    if (!DOCUMENT_TYPES.has(file.type) || file.size === 0 || file.size > MAX_DOCUMENT_SIZE) {
      setError('Selecciona un PDF, JPG o PNG de hasta 3 MB. El archivo no puede estar vacío.');
      return;
    }
    setBusy('upload');
    setError(null);
    setSuccess(null);
    try {
      const result = await uploadMyInstructorDocument(file, credential.version);
      setCredential(result.credential);
      setFile(null);
      if (fileInput.current) fileInput.current.value = '';
      setSuccess('Comprobante enviado. El grado quedará pendiente hasta que se complete la revisión.');
    } catch (reason) {
      setError(failure(reason, 'No se pudo adjuntar el comprobante.'));
    } finally { setBusy(null); }
  }

  async function download() {
    if (busy || !credential?.document) return;
    setBusy('download');
    setError(null);
    try {
      downloadDocument(await getMyInstructorDocument(), credential.document.name);
    } catch (reason) {
      setError(failure(reason, 'No se pudo descargar el comprobante.'));
    } finally { setBusy(null); }
  }

  async function remove() {
    if (busy || !credential?.document) return;
    setBusy('remove');
    setError(null);
    setSuccess(null);
    try {
      const result = await removeMyInstructorDocument(credential.version);
      setCredential(result.credential);
      setConfirmRemoval(false);
      setSuccess('Comprobante retirado. Para acreditar el grado, adjunta un nuevo documento.');
    } catch (reason) {
      setError(failure(reason, 'No se pudo retirar el comprobante.'));
    } finally { setBusy(null); }
  }

  return (
    <section className="card stack instructorCredentials" aria-labelledby="instructor-credentials-title">
      <div className="instructorCredentials-heading">
        <h2 id="instructor-credentials-title">Antecedentes profesionales</h2>
        {loaded && !loading ? (
          <span className={`instructorCredentials-status is-${credential?.status.toLowerCase() ?? 'empty'}`}>
            {credential ? statusLabels[credential.status] : 'Sin registrar'}
          </span>
        ) : null}
      </div>
      <p className="muted">
        Registra tu grado y adjunta un certificado o una imagen que lo acredite. El comprobante es privado:
        solo tú y la administración de Dojirapp pueden consultarlo. La carga del archivo no valida el grado automáticamente.
      </p>
      {loading ? <p className="muted" role="status">Cargando antecedentes profesionales…</p> : null}
      {error ? <div className="alert error" role="alert">{error}</div> : null}
      {success ? <div className="alert success" role="status">{success}</div> : null}
      {!loading && (!loaded || error) ? (
        <button className="button secondary" type="button" disabled={!!busy} onClick={() => setRevision(value => value + 1)}>
          Actualizar antecedentes
        </button>
      ) : null}
      {!loading && loaded && !canManage ? <p className="muted">Esta cuenta no tiene un rol docente activo.</p> : null}
      {!loading && loaded && canManage ? (
        <>
          {credential?.reviewNote ? (
            <div className="instructorCredentials-review">
              <strong>Resultado de la revisión</strong>
              <p>{credential.reviewNote}</p>
              {credential.reviewedAt ? <small className="muted">Revisado el {new Date(credential.reviewedAt).toLocaleDateString('es-CL')}</small> : null}
            </div>
          ) : null}
          <form className="form" onSubmit={event => void saveData(event)}>
            <div className="formGrid">
              <label className="fieldLabel">
                Grado del profesor
                <input className="input" value={grade} onChange={event => setGrade(event.target.value)}
                  placeholder="Ej. 3.er dan" required minLength={2} maxLength={80} disabled={!!busy} />
              </label>
              <label className="fieldLabel">
                Arte marcial o estilo (opcional)
                <input className="input" value={discipline} onChange={event => setDiscipline(event.target.value)}
                  placeholder="Ej. Karate Shotokan" maxLength={100} disabled={!!busy} />
              </label>
              <label className="fieldLabel">
                Entidad que otorga el grado (opcional)
                <input className="input" value={awardingBody} onChange={event => setAwardingBody(event.target.value)}
                  maxLength={160} disabled={!!busy} />
              </label>
            </div>
            {credential?.document && changed ? <p className="muted">Modificar los antecedentes reinicia la revisión del comprobante adjunto.</p> : null}
            <button className="button" type="submit" disabled={!!busy || !changed}>
              {busy === 'data' ? 'Guardando…' : 'Guardar antecedentes'}
            </button>
          </form>
          <div className="instructorCredentials-document">
            <h3>Comprobante del grado</h3>
            {credential?.document ? (
              <>
                <p className="instructorCredentials-fileName">{credential.document.name}</p>
                <p className="muted instructorCredentials-fileMeta">
                  {(credential.document.size / 1024).toLocaleString('es-CL', { maximumFractionDigits: 0 })} KB
                  {' · '}Adjuntado el {new Date(credential.document.uploadedAt).toLocaleDateString('es-CL')}
                </p>
                <div className="instructorCredentials-actions">
                  <button className="button secondary" type="button" disabled={!!busy} onClick={() => void download()}>
                    {busy === 'download' ? 'Descargando…' : 'Descargar comprobante'}
                  </button>
                  <button className="button ghost" type="button" disabled={!!busy || changed} onClick={() => setConfirmRemoval(true)}>
                    Retirar comprobante
                  </button>
                </div>
                {confirmRemoval ? (
                  <div className="instructorCredentials-review">
                    <p>El archivo se eliminará y se retirará cualquier verificación asociada. Puedes adjuntar un nuevo comprobante después.</p>
                    <div className="instructorCredentials-actions">
                      <button className="button" type="button" disabled={!!busy} onClick={() => void remove()}>
                        {busy === 'remove' ? 'Retirando…' : 'Confirmar retiro'}
                      </button>
                      <button className="button secondary" type="button" disabled={!!busy} onClick={() => setConfirmRemoval(false)}>Cancelar</button>
                    </div>
                  </div>
                ) : null}
              </>
            ) : <p className="muted">No hay un comprobante adjunto.</p>}
            {credential ? (
              <form className="form" onSubmit={event => void upload(event)}>
                <label className="fieldLabel">
                  {credential.document ? 'Reemplazar comprobante' : 'Adjuntar comprobante'}
                  <input ref={fileInput} className="input" type="file" accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png"
                    disabled={!!busy || changed} onChange={event => { setFile(event.target.files?.[0] ?? null); setError(null); }}
                    aria-describedby="instructor-document-help" />
                </label>
                <p id="instructor-document-help" className="muted">PDF, JPG o PNG de hasta 3 MB. Un nuevo archivo quedará pendiente de revisión.</p>
                {changed ? <p className="muted">Guarda los cambios del grado antes de adjuntar o retirar el comprobante.</p> : null}
                <button className="button secondary" type="submit" disabled={!!busy || !file || changed}>
                  {busy === 'upload' ? 'Enviando…' : 'Enviar a revisión'}
                </button>
              </form>
            ) : <p className="muted">Guarda el grado para habilitar la carga del comprobante.</p>}
          </div>
        </>
      ) : null}
    </section>
  );
}

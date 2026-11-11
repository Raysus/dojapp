import type { Dispatch, SetStateAction, FormEvent } from 'react';
import { Sheet } from '../AppUi';

import type { ContentForm } from './ContentFormState';

export default function ContentFormSheet({
  contentForm,
  setContentForm,
  onAddContent,
  closeContentForm,
  savingContent,
  formError,
  grades,
  publishOrg,
  selectedDojoName,
}: {
  contentForm: ContentForm;
  setContentForm: Dispatch<SetStateAction<ContentForm>>;
  onAddContent: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  closeContentForm: () => void;
  savingContent: boolean;
  formError: string | null;
  grades: Array<{ id: string; name: string; order: number }>;
  publishOrg: { id: string; name: string } | null;
  selectedDojoName: string | null | undefined;
}) {
  return (
    <Sheet title="Nuevo material" onClose={closeContentForm}>
      <form className="form" onSubmit={(e) => void onAddContent(e)}>
        {formError ? (
          <div className="alert error" style={{ marginBottom: 12 }}>
            {formError}
          </div>
        ) : null}
        <div className="formGrid">
          <label className="fieldLabel">
            Título
            <input
              className="input"
              value={contentForm.title}
              onChange={(e) =>
                setContentForm({ ...contentForm, title: e.target.value })
              }
              required
            />
          </label>
          <label className="fieldLabel">
            Tipo
            <select
              className="input"
              value={contentForm.type}
              onChange={(e) =>
                setContentForm({
                  ...contentForm,
                  type: e.target.value as typeof contentForm.type,
                })
              }
            >
              <option value="TEXT">Texto</option>
              <option value="LINK">Enlace</option>
              <option value="PDF">PDF</option>
              <option value="VIDEO">Video</option>
            </select>
          </label>
          <label className="fieldLabel">
            Grado (opcional)
            <select
              className="input"
              value={contentForm.gradeId}
              onChange={(e) =>
                setContentForm({ ...contentForm, gradeId: e.target.value })
              }
            >
              <option value="">Todos los grados</option>
              {grades.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.order}. {g.name}
                </option>
              ))}
            </select>
          </label>
          <label className="fieldLabel">
            URL {contentForm.type === 'TEXT' ? '(opcional)' : '(obligatoria)'}
            <input
              className="input"
              value={contentForm.url}
              onChange={(e) =>
                setContentForm({ ...contentForm, url: e.target.value })
              }
            />
            {contentForm.type === 'PDF' && <small className="muted">Pega un enlace al archivo PDF que puedan abrir tus alumnos.</small>}
          </label>
          <label className="fieldLabel" style={{ gridColumn: '1 / -1' }}>
            Texto (opcional)
            <textarea
              className="input"
              value={contentForm.body}
              onChange={(e) =>
                setContentForm({ ...contentForm, body: e.target.value })
              }
              rows={3}
            />
          </label>
        </div>
        <fieldset className="choiceRow">
          <legend className="fieldLabel">¿Quién lo ve?</legend>
          <div className="segmented">
            <button
              type="button"
              className={contentForm.staffOnly ? undefined : 'is-active'}
              aria-pressed={!contentForm.staffOnly}
              onClick={() =>
                setContentForm({ ...contentForm, staffOnly: false })
              }
            >
              Alumnos y profesores
            </button>
            <button
              type="button"
              className={contentForm.staffOnly ? 'is-active' : undefined}
              aria-pressed={contentForm.staffOnly}
              onClick={() =>
                setContentForm({ ...contentForm, staffOnly: true })
              }
            >
              Solo profesores e instructores
            </button>
          </div>
        </fieldset>
        {publishOrg ? (
          <label className="fieldLabel" style={{ marginTop: 12 }}>
            Dónde se publica
            <select
              className="input"
              value={contentForm.scope}
              onChange={(e) =>
                setContentForm({
                  ...contentForm,
                  scope: e.target.value as typeof contentForm.scope,
                })
              }
            >
              <option value="DOJO">
                Solo en {selectedDojoName ?? 'esta escuela'}
              </option>
              <option value="ORGANIZATION">
                En todas las escuelas de {publishOrg.name}
              </option>
            </select>
            <span className="muted" style={{ fontSize: 13 }}>
              Eres representante de {publishOrg.name}. El material del estilo
              completo lo publica Dojirapp.
            </span>
          </label>
        ) : (
          <p className="muted" style={{ marginTop: 12, fontSize: 13 }}>
            Se publica solo en {selectedDojoName ?? 'esta escuela'}.
          </p>
        )}
        <button
          className="button block large"
          type="submit"
          disabled={savingContent}
          style={{ marginTop: 14 }}
        >
          {savingContent ? 'Publicando…' : 'Publicar material'}
        </button>
      </form>
    </Sheet>
  );
}

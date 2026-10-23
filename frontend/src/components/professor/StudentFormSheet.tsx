import type { Dispatch, SetStateAction, FormEvent } from 'react';
import { Sheet } from '../AppUi';
import { formatRut, normalizeRut } from '../../utils/rut';

import type { StudentForm } from './StudentFormState';

export default function StudentFormSheet({
  studentForm,
  setStudentForm,
  onAddStudent,
  closeStudentForm,
  savingStudent,
  formError,
  grades,
}: {
  studentForm: StudentForm;
  setStudentForm: Dispatch<SetStateAction<StudentForm>>;
  onAddStudent: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  closeStudentForm: () => void;
  savingStudent: boolean;
  formError: string | null;
  grades: Array<{ id: string; name: string; order: number }>;
}) {
  return (
    <Sheet title="Nuevo alumno" onClose={closeStudentForm}>
      <form className="form" onSubmit={(e) => void onAddStudent(e)}>
        {formError ? (
          <div className="alert error" style={{ marginBottom: 12 }}>
            {formError}
          </div>
        ) : null}
        <p className="muted">
          La participación quedará pendiente hasta aceptar las autorizaciones
          obligatorias. También puedes enviar el formulario público de
          inscripción.
        </p>
        <div className="formGrid">
          <label className="fieldLabel">
            Modalidad de acceso
            <select
              className="input"
              value={studentForm.accessMode}
              onChange={(e) =>
                setStudentForm({
                  ...studentForm,
                  accessMode: e.target.value as typeof studentForm.accessMode,
                })
              }
            >
              <option value="INDEPENDENT">Propio del alumno adulto</option>
              <option value="MANAGED">
                Gestionado por apoderado (sin correo del niño)
              </option>
              <option value="SHARED">Compartido con apoderado</option>
            </select>
          </label>
          <label className="fieldLabel">
            Fecha de nacimiento
            <input
              className="input"
              type="date"
              required
              value={studentForm.birthDate}
              onChange={(e) =>
                setStudentForm({
                  ...studentForm,
                  birthDate: e.target.value,
                })
              }
            />
          </label>
          {studentForm.accessMode !== 'INDEPENDENT' ? (
            <>
              <label className="fieldLabel">
                Nombre del apoderado
                <input
                  className="input"
                  required
                  minLength={2}
                  maxLength={120}
                  value={studentForm.guardianName}
                  onChange={(e) =>
                    setStudentForm({
                      ...studentForm,
                      guardianName: e.target.value,
                    })
                  }
                />
              </label>
              <label className="fieldLabel">
                Correo del apoderado
                <input
                  className="input"
                  required
                  type="email"
                  value={studentForm.guardianEmail}
                  onChange={(e) =>
                    setStudentForm({
                      ...studentForm,
                      guardianEmail: e.target.value,
                    })
                  }
                />
              </label>
              <label className="fieldLabel">
                Relación
                <input
                  className="input"
                  maxLength={40}
                  value={studentForm.guardianRelation}
                  onChange={(e) =>
                    setStudentForm({
                      ...studentForm,
                      guardianRelation: e.target.value,
                    })
                  }
                />
              </label>
            </>
          ) : null}
          <label className="fieldLabel">
            Nombre
            <input
              className="input"
              value={studentForm.name}
              onChange={(e) =>
                setStudentForm({ ...studentForm, name: e.target.value })
              }
              required
            />
          </label>
          {studentForm.accessMode !== 'MANAGED' ? (
            <label className="fieldLabel">
              Correo propio del alumno
              <input
                className="input"
                type="email"
                value={studentForm.email}
                onChange={(e) =>
                  setStudentForm({ ...studentForm, email: e.target.value })
                }
                required
              />
            </label>
          ) : null}
          <label className="fieldLabel">
            RUT
            <input
              className="input"
              inputMode="text"
              autoComplete="off"
              maxLength={12}
              placeholder="12.345.678-9"
              value={studentForm.rut}
              onChange={(e) =>
                setStudentForm({ ...studentForm, rut: e.target.value })
              }
              onBlur={() => {
                const rut = normalizeRut(studentForm.rut);
                if (rut)
                  setStudentForm({ ...studentForm, rut: formatRut(rut) });
              }}
              required
            />
            <small className="muted">
              Identifica al alumno: si ya tiene cuenta en otra escuela, se usa
              la misma.
            </small>
          </label>
          <label className="fieldLabel">
            Contraseña temporal{' '}
            {studentForm.accessMode !== 'INDEPENDENT'
              ? 'del apoderado'
              : 'del alumno'}{' '}
            (opcional)
            <input
              className="input"
              type="password"
              minLength={6}
              autoComplete="new-password"
              value={studentForm.password}
              onChange={(e) =>
                setStudentForm({ ...studentForm, password: e.target.value })
              }
              placeholder="Vacía: le enviamos un correo para crearla"
            />
            <small className="muted">
              Si la defines, deberá cambiarla al entrar por primera vez.
            </small>
          </label>
          <label className="fieldLabel">
            Grado
            <select
              className="input"
              value={studentForm.gradeId}
              onChange={(e) =>
                setStudentForm({ ...studentForm, gradeId: e.target.value })
              }
              required
            >
              {grades.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.order}. {g.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label
          className="fieldLabel"
          style={{
            display: 'flex',
            gap: 10,
            alignItems: 'flex-start',
            marginTop: 12,
            fontWeight: 500,
          }}
        >
          <input
            type="checkbox"
            checked={studentForm.tutorOk}
            onChange={(e) =>
              setStudentForm({ ...studentForm, tutorOk: e.target.checked })
            }
            style={{ marginTop: 3 }}
            required
          />
          <span>
            Confirmo que el alumno es mayor de edad o que su tutor/a autorizó el
            alta de esta cuenta. No registraré datos sensibles innecesarios en
            notas libres.
          </span>
        </label>
        <button
          className="button block large"
          type="submit"
          disabled={savingStudent}
          style={{ marginTop: 14 }}
        >
          {savingStudent ? 'Guardando…' : 'Agregar alumno'}
        </button>
      </form>
    </Sheet>
  );
}

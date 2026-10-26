import { useSelectionReset } from '../hooks/useSelectionReset';
import { useEffect, useMemo, useState } from 'react';
import {
  assignUserToDojo,
  createContent,
  createDojo,
  createGrade,
  createStyle,
  createUser,
  getHealth,
  getStats,
  listDojos,
  listGrades,
  listGradesByStyle,
  listStyles,
  listUsers,
  updateGrade,
  type AdminDojo,
  type AdminGrade,
  type AdminStats,
  type AdminStyle,
  type AdminUser,
} from '../services/admin.service';
import { useLocation } from 'react-router-dom';
import PageHeader from '../components/ui/PageHeader';
import StatCard from '../components/ui/StatCard';
import LoadingCard from '../components/ui/LoadingCard';
import { SectionTabs } from '../components/AppUi';
import { adminSectionFrom, type AdminSection } from '../components/mobileTabBar.utils';
import AdminBillingPanel from './AdminBillingPanel';
import AdminErrorsPanel from './AdminErrorsPanel';
import AdminRepresentatives from './AdminRepresentatives';
import AdminInstructorCredentials from '../components/AdminInstructorCredentials';
import { apiErrorMessage } from '../utils/apiError';

const ADMIN_TABS: Array<{ key: AdminSection; label: string }> = [
  { key: 'catalog', label: 'Catálogo' },
  { key: 'users', label: 'Usuarios' },
  { key: 'content', label: 'Contenido' },
  { key: 'billing', label: 'Planes' },
  { key: 'monitoring', label: 'Monitoreo' },
];

const adminPath = (key: AdminSection) => (key === 'catalog' ? '/admin' : `/admin?tab=${key}`);

export default function AdminDashboard() {
  const location = useLocation();
  const tab = adminSectionFrom(location.search);

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // monitoring
  const [health, setHealth] = useState<{ ok: boolean; timestamp: string; uptimeSeconds: number } | null>(null);
  const [stats, setStats] = useState<AdminStats | null>(null);

  // catalog
  const [styles, setStyles] = useState<AdminStyle[]>([]);
  const [stylesLoaded, setStylesLoaded] = useState(false);
  const [styleForm, setStyleForm] = useState({ name: '', description: '' });
  const [styleLoading, setStyleLoading] = useState(false);

  const [dojoForm, setDojoForm] = useState({ name: '', styleId: '' });
  const [dojoLoading, setDojoLoading] = useState(false);

  const [gradeForm, setGradeForm] = useState({ styleId: '', name: '', order: '1' });
  const [styleGrades, setStyleGrades] = useState<AdminGrade[]>([]);
  const [gradeLoading, setGradeLoading] = useState(false);
  const [gradeEdit, setGradeEdit] = useState<{ id: string; name: string } | null>(null);
  const [gradeSaving, setGradeSaving] = useState(false);

  // users
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersLoaded, setUsersLoaded] = useState(false);
  const [userForm, setUserForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'STUDENT' as 'ADMIN' | 'PROFESSOR' | 'STUDENT',
  });

  // assign membership (admin)
  const [assignForm, setAssignForm] = useState({
    userId: '',
    dojoId: '',
    dojoRole: 'STUDENT' as 'STUDENT' | 'INSTRUCTOR' | 'PROFESSOR',
    gradeId: '',
  });
  const [assignGrades, setAssignGrades] = useState<AdminGrade[]>([]);
  const [assignLoading, setAssignLoading] = useState(false);

  // content
  const [dojos, setDojos] = useState<AdminDojo[]>([]);
  const [dojosLoaded, setDojosLoaded] = useState(false);
  const [grades, setGrades] = useState<AdminGrade[]>([]);
  const [dojoId, setDojoId] = useState('');
  const [contentForm, setContentForm] = useState({
    title: '',
    type: 'TEXT' as 'PDF' | 'VIDEO' | 'TEXT' | 'LINK',
    url: '',
    body: '',
    gradeId: '',
    staffOnly: false,
  });
  const [contentLoading, setContentLoading] = useState(false);
  const [monitoringLoaded, setMonitoringLoaded] = useState(false);

  const selectedDojo = useMemo(() => dojos.find(d => d.id === dojoId) ?? null, [dojos, dojoId]);
  const selectedAssignDojo = useMemo(
    () => dojos.find(d => d.id === assignForm.dojoId) ?? null,
    [dojos, assignForm.dojoId],
  );

  const roleLabel = (role: string) => {
    if (role === 'STUDENT') return 'Alumno';
    if (role === 'GUARDIAN') return 'Apoderado/a';
    if (role === 'PROFESSOR') return 'Profesor';
    if (role === 'ADMIN') return 'Admin';
    if (role === 'INSTRUCTOR') return 'Instructor';
    return role;
  };

  async function refreshUsers() {

    try {
      const data = await listUsers();
      setUsers(data);
      setUsersLoaded(true);
      if (!assignForm.userId && data.length) {
        setAssignForm(prev => ({ ...prev, userId: data[0].id }));
      }
    } catch (e) {
      setError(apiErrorMessage(e) ?? 'No se pudo cargar usuarios');
    } finally {
      setUsersLoading(false);
    }
  }

  async function refreshMonitoring() {

    try {
      const [h, s] = await Promise.all([getHealth(), getStats()]);
      setHealth(h);
      setStats(s);
      setMonitoringLoaded(true);
    } catch (e) {
      setError(apiErrorMessage(e) ?? 'No se pudo cargar monitoreo');
    }
  }

  async function loadStyles() {
    setError(null);
    try {
      const data = await listStyles();
      setStyles(data);
      setStylesLoaded(true);
      if (!dojoForm.styleId && data.length) {
        setDojoForm(prev => ({ ...prev, styleId: data[0].id }));
      }
      if (!gradeForm.styleId && data.length) {
        setGradeForm(prev => ({ ...prev, styleId: data[0].id }));
      }
    } catch (e) {
      setError(apiErrorMessage(e) ?? 'No se pudo cargar estilos');
    }
  }

  async function loadDojos() {

    try {
      const data = await listDojos();
      setDojos(data);
      setDojosLoaded(true);

      if (!dojoId && data.length) setDojoId(data[0].id);
      if (!assignForm.dojoId && data.length) {
        setAssignForm(prev => ({ ...prev, dojoId: data[0].id }));
      }
    } catch (e) {
      setError(apiErrorMessage(e) ?? 'No se pudieron cargar las escuelas');
    }
  }

  async function loadCatalog() {
    await Promise.all([loadStyles(), loadDojos()]);
  }

  async function loadGrades(forDojoId: string) {
    if (!forDojoId) {

      return;
    }

    try {
      const data = await listGrades(forDojoId);
      setGrades(data);
    } catch (e) {
      setError(apiErrorMessage(e) ?? 'No se pudo cargar grados');
    }
  }

  async function loadAssignGrades(forDojoId: string) {
    if (!forDojoId) {

      return;
    }

    try {
      const data = await listGrades(forDojoId);
      setAssignGrades(data);
    } catch (e) {
      setError(apiErrorMessage(e) ?? 'No se pudo cargar grados');
    }
  }

  async function loadStyleGrades(forStyleId: string) {
    if (!forStyleId) {

      return;
    }

    try {
      const data = await listGradesByStyle(forStyleId);
      setStyleGrades(data);
      const nextOrder = data.length ? Math.max(...data.map(g => g.order)) + 1 : 1;
      setGradeForm(prev =>
        prev.styleId === forStyleId ? { ...prev, order: String(nextOrder) } : prev,
      );
    } catch (e) {
      setError(apiErrorMessage(e) ?? 'No se pudo cargar grados del estilo');
    }
  }

  useSelectionReset([tab], () => {
    setSuccess(null);
    setError(null);
  });
  useSelectionReset([tab], () => {
    setError(null);
    setUsersLoading(true);
    setError(null);
    setError(null);
  });
  useEffect(() => {

    if (tab === 'catalog') {
      if (!stylesLoaded || !dojosLoaded) void Promise.resolve().then(() => loadCatalog());
    }
    if (tab === 'users') {
      if (!usersLoaded) void Promise.resolve().then(() => refreshUsers());
      if (!dojosLoaded) void Promise.resolve().then(() => loadDojos());
    }
    if (tab === 'content') {
      if (!dojosLoaded) void Promise.resolve().then(() => loadDojos());
    }
    if (tab === 'monitoring') {
      if (!monitoringLoaded) void Promise.resolve().then(() => refreshMonitoring());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  useSelectionReset([dojoId, tab], () => {
    setContentForm((prev) => ({ ...prev, gradeId: '' }));
  });
  useSelectionReset([dojoId, tab], () => {
    setGrades([]);
    setError(null);
  });
  useEffect(() => {
    if (tab !== 'content') return;
    void Promise.resolve().then(() => loadGrades(dojoId));

  }, [dojoId, tab]);

  useSelectionReset([assignForm.dojoId, tab], () => {
    setAssignForm((prev) => ({ ...prev, gradeId: '' }));
  });
  useSelectionReset([assignForm.dojoId, tab], () => {
    setAssignGrades([]);
    setError(null);
  });
  useEffect(() => {
    if (tab !== 'users') return;
    void Promise.resolve().then(() => loadAssignGrades(assignForm.dojoId));

  }, [assignForm.dojoId, tab]);

  useSelectionReset([gradeForm.styleId, tab], () => {
    setStyleGrades([]);
    setError(null);
  });
  useEffect(() => {
    if (tab !== 'catalog') return;
    void Promise.resolve().then(() => loadStyleGrades(gradeForm.styleId));
  }, [gradeForm.styleId, tab]);

  async function onCreateStyle(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setStyleLoading(true);
    try {
      await createStyle({
        name: styleForm.name.trim(),
        description: styleForm.description.trim() || undefined,
      });
      setStyleForm({ name: '', description: '' });
      setSuccess('Arte marcial / estilo creado.');
      await loadStyles();
    } catch (e2) {
      setError(apiErrorMessage(e2) ?? 'No se pudo crear el estilo');
    } finally {
      setStyleLoading(false);
    }
  }

  async function onCreateDojo(e: React.FormEvent) {
    e.preventDefault();
    if (!dojoForm.styleId) {
      setError('Selecciona un estilo / arte marcial.');
      return;
    }
    setError(null);
    setSuccess(null);
    setDojoLoading(true);
    try {
      await createDojo({
        name: dojoForm.name.trim(),
        styleId: dojoForm.styleId,
      });
      setDojoForm(prev => ({ ...prev, name: '' }));
      setSuccess('Escuela creada correctamente.');
      await loadDojos();
      await loadStyles();
    } catch (e2) {
      setError(apiErrorMessage(e2) ?? 'No se pudo crear la escuela');
    } finally {
      setDojoLoading(false);
    }
  }

  async function onCreateGrade(e: React.FormEvent) {
    e.preventDefault();
    if (!gradeForm.styleId) {
      setError('Selecciona un estilo para el grado.');
      return;
    }
    const order = Number(gradeForm.order);
    if (!Number.isInteger(order) || order < 1) {
      setError('El orden del grado debe ser un entero ≥ 1.');
      return;
    }
    setError(null);
    setSuccess(null);
    setGradeLoading(true);
    try {
      await createGrade({
        styleId: gradeForm.styleId,
        name: gradeForm.name.trim(),
        order,
      });
      setGradeForm(prev => ({ ...prev, name: '' }));
      setSuccess('Grado creado correctamente.');
      await loadStyleGrades(gradeForm.styleId);
      await loadStyles();
    } catch (e2) {
      setError(apiErrorMessage(e2) ?? 'No se pudo crear el grado');
    } finally {
      setGradeLoading(false);
    }
  }

  async function onRenameGrade(e: React.FormEvent) {
    e.preventDefault();
    if (!gradeEdit) return;
    const name = gradeEdit.name.trim();
    if (!name) return;
    setError(null);
    setSuccess(null);
    setGradeSaving(true);
    try {
      const saved = await updateGrade(gradeEdit.id, { name });
      setStyleGrades(prev => prev.map(g => (g.id === saved.id ? { ...g, name: saved.name } : g)));
      setGradeEdit(null);
      setSuccess('Grado actualizado. Los alumnos que lo tienen ya ven el nombre nuevo.');
    } catch (e2) {
      setError(apiErrorMessage(e2) ?? 'No se pudo actualizar el grado');
    } finally {
      setGradeSaving(false);
    }
  }

  async function onCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await createUser({
        name: userForm.name.trim(),
        email: userForm.email.trim(),
        password: userForm.password,
        role: userForm.role,
      });

      setUserForm({ name: '', email: '', password: '', role: 'STUDENT' });
      setSuccess('Usuario creado correctamente.');
      await refreshUsers();
    } catch (e2) {
      setError(apiErrorMessage(e2) ?? 'No se pudo crear usuario');
    }
  }

  async function onAssignUser(e: React.FormEvent) {
    e.preventDefault();
    if (!assignForm.userId || !assignForm.dojoId) return;

    if (assignForm.dojoRole === 'STUDENT' && !assignForm.gradeId) {
      setError('El grado es obligatorio para alumnos.');
      setSuccess(null);
      return;
    }

    setError(null);
    setSuccess(null);
    setAssignLoading(true);
    try {
      await assignUserToDojo(assignForm.userId, {
        dojoId: assignForm.dojoId,
        dojoRole: assignForm.dojoRole,
        gradeId: assignForm.gradeId || undefined,
      });

      setSuccess('Usuario asignado a la escuela.');
      await refreshUsers();
    } catch (e2) {
      setError(apiErrorMessage(e2) ?? 'No se pudo asignar usuario a la escuela');
    } finally {
      setAssignLoading(false);
    }
  }

  async function onCreateContent(e: React.FormEvent) {
    e.preventDefault();
    if (!dojoId) return;

    if (
      (contentForm.type === 'LINK' || contentForm.type === 'PDF' || contentForm.type === 'VIDEO') &&
      !contentForm.url.trim()
    ) {
      setError(`La URL es obligatoria para contenidos de tipo ${contentForm.type}.`);
      setSuccess(null);
      return;
    }

    setError(null);
    setSuccess(null);
    setContentLoading(true);
    try {
      await createContent(dojoId, {
        title: contentForm.title.trim(),
        type: contentForm.type,
        url: contentForm.url.trim() || undefined,
        body: contentForm.body.trim() || undefined,
        gradeId: contentForm.gradeId || undefined,
        staffOnly: contentForm.staffOnly,
      });

      setContentForm({ title: '', type: 'TEXT', url: '', body: '', gradeId: '', staffOnly: false });
      setSuccess('Contenido creado correctamente.');
    } catch (e2) {
      setError(apiErrorMessage(e2) ?? 'No se pudo crear contenido');
    } finally {
      setContentLoading(false);
    }
  }

  return (
    <div className="screen">
      <div className="desktopOnly">
        <PageHeader title="Panel de administración" subtitle="Catálogo, usuarios, planes y monitoreo." />
      </div>
      <div className="desktopOnly">
        <SectionTabs
          label="Secciones de admin"
          items={ADMIN_TABS.map(item => ({
            to: adminPath(item.key),
            label: item.label,
            active: tab === item.key,
          }))}
        />
      </div>
      {tab === 'catalog' || tab === 'content' ? (
        <div className="phoneOnly">
          <SectionTabs
            label="Catálogo"
            items={[
              { to: adminPath('catalog'), label: 'Estilos y escuelas', active: tab === 'catalog' },
              { to: adminPath('content'), label: 'Contenido', active: tab === 'content' },
            ]}
          />
        </div>
      ) : null}

      {error && (
        <div className="alert error" role="alert">
          <b>Error:</b> {error}
        </div>
      )}

      {success && (
        <div className="alert success" role="status">
          {success}
        </div>
      )}

      {tab === 'catalog' && (
        <section className="stack">
          <div className="card">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <h2>Estilos / artes marciales</h2>
              <button className="button secondary" type="button" onClick={() => { setError(null); void loadCatalog(); }}>
                Refrescar
              </button>
            </div>
            {styles.length === 0 ? (
              <p className="muted" style={{ marginTop: 12 }}>
                No hay estilos todavía.
              </p>
            ) : (
              <div className="tableWrap" style={{ marginTop: 12 }}>
                <table className="dataTable">
                  <caption className="srOnly">Listado de estilos</caption>
                  <thead>
                    <tr>
                      <th>Nombre</th>
                      <th>Descripción</th>
                      <th>Escuelas</th>
                      <th>Grados</th>
                    </tr>
                  </thead>
                  <tbody>
                    {styles.map(s => (
                      <tr key={s.id}>
                        <td data-label="Nombre">{s.name}</td>
                        <td data-label="Descripción">{s.description || '—'}</td>
                        <td data-label="Escuelas">{s._count?.dojos ?? 0}</td>
                        <td data-label="Grados">{s._count?.grades ?? 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card">
            <h2>Escuelas</h2>
            {dojos.length === 0 ? (
              <p className="muted" style={{ marginTop: 12 }}>
                No hay escuelas todavía.
              </p>
            ) : (
              <div className="tableWrap" style={{ marginTop: 12 }}>
                <table className="dataTable">
                  <caption className="srOnly">Listado de escuelas</caption>
                  <thead>
                    <tr>
                      <th>Nombre</th>
                      <th>Estilo</th>
                      <th>Miembros</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dojos.map(d => (
                      <tr key={d.id}>
                        <td data-label="Nombre">{d.name}</td>
                        <td data-label="Estilo">{d.style?.name ?? '—'}</td>
                        <td data-label="Miembros">{d._count?.memberships ?? 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card">
            <h2>Crear arte marcial / estilo</h2>
            <p className="muted" style={{ marginTop: 6 }}>
              El arte es Judo, Karate o Taekwondo. Si tiene estilos, como Shotokan o Goju-ryu, cada uno lleva sus grados.
            </p>
            <form className="form" onSubmit={onCreateStyle} style={{ marginTop: 14 }}>
              <div className="formGrid">
                <label className="fieldLabel">
                  Nombre
                  <input
                    className="input"
                    value={styleForm.name}
                    onChange={e => setStyleForm({ ...styleForm, name: e.target.value })}
                    required
                    placeholder="Taekwondo"
                  />
                </label>
                <label className="fieldLabel">
                  Descripción (opcional)
                  <input
                    className="input"
                    value={styleForm.description}
                    onChange={e => setStyleForm({ ...styleForm, description: e.target.value })}
                    placeholder="Estilo tradicional japonés"
                  />
                </label>
              </div>
              <div className="row" style={{ marginTop: 14 }}>
                <button className="button" type="submit" disabled={styleLoading}>
                  {styleLoading ? 'Creando…' : 'Crear estilo'}
                </button>
                <button className="button secondary" type="button" onClick={() => { setError(null); void loadCatalog(); }}>
                  Refrescar
                </button>
              </div>
            </form>
          </div>

          <div className="card">
            <h2>Crear escuela</h2>
            <p className="muted" style={{ marginTop: 6 }}>
              Una escuela pertenece a un estilo / arte marcial.
            </p>
            <form className="form" onSubmit={onCreateDojo} style={{ marginTop: 14 }}>
              <div className="formGrid">
                <label className="fieldLabel">
                  Nombre de la escuela
                  <input
                    className="input"
                    value={dojoForm.name}
                    onChange={e => setDojoForm({ ...dojoForm, name: e.target.value })}
                    required
                    placeholder="Escuela Central"
                  />
                </label>
                <label className="fieldLabel">
                  Estilo
                  <select
                    className="input"
                    value={dojoForm.styleId}
                    onChange={e => setDojoForm({ ...dojoForm, styleId: e.target.value })}
                    required
                  >
                    <option value="" disabled>
                      Selecciona un estilo
                    </option>
                    {styles.map(s => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="row" style={{ marginTop: 14 }}>
                <button className="button" type="submit" disabled={dojoLoading || !styles.length}>
                  {dojoLoading ? 'Creando…' : 'Crear escuela'}
                </button>
                {!styles.length ? (
                  <span className="muted">Crea un estilo antes de añadir escuelas.</span>
                ) : null}
              </div>
            </form>
          </div>

          <div className="card">
            <h2>Crear grado</h2>
            <p className="muted" style={{ marginTop: 6 }}>
              Los grados pertenecen al estilo. Si el arte usa cintas, la cinta y su numeración son
              el mismo grado. Otras artes usan un nivel sin cinta. Se reutilizan en todas sus escuelas.
            </p>
            <form className="form" onSubmit={onCreateGrade} style={{ marginTop: 14 }}>
              <div className="formGrid">
                <label className="fieldLabel">
                  Estilo
                  <select
                    className="input"
                    value={gradeForm.styleId}
                    onChange={e => setGradeForm({ ...gradeForm, styleId: e.target.value })}
                    required
                  >
                    <option value="" disabled>
                      Selecciona un estilo
                    </option>
                    {styles.map(s => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="fieldLabel">
                  Nombre del grado
                  <input
                    className="input"
                    value={gradeForm.name}
                    onChange={e => setGradeForm({ ...gradeForm, name: e.target.value })}
                    required
                    placeholder="Cinta blanca"
                  />
                </label>
                <label className="fieldLabel">
                  Orden
                  <input
                    className="input"
                    type="number"
                    min={1}
                    step={1}
                    value={gradeForm.order}
                    onChange={e => setGradeForm({ ...gradeForm, order: e.target.value })}
                    required
                  />
                </label>
              </div>
              <div className="row" style={{ marginTop: 14 }}>
                <button className="button" type="submit" disabled={gradeLoading || !styles.length}>
                  {gradeLoading ? 'Creando…' : 'Crear grado'}
                </button>
              </div>
            </form>

            {gradeForm.styleId ? (
              <div style={{ marginTop: 18 }}>
                <h3>Grados de este estilo</h3>
                {styleGrades.length === 0 ? (
                  <p className="muted" style={{ marginTop: 8 }}>
                    Aún no hay grados. Crea el primero (orden 1).
                  </p>
                ) : (
                  <ul className="content-list" style={{ marginTop: 10 }}>
                    {styleGrades.map(g => (
                      <li key={g.id} className="content-item unlocked">
                        {gradeEdit?.id === g.id ? (
                          <form className="row" onSubmit={onRenameGrade}>
                            <span className="muted">{g.order}.</span>
                            <input
                              className="input"
                              value={gradeEdit.name}
                              onChange={e => setGradeEdit({ id: g.id, name: e.target.value })}
                              aria-label={`Nuevo nombre para ${g.name}`}
                              autoFocus
                              required
                            />
                            <button className="button" type="submit" disabled={gradeSaving}>
                              {gradeSaving ? 'Guardando…' : 'Guardar'}
                            </button>
                            <button
                              className="button secondary"
                              type="button"
                              onClick={() => setGradeEdit(null)}
                              disabled={gradeSaving}
                            >
                              Cancelar
                            </button>
                          </form>
                        ) : (
                          <div className="content-listItem">
                            <div className="content-listItemMain">
                              <div className="content-listItemTitle">
                                {g.order}. {g.name}
                              </div>
                            </div>
                            <button
                              className="button secondary"
                              type="button"
                              onClick={() => setGradeEdit({ id: g.id, name: g.name })}
                              aria-label={`Editar ${g.name}`}
                            >
                              Editar
                            </button>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}
          </div>
        </section>
      )}

      {tab === 'users' && (
        <section className="stack">
          <AdminInstructorCredentials />
          <div className="card">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <h2>Usuarios</h2>
              <button
                className="button secondary"
                onClick={() => { setError(null); setUsersLoading(true); void refreshUsers(); }}
                disabled={usersLoading}
              >
                {usersLoading ? 'Actualizando…' : 'Refrescar'}
              </button>
            </div>

            {usersLoading && users.length === 0 ? (
              <LoadingCard message="Cargando usuarios…" />
            ) : users.length === 0 ? (
              <p className="muted" style={{ marginTop: 12 }}>
                No hay usuarios todavía.
              </p>
            ) : (
              <div className="tableWrap">
                <table className="dataTable">
                  <caption className="srOnly">Listado de usuarios del sistema</caption>
                  <thead>
                    <tr>
                      <th>Nombre</th>
                      <th>Email</th>
                      <th>Rol</th>
                      <th>Escuelas</th>
                      <th>Creado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.map(u => (
                      <tr key={u.id}>
                        <td data-label="Nombre">{u.name}</td>
                        <td data-label="Email">{u.email}</td>
                        <td data-label="Rol">
                          <span className="pill">{roleLabel(u.role)}</span>
                        </td>
                        <td data-label="Escuelas">
                          {(u.dojoMemberships ?? []).length === 0 && <span className="muted">—</span>}
                          {(u.dojoMemberships ?? []).map(m => (
                            <div key={m.dojoId} className="muted">
                              {m.dojo?.name ?? m.dojoId} — {roleLabel(m.role)}
                            </div>
                          ))}
                        </td>
                        <td data-label="Creado" className="muted">
                          {new Date(u.createdAt).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card">
            <h2>Crear usuario</h2>
            <form className="form" onSubmit={onCreateUser} style={{ marginTop: 14 }}>
              <div className="formGrid">
                <label className="fieldLabel">
                  Nombre
                  <input
                    className="input"
                    value={userForm.name}
                    onChange={e => setUserForm({ ...userForm, name: e.target.value })}
                    required
                  />
                </label>

                <label className="fieldLabel">
                  Email
                  <input
                    className="input"
                    type="email"
                    value={userForm.email}
                    onChange={e => setUserForm({ ...userForm, email: e.target.value })}
                    required
                  />
                </label>

                <label className="fieldLabel">
                  Contraseña
                  <input
                    className="input"
                    type="password"
                    value={userForm.password}
                    onChange={e => setUserForm({ ...userForm, password: e.target.value })}
                    required
                    minLength={6}
                  />
                </label>

                <label className="fieldLabel">
                  Rol
                  <select
                    className="input"
                    value={userForm.role}
                    onChange={e => setUserForm({ ...userForm, role: e.target.value as typeof userForm.role })}
                  >
                    <option value="STUDENT">Alumno</option>
                    <option value="PROFESSOR">Profesor</option>
                    <option value="ADMIN">Admin</option>
                  </select>
                </label>
              </div>

              <div className="row" style={{ marginTop: 14 }}>
                <button className="button" type="submit">
                  Crear
                </button>
                <button
                  className="button secondary"
                  type="button"
                  onClick={() => { setError(null); setUsersLoading(true); void refreshUsers(); }}
                  disabled={usersLoading}
                >
                  {usersLoading ? 'Actualizando…' : 'Refrescar usuarios'}
                </button>
              </div>
            </form>
          </div>

          <div className="card">
            <h2>Asignar usuario a una escuela</h2>
            <p className="muted" style={{ marginTop: 6 }}>
              Selecciona usuario, dojo, rol y grado (obligatorio para alumnos).
            </p>

            <form className="form" onSubmit={onAssignUser} style={{ marginTop: 14 }}>
              <div className="formGrid">
                <label className="fieldLabel">
                  Usuario
                  <select
                    className="input"
                    value={assignForm.userId}
                    onChange={e => setAssignForm({ ...assignForm, userId: e.target.value })}
                  >
                    {users.map(u => (
                      <option key={u.id} value={u.id}>
                        {u.name} — {u.email} ({roleLabel(u.role)})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="fieldLabel">
                  Dojo
                  <select
                    className="input"
                    value={assignForm.dojoId}
                    onChange={e => setAssignForm({ ...assignForm, dojoId: e.target.value })}
                  >
                    {dojos.map(d => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                        {d.style?.name ? ` (${d.style.name})` : ''}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="fieldLabel">
                  Rol en la escuela
                  <select
                    className="input"
                    value={assignForm.dojoRole}
                    onChange={e =>
                      setAssignForm({
                        ...assignForm,
                        dojoRole: e.target.value as typeof assignForm.dojoRole,
                      })
                    }
                  >
                    <option value="STUDENT">Alumno</option>
                    <option value="INSTRUCTOR">Instructor</option>
                    <option value="PROFESSOR">Profesor</option>
                  </select>
                </label>

                <label className="fieldLabel">
                  Grado {assignForm.dojoRole === 'STUDENT' ? '(obligatorio)' : '(solo alumnos)'}
                  <select
                    className="input"
                    value={assignForm.gradeId}
                    onChange={e => setAssignForm({ ...assignForm, gradeId: e.target.value })}
                    disabled={assignForm.dojoRole !== 'STUDENT'}
                    required={assignForm.dojoRole === 'STUDENT'}
                  >
                    <option value="">
                      {assignForm.dojoRole === 'STUDENT' ? 'Selecciona un grado' : '(sin grado)'}
                    </option>
                    {assignGrades.map(g => (
                      <option key={g.id} value={g.id}>
                        {g.order}. {g.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="row" style={{ marginTop: 14 }}>
                <button className="button" type="submit" disabled={assignLoading}>
                  {assignLoading ? 'Asignando…' : 'Asignar'}
                </button>
                {selectedAssignDojo ? (
                  <span className="muted">Escuela seleccionada: {selectedAssignDojo.name}</span>
                ) : null}
              </div>
            </form>
          </div>

          <AdminRepresentatives users={users} />
        </section>
      )}

      {tab === 'content' && (
        <section className="card stack">
          <h2>Crear contenido</h2>

          <div className="formGrid">
            <label className="fieldLabel">
              Dojo
              <select className="input" value={dojoId} onChange={e => setDojoId(e.target.value)}>
                {dojos.map(d => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                    {d.style?.name ? ` (${d.style.name})` : ''}
                  </option>
                ))}
              </select>
            </label>

            <label className="fieldLabel">
              Grado (opcional)
              <select
                className="input"
                value={contentForm.gradeId}
                onChange={e => setContentForm({ ...contentForm, gradeId: e.target.value })}
              >
                <option value="">Todos los grados</option>
                {grades.map(g => (
                  <option key={g.id} value={g.id}>
                    {g.order}. {g.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {selectedDojo && (
            <p className="muted">
              Dojo: {selectedDojo.name}
              {selectedDojo.style?.name ? ` · ${selectedDojo.style.name}` : ''}
            </p>
          )}

          <form className="form" onSubmit={onCreateContent}>
            <div className="formGrid">
              <label className="fieldLabel">
                Título
                <input
                  className="input"
                  value={contentForm.title}
                  onChange={e => setContentForm({ ...contentForm, title: e.target.value })}
                  required
                />
              </label>

              <label className="fieldLabel">
                Tipo
                <select
                  className="input"
                  value={contentForm.type}
                  onChange={e =>
                    setContentForm({ ...contentForm, type: e.target.value as typeof contentForm.type })
                  }
                >
                  <option value="TEXT">Texto</option>
                  <option value="LINK">Enlace</option>
                  <option value="PDF">PDF</option>
                  <option value="VIDEO">Video</option>
                </select>
              </label>

              <label className="fieldLabel">
                URL {contentForm.type === 'TEXT' ? '(opcional)' : '(obligatoria)'}
                <input
                  className="input"
                  value={contentForm.url}
                  onChange={e => setContentForm({ ...contentForm, url: e.target.value })}
                />
              </label>

              <label className="fieldLabel" style={{ gridColumn: '1 / -1' }}>
                Texto (opcional)
                <textarea
                  className="input"
                  value={contentForm.body}
                  onChange={e => setContentForm({ ...contentForm, body: e.target.value })}
                  rows={4}
                />
              </label>
            </div>

            <label className="fieldLabel consentGuardian" style={{ marginTop: 12 }}>
              <input
                type="checkbox"
                checked={contentForm.staffOnly}
                onChange={e => setContentForm({ ...contentForm, staffOnly: e.target.checked })}
              />
              <span>Solo profesores e instructores (los alumnos no lo ven)</span>
            </label>
            <p className="muted" style={{ fontSize: 13 }}>
              El contenido publicado está disponible para todas las escuelas de este estilo.
            </p>

            <button
              className="button"
              type="submit"
              disabled={contentLoading || !dojoId}
              style={{ marginTop: 14 }}
            >
              {contentLoading ? 'Creando…' : 'Crear contenido'}
            </button>
          </form>
        </section>
      )}

      {tab === 'billing' && <AdminBillingPanel />}

      {tab === 'monitoring' && (
        <section className="stack">
          <AdminErrorsPanel />

          <div className="card">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <h2>Health</h2>
              <button className="button secondary" onClick={refreshMonitoring}>
                Refrescar
              </button>
            </div>

            {health ? (
              <pre className="codeBlock">{JSON.stringify(health, null, 2)}</pre>
            ) : (
              <p className="muted" style={{ marginTop: 12 }}>
                —
              </p>
            )}
          </div>

          <div className="card">
            <h2>Estadísticas globales</h2>
            {stats ? (
              <div className="stat-grid" style={{ marginTop: 14 }}>
                <StatCard label="Usuarios" value={stats.users} />
                <StatCard label="Escuelas" value={stats.dojos} />
                <StatCard label="Contenido" value={stats.contents} />
                <StatCard label="Membresías" value={stats.memberships} />
                <StatCard label="Progreso alumno" value={stats.studentContents} />
                <StatCard
                  label="Completados"
                  value={stats.completedStudentContents}
                  accent="success"
                />
                <StatCard label="Asistencias" value={stats.attendances} />
              </div>
            ) : (
              <LoadingCard message="Cargando estadísticas…" />
            )}
          </div>
        </section>
      )}
    </div>
  );
}

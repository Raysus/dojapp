import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useTheme } from '../themes/ThemeContext';
import { setMyAvatarCache, useMyAvatar } from '../hooks/useMyAvatar';
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus';
import {
  changeMyPassword,
  exportMyData,
  getMyProfile,
  logoutOtherSessions,
  removeMyAvatar,
  saveMyAvatar,
  updateMyProfile,
  type PersonalData,
  type UserProfile,
} from '../services/users.service';
import { resizeToAvatar } from '../utils/resizeImage';
import { formatRut } from '../utils/rut';
import PageHeader from '../components/ui/PageHeader';
import LoadingCard from '../components/ui/LoadingCard';
import EmptyState from '../components/ui/EmptyState';
import { IconBook, IconDojo, IconLogout, IconShield, IconUser } from '../components/icons';
import { ActionRow, SectionTabs } from '../components/AppUi';
import { initialsOf } from '../components/initials';
import { professorDojoPath } from '../platform/routes';
import { isNativeApp } from '../platform/native';
import { useMobileApp } from '../mobile/mobileAppContext';
import PushNoticesCard from '../components/PushNoticesCard';
import PushDiagnosticsCard from '../components/PushDiagnosticsCard';
import BiometricLockCard from '../components/BiometricLockCard';
import TwoFactorCard from '../components/TwoFactorCard';
import InstructorCredentialsCard from '../components/InstructorCredentialsCard';
import { MIN_PASSWORD_LENGTH } from '../utils/password';
const roleLabels: Record<string, string> = {
  ADMIN: 'Administrador',
  PROFESSOR: 'Profesor',
  STUDENT: 'Alumno',
  INSTRUCTOR: 'Instructor',
  GUARDIAN: 'Apoderado/a',
};

type AccountSection = 'perfil' | 'telefono' | 'seguridad' | 'privacidad';

const ACCOUNT_SECTIONS: Array<{ key: AccountSection; label: string }> = [
  { key: 'perfil', label: 'Perfil' },
  { key: 'telefono', label: 'Teléfono' },
  { key: 'seguridad', label: 'Seguridad' },
  { key: 'privacidad', label: 'Privacidad' },
];

function sectionFrom(search: string): AccountSection {
  const value = new URLSearchParams(search).get('seccion');
  return ACCOUNT_SECTIONS.some(s => s.key === value) ? (value as AccountSection) : 'perfil';
}

const dojoRoleLabels: Record<string, string> = {
  PROFESSOR: 'Profesor',
  INSTRUCTOR: 'Instructor',
  STUDENT: 'Alumno',
};

function apiErrorMessage(err: unknown, fallback: string): string {
  const network = getNetworkErrorMessage(err);
  if (network) return network;
  const message = (err as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
  if (Array.isArray(message)) return message.join(' ');
  if (typeof message === 'string') return message;
  return fallback;
}

type PersonalForm = Record<keyof PersonalData, string>;

function personalForm(data?: PersonalData | null): PersonalForm {
  return {
    phone: data?.phone ?? '',
    birthDate: data?.birthDate ?? '',
    commune: data?.commune ?? '',
    emergencyName: data?.emergencyName ?? '',
    emergencyPhone: data?.emergencyPhone ?? '',
  };
}

export default function AccountPage() {
  const { user, login, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();
  const section = sectionFrom(useLocation().search);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileAttempt, setProfileAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [personal, setPersonal] = useState<PersonalForm>(personalForm());
  const [savingPersonal, setSavingPersonal] = useState(false);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const avatar = useMyAvatar();
  const avatarInput = useRef<HTMLInputElement>(null);

  const [emailPassword, setEmailPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [revokingSessions, setRevokingSessions] = useState(false);
  const [exporting, setExporting] = useState(false);
  const mobile = useMobileApp();

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        setLoading(true);
        setError(null);
        const me = await getMyProfile(profileAttempt > 0);
        if (!mounted) return;
        setProfile(me);
        setName(me.name);
        setEmail(me.email);
        setPersonal(personalForm(me.profile));
      } catch (e) {
        if (!mounted) return;
        const response = (e as { response?: { status?: number; headers?: Record<string, string> } }).response;
        const retry = response?.headers?.['retry-after'];
        const seconds = retry && /^\d+$/.test(retry) ? Number(retry) : NaN;
        setError(response?.status === 429
          ? `Hay demasiadas consultas al perfil. ${Number.isFinite(seconds) ? `Inténtalo en ${seconds} segundos.` : 'Espera un momento y vuelve a intentar.'}`
          : getNetworkErrorMessage(e) ?? 'No se pudo cargar el perfil.');
      } finally {
        if (mounted) setLoading(false);
      }
    }
    void load();
    return () => {
      mounted = false;
    };
  }, [profileAttempt]);

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const emailChanging = !!profile && email.trim().toLowerCase() !== profile.email.toLowerCase();
  const teachingProfile = profile?.role === 'PROFESSOR' ||
    !!profile?.dojos.some(dojo => dojo.role === 'PROFESSOR' || dojo.role === 'INSTRUCTOR');
  const showEmergencyContact = !teachingProfile &&
    (profile?.role === 'STUDENT' || profile?.role === 'GUARDIAN');

  const onSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setError(null);
    setSuccess(null);
    try {
      const result = await updateMyProfile({
        name: name.trim(),
        email: email.trim(),
        ...(emailChanging ? { currentPassword: emailPassword } : {}),
      });
      setEmailPassword('');
      login(result);
      setProfile(prev =>
        prev
          ? {
              ...prev,
              name: result.user.name,
              email: result.user.email,
            }
          : prev,
      );
      setSuccess('Perfil actualizado.');
    } catch (err) {
      setError(apiErrorMessage(err, 'No se pudo guardar el perfil.'));
    } finally {
      setSavingProfile(false);
    }
  };

  const onSavePersonal = async (e: FormEvent) => {
    e.preventDefault();
    setSavingPersonal(true);
    setError(null);
    setSuccess(null);
    try {
      const result = await updateMyProfile({
        phone: personal.phone.trim(),
        ...(profile?.canEditBirthDate !== false && personal.birthDate !== (profile?.profile?.birthDate ?? '') ? { birthDate: personal.birthDate } : {}),
        commune: personal.commune.trim(),
        ...(showEmergencyContact ? {
          emergencyName: personal.emergencyName.trim(),
          emergencyPhone: personal.emergencyPhone.trim(),
        } : {}),
      });
      login(result);
      if (result.user.profile) setPersonal(personalForm(result.user.profile));
      setProfile(prev => prev ? {
        ...prev,
        profile: result.user.profile ?? prev.profile,
        canEditBirthDate: result.user.canEditBirthDate ?? prev.canEditBirthDate,
      } : prev);
      setSuccess('Datos personales guardados.');
    } catch (err) {
      setError(apiErrorMessage(err, 'No se pudieron guardar tus datos.'));
    } finally {
      setSavingPersonal(false);
    }
  };

  const onPickAvatar = async (file: File | undefined) => {
    if (!file || !user) return;
    setSavingAvatar(true);
    setError(null);
    setSuccess(null);
    try {
      const dataUrl = await resizeToAvatar(file);
      await saveMyAvatar(dataUrl);
      setMyAvatarCache(user.sub, dataUrl);
      setSuccess('Foto actualizada.');
    } catch (err) {
      setError(
        err instanceof Error && !('isAxiosError' in err)
          ? err.message
          : apiErrorMessage(err, 'No se pudo guardar la foto.'),
      );
    } finally {
      setSavingAvatar(false);
      if (avatarInput.current) avatarInput.current.value = '';
    }
  };

  const onRemoveAvatar = async () => {
    if (!user) return;
    setSavingAvatar(true);
    setError(null);
    setSuccess(null);
    try {
      await removeMyAvatar();
      setMyAvatarCache(user.sub, null);
      setSuccess('Foto de perfil eliminada.');
    } catch (err) {
      setError(apiErrorMessage(err, 'No se pudo quitar la foto.'));
    } finally {
      setSavingAvatar(false);
    }
  };

  const onChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (newPassword !== confirmPassword) {
      setError('La confirmación de contraseña no coincide.');
      return;
    }

    setSavingPassword(true);
    try {
      await changeMyPassword({
        currentPassword,
        newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccess('Contraseña actualizada.');
    } catch (err) {
      setError(apiErrorMessage(err, 'No se pudo cambiar la contraseña.'));
    } finally {
      setSavingPassword(false);
    }
  };

  const onLogoutOthers = async () => {
    setRevokingSessions(true);
    setError(null);
    setSuccess(null);
    try {
      const tokens = await logoutOtherSessions();
      login(tokens);
      setSuccess('Sesiones cerradas en los demás dispositivos. La sesión actual permanece activa.');
    } catch (err) {
      setError(apiErrorMessage(err, 'No se pudieron cerrar las otras sesiones.'));
    } finally {
      setRevokingSessions(false);
    }
  };

  const onExportData = async () => {
    setExporting(true);
    setError(null);
    setSuccess(null);
    try {
      const data = await exportMyData();
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `dojirapp-datos-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setSuccess('Copia de los datos descargada en formato JSON.');
    } catch (err: unknown) {
      setError(apiErrorMessage(err, 'No se pudo exportar tus datos.'));
    } finally {
      setExporting(false);
    }
  };

  const setPersonalField = (key: keyof PersonalForm) => (e: { target: { value: string } }) =>
    setPersonal(prev => ({ ...prev, [key]: e.target.value }));

  if (!user) return null;
  if (loading) return <LoadingCard message="Cargando cuenta…" />;

  if (!profile) {
    return (
      <div className="stack">
        <PageHeader title="Mi cuenta" subtitle="No se pudo cargar tu perfil." />
        {error ? <div className="alert error">{error}</div> : null}
        <button className="button" type="button" onClick={() => setProfileAttempt(value => value + 1)}>
          Reintentar
        </button>
      </div>
    );
  }

  const memberSince = profile.createdAt
    ? new Date(profile.createdAt).toLocaleDateString('es-CL', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : '—';

  return (
    <div className="screen">
      <section className="heroCard profileHero" aria-label="Tu perfil">
        <button
          type="button"
          className="avatarEdit"
          onClick={() => avatarInput.current?.click()}
          disabled={savingAvatar}
          aria-label={avatar ? 'Cambiar foto' : 'Agregar foto'}
        >
          <span className="avatar large" aria-hidden="true">
            {avatar ? <img src={avatar} alt="" /> : initialsOf(profile.name || profile.email)}
          </span>
          <span className="avatarEdit-badge" aria-hidden="true">
            +
          </span>
        </button>
        <input
          ref={avatarInput}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          hidden
          onChange={e => void onPickAvatar(e.target.files?.[0])}
        />
        <div style={{ minWidth: 0 }}>
          <span className="heroKicker">{roleLabels[profile.role] ?? profile.role}</span>
          <h1 className="heroTitle">{profile.name || 'Mi cuenta'}</h1>
          <p style={{ margin: '2px 0 0', fontSize: 13, overflowWrap: 'anywhere' }}>
            {profile.email}
          </p>
          {savingAvatar ? (
            <p style={{ margin: '6px 0 0', fontSize: 13 }}>Guardando foto…</p>
          ) : avatar ? (
            <button
              type="button"
              className="heroLink"
              onClick={() => void onRemoveAvatar()}
            >
              Quitar foto
            </button>
          ) : null}
        </div>
      </section>

      <SectionTabs
        label="Secciones de la cuenta"
        items={ACCOUNT_SECTIONS.map(s => ({
          to: s.key === 'perfil' ? '/account' : `/account?seccion=${s.key}`,
          label: s.label,
          active: s.key === section,
        }))}
      />

      {error ? <div className="alert error">{error}</div> : null}
      {success ? <div className="alert success">{success}</div> : null}

      {section === 'telefono' ? (
        <>
          <section className="card stack">
            <h2 style={{ margin: 0 }}>Aplicación móvil</h2>
            {isNativeApp() ? (
              <>
                <p className="muted" style={{ marginTop: 0 }}>
                  Versión instalada{mobile?.shellVersion ? `: ${mobile.shellVersion}` : ' de Dojirapp'}.
                  {' '}El contenido se actualiza automáticamente. Recibirás un aviso cuando sea necesario instalar una nueva versión.
                </p>
                <button
                  className="button secondary"
                  type="button"
                  disabled={mobile?.checkingUpdate}
                  onClick={() => void mobile?.checkForUpdate(true)}
                >
                  {mobile?.checkingUpdate ? 'Buscando…' : 'Buscar actualización'}
                </button>
                {mobile?.updateMessage ? <p>{mobile.updateMessage}</p> : null}
              </>
            ) : (
              <>
                <p className="muted" style={{ marginTop: 0 }}>
                  Accede a Dojirapp desde la pantalla de inicio del teléfono. En iPhone, utiliza la opción de instalación
                  de Safari. En Android, consulta la guía para instalar la versión disponible.
                </p>
                <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
                  <button
                    className="button"
                    type="button"
                    onClick={() => mobile?.openInstallGuide()}
                  >
                    Ver instrucciones
                  </button>
                  <Link className="button secondary" to="/instalar">
                    Abrir la guía
                  </Link>
                </div>
              </>
            )}
          </section>

          <PushNoticesCard role={user.role} />
          <PushDiagnosticsCard admin={user.role === 'ADMIN'} />

          <BiometricLockCard />

          <section className="card stack">
            <h2 style={{ margin: 0 }}>Apariencia</h2>
            <div className="actionBar" role="group" aria-label="Tema">
              <button
                className={`button ${theme === 'light' ? '' : 'ghost'}`}
                type="button"
                aria-pressed={theme === 'light'}
                onClick={() => setTheme('light')}
              >
                Claro
              </button>
              <button
                className={`button ${theme === 'dark' ? '' : 'ghost'}`}
                type="button"
                aria-pressed={theme === 'dark'}
                onClick={() => setTheme('dark')}
              >
                Oscuro
              </button>
            </div>
          </section>
        </>
      ) : null}

      {section === 'perfil' ? (
        <>
          <section className="card stack">
            <h2 style={{ margin: 0 }}>Datos de acceso</h2>
            <p className="muted" style={{ marginTop: 0 }}>
              Rol: <strong>{roleLabels[profile.role] ?? profile.role}</strong>
              {' · '}Miembro desde {memberSince}
            </p>

            <form className="form" onSubmit={e => void onSaveProfile(e)}>
              <div className="formGrid">
                <label className="fieldLabel">
                  Nombre completo
                  <input
                    className="input"
                    value={name}
                    onChange={e => setName(e.target.value)}
                    minLength={2}
                    required
                    autoComplete="name"
                  />
                </label>
                <label className="fieldLabel">
                  Correo electrónico
                  <input
                    className="input"
                    type="email"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    required
                    autoComplete="email"
                  />
                </label>
                {emailChanging ? (
                  <label className="fieldLabel">
                    Contraseña actual
                    <input
                      className="input"
                      type="password"
                      value={emailPassword}
                      onChange={e => setEmailPassword(e.target.value)}
                      required
                      autoComplete="current-password"
                    />
                  </label>
                ) : null}
              </div>
              {emailChanging ? (
                <p className="muted" style={{ marginTop: 8 }}>
                  Recibirás un enlace para confirmar el nuevo correo y una notificación en el anterior.
                  Las sesiones de los demás dispositivos se cerrarán.
                </p>
              ) : null}
              <p className="muted" style={{ marginTop: 8 }}>
                {profile.role === 'STUDENT'
                  ? 'El nombre y el correo identifican tu cuenta. La escuela asigna el grado y la matrícula del alumno.'
                  : 'El nombre y el correo identifican tu cuenta.'}
              </p>
              <button
                className="button"
                type="submit"
                disabled={savingProfile}
                style={{ marginTop: 14 }}
              >
                {savingProfile ? 'Guardando…' : 'Guardar perfil'}
              </button>
            </form>
          </section>

          {teachingProfile ? <InstructorCredentialsCard /> : null}

          <section className="card stack">
            <div>
              <h2 style={{ margin: 0 }}>Datos personales</h2>
              <p className="muted" style={{ margin: '4px 0 0' }}>
                {teachingProfile || profile.role === 'ADMIN'
                  ? 'Estos datos son opcionales. Puedes actualizarlos o eliminarlos desde esta sección.'
                  : profile.role === 'GUARDIAN'
                    ? 'Estos datos opcionales corresponden al titular de la cuenta. La escuela puede consultar el teléfono y el contacto de emergencia. Los datos de cada alumno se gestionan en su ficha.'
                    : 'Estos datos son opcionales. La escuela consulta el teléfono y el contacto de emergencia para comunicarse contigo. La fecha de nacimiento permite determinar la edad para grados y torneos.'}
              </p>
            </div>
            {profile?.rut ? (
              <div>
                <div className="muted">RUT</div>
                <div style={{ fontWeight: 700, marginTop: 4 }}>{formatRut(profile.rut)}</div>
                <small className="muted">
                  {teachingProfile || profile.role === 'ADMIN'
                    ? 'RUT registrado en la cuenta. Solicita una corrección a soporte si existe un error.'
                    : 'La escuela registra el RUT durante la inscripción. Solicita una corrección al profesor si existe un error.'}
                </small>
              </div>
            ) : null}
            <form className="form" onSubmit={e => void onSavePersonal(e)}>
              <div className="formGrid">
                <label className="fieldLabel">
                  Teléfono
                  <input
                    className="input"
                    type="tel"
                    inputMode="tel"
                    value={personal.phone}
                    onChange={setPersonalField('phone')}
                    maxLength={20}
                    placeholder="+56 9 1234 5678"
                    autoComplete="tel"
                  />
                </label>
                <label className="fieldLabel">
                  Fecha de nacimiento
                  <input
                    className="input"
                    type="date"
                    value={personal.birthDate}
                    onChange={setPersonalField('birthDate')}
                    readOnly={profile?.canEditBirthDate === false}
                    max={new Date().toISOString().slice(0, 10)}
                    autoComplete="bday"
                  />
                  {profile?.canEditBirthDate === false && <small className="muted">Para corregirla, pide a tu apoderado que contacte a la escuela.</small>}
                </label>
                <label className="fieldLabel">
                  Comuna
                  <input
                    className="input"
                    value={personal.commune}
                    onChange={setPersonalField('commune')}
                    maxLength={60}
                    placeholder="Ej. Ñuñoa"
                  />
                </label>
              </div>
              {showEmergencyContact ? <>
                <h3 className="tileGroupTitle" style={{ marginTop: 16 }}>
                  Contacto de emergencia
                </h3>
                <div className="formGrid">
                <label className="fieldLabel">
                  Nombre y relación
                  <input
                    className="input"
                    value={personal.emergencyName}
                    onChange={setPersonalField('emergencyName')}
                    maxLength={80}
                    placeholder="Ej. Carolina Muñoz · Madre"
                  />
                </label>
                <label className="fieldLabel">
                  Teléfono
                  <input
                    className="input"
                    type="tel"
                    inputMode="tel"
                    value={personal.emergencyPhone}
                    onChange={setPersonalField('emergencyPhone')}
                    maxLength={20}
                    placeholder="+56 9 8765 4321"
                  />
                </label>
                </div>
                {profile.role === 'STUDENT' ? <p className="muted" style={{ marginTop: 8, fontSize: 13 }}>
                  Las restricciones de entrenamiento se registran en la ficha del alumno con la autorización correspondiente.
                  El acceso se limita al personal docente autorizado.
                </p> : null}
              </> : null}
              <button
                className="button"
                type="submit"
                disabled={savingPersonal}
                style={{ marginTop: 14 }}
              >
                {savingPersonal ? 'Guardando…' : 'Guardar datos'}
              </button>
            </form>
          </section>

          <section className="card stack">
            <h2 style={{ margin: 0 }}>Mis escuelas</h2>
            <Link className="button secondary" to="/funciones">Mis funciones y escuelas asignadas</Link>
            <Link className="button ghost" to="/buscar">Buscar en Dojirapp</Link>
            {!profile.dojos.length ? (
              <EmptyState
                icon={<IconDojo />}
                title="Sin escuelas"
                description="Las escuelas asociadas a tu cuenta aparecerán en esta sección."
              />
            ) : (
              <ul className="content-list">
                {profile.dojos.map(d => (
                  <li key={d.id}>
                    {profile.role === 'PROFESSOR' &&
                    (d.role === 'PROFESSOR' || d.role === 'INSTRUCTOR') ? (
                      <button
                        type="button"
                        className="listAction"
                        onClick={() => navigate(professorDojoPath(d.id))}
                      >
                        <span aria-hidden="true">
                          <IconDojo />
                        </span>{' '}
                        {d.name}
                        <span className="content-listItemMeta" style={{ marginLeft: 8 }}>
                          {dojoRoleLabels[d.role] ?? d.role}
                          {d.grade ? ` · ${d.grade.name}` : ''}
                        </span>
                      </button>
                    ) : profile.role === 'STUDENT' ? (
                      <button
                        type="button"
                        className="listAction"
                        onClick={() => navigate('/student')}
                      >
                        <span aria-hidden="true">
                          <IconDojo />
                        </span>{' '}
                        {d.name}
                        <span className="content-listItemMeta" style={{ marginLeft: 8 }}>
                          {dojoRoleLabels[d.role] ?? d.role}
                          {d.grade ? ` · ${d.grade.name}` : ' · Sin grado'}
                        </span>
                      </button>
                    ) : (
                      <div className="listAction" style={{ cursor: 'default' }}>
                        <span aria-hidden="true">
                          <IconDojo />
                        </span>{' '}
                        {d.name}
                        <span className="content-listItemMeta" style={{ marginLeft: 8 }}>
                          {dojoRoleLabels[d.role] ?? d.role}
                          {d.grade ? ` · ${d.grade.name}` : ''}
                        </span>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : null}

      {section === 'seguridad' ? (
        <>
          <section className="card stack">
            <h2 style={{ margin: 0 }}>Contraseña</h2>
            <form className="form" onSubmit={e => void onChangePassword(e)}>
              <div className="formGrid">
                <label className="fieldLabel">
                  Contraseña actual
                  <input
                    className="input"
                    type="password"
                    value={currentPassword}
                    onChange={e => setCurrentPassword(e.target.value)}
                    minLength={6}
                    required
                    autoComplete="current-password"
                  />
                </label>
                <label className="fieldLabel">
                  Nueva contraseña
                  <input
                    className="input"
                    type="password"
                    value={newPassword}
                    onChange={e => setNewPassword(e.target.value)}
                    minLength={MIN_PASSWORD_LENGTH}
                    required
                    autoComplete="new-password"
                  />
                </label>
                <label className="fieldLabel">
                  Confirmar nueva contraseña
                  <input
                    className="input"
                    type="password"
                    value={confirmPassword}
                    onChange={e => setConfirmPassword(e.target.value)}
                    minLength={MIN_PASSWORD_LENGTH}
                    required
                    autoComplete="new-password"
                  />
                </label>
              </div>
              <button
                className="button"
                type="submit"
                disabled={savingPassword}
                style={{ marginTop: 14 }}
              >
                {savingPassword ? 'Actualizando…' : 'Cambiar contraseña'}
              </button>
            </form>

            <div className="row" style={{ justifyContent: 'space-between', marginTop: 8, gap: 12 }}>
              <div>
                <div style={{ fontWeight: 700 }}>Otras sesiones</div>
                <p className="muted" style={{ margin: '4px 0 0' }}>
                  Finaliza el acceso en los demás dispositivos y mantiene activa la sesión actual.
                </p>
              </div>
              <button
                className="button secondary"
                type="button"
                disabled={revokingSessions}
                onClick={() => void onLogoutOthers()}
              >
                {revokingSessions ? 'Cerrando…' : 'Cerrar otras sesiones'}
              </button>
            </div>
          </section>

          <TwoFactorCard />
        </>
      ) : null}

      {section === 'privacidad' ? (
        <>
          <section className="card stack">
            <h2 style={{ margin: 0 }}>Mis datos</h2>
            <p className="muted" style={{ marginTop: 0 }}>
              Descarga una copia de los datos de tu cuenta. Para solicitar una rectificación,
              eliminación u oposición al tratamiento, utiliza el canal de ejercicio de derechos.
            </p>
            <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
              <button
                className="button secondary"
                type="button"
                disabled={exporting}
                onClick={() => void onExportData()}
              >
                {exporting ? 'Preparando…' : 'Descargar mis datos (JSON)'}
              </button>
              <Link className="button ghost" to="/privacy#derechos">
                Ejercer otros derechos
              </Link>
            </div>
          </section>

          <div className="actionList">
            <ActionRow to="/privacy" icon={<IconShield />} title="Política de privacidad" />
            <ActionRow to="/terminos" icon={<IconBook />} title="Términos" />
            <ActionRow to="/privacy#derechos" icon={<IconUser />} title="Ejercer derechos" />
          </div>
        </>
      ) : null}

      <button
        className="button secondary block large logoutButton"
        type="button"
        onClick={handleLogout}
      >
        <IconLogout /> Cerrar sesión
      </button>
      <p className="muted" style={{ textAlign: 'center', fontSize: 12, marginTop: -8 }}>
        Miembro desde {memberSince}
      </p>
    </div>
  );
}

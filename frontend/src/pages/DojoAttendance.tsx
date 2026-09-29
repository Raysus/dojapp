import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { getNetworkErrorMessage, useNetworkStatus } from '../hooks/useNetworkStatus';
import { getAttendanceForDate, markAttendance } from '../services/professor.service';
import {
  clearAttendanceDraft,
  loadAttendanceDraft,
  loadAttendanceRoster,
  saveAttendanceDraft,
  saveAttendanceRoster,
} from '../platform/attendanceDraft';
import {
  attendanceStatusLabel,
  cycleAttendanceMark,
  setAttendanceStatus,
} from '../platform/attendanceMark';
import { isNativeApp } from '../platform/native';
import { readTatamiPin, saveTatamiPin, tatamiPinMatches } from '../platform/tatamiPin';
import { professorDojoPath } from '../platform/routes';
import PageHeader from '../components/ui/PageHeader';
import StatCard from '../components/ui/StatCard';
import LoadingCard from '../components/ui/LoadingCard';
import EmptyState from '../components/ui/EmptyState';
import TatamiBoard from '../components/TatamiBoard';
import TatamiPinDialog from '../components/TatamiPinDialog';
import { IconDojo, IconUser } from '../components/icons';

type AttendanceRow = { userId: string; name: string; present: boolean; late: boolean };
type NamedRow = { userId: string; name: string; present?: boolean; late?: boolean };

function toISODate(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toRows(items: NamedRow[]): AttendanceRow[] {
  return items.map(item => ({
    userId: item.userId,
    name: item.name,
    present: Boolean(item.present) || Boolean(item.late),
    late: Boolean(item.late),
  }));
}

function rowClass(item: AttendanceRow) {
  if (item.late) return 'student-item late';
  if (item.present) return 'student-item present';
  return 'student-item';
}

export default function DojoAttendance() {
  const { dojoId } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tatami = searchParams.get('tatami') === '1';
  const online = useNetworkStatus();
  const [date, setDate] = useState<string>(() => toISODate(new Date()));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [pendingSync, setPendingSync] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<AttendanceRow[]>([]);
  const [pinMode, setPinMode] = useState<'setup' | 'exit' | null>(null);
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

  useEffect(() => {
    document.body.classList.toggle('tatami-open', tatami);
    return () => document.body.classList.remove('tatami-open');
  }, [tatami]);

  useEffect(() => {
    if (!tatami || !dojoId) return;
    const url = `/dojos/${dojoId}/attendance?tatami=1`;
    const onPop = () => {
      navigate(url, { replace: true });
      setPin('');
      setPinError(null);
      setPinMode('exit');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [tatami, dojoId, navigate]);

  useEffect(() => {
    if (!tatami || !isNativeApp()) return;
    let remove: (() => void) | undefined;
    void import('@capacitor/app')
      .then(async ({ App }) => {
        const handle = await App.addListener('backButton', () => {
          setPin('');
          setPinError(null);
          setPinMode('exit');
        });
        remove = () => {
          void handle.remove();
        };
      })
      .catch(() => undefined);
    return () => remove?.();
  }, [tatami]);

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        setLoading(true);
        setError(null);
        setSaved(false);

        const draft = dojoId ? await loadAttendanceDraft(dojoId, date) : null;
        const remember = async (rows: NamedRow[]) => {
          if (!dojoId || !rows.length) return;
          await saveAttendanceRoster(
            dojoId,
            rows.map(row => ({ userId: row.userId, name: row.name })),
          );
        };

        if (draft?.pendingSync && draft.items.length) {
          if (!mounted) return;
          setItems(toRows(draft.items));
          setPendingSync(true);
          await remember(draft.items);
          return;
        }

        if (!online) {
          if (draft?.items?.length) {
            if (!mounted) return;
            setItems(toRows(draft.items));
            setPendingSync(!!draft.pendingSync);
            await remember(draft.items);
            return;
          }
          const roster = dojoId ? await loadAttendanceRoster(dojoId) : null;
          if (!mounted) return;
          if (roster?.length) {
            setItems(toRows(roster));
            setPendingSync(false);
            return;
          }
          setError(
            'Sin conexión. Abre la lista una vez con internet para dejarla guardada en el teléfono.',
          );
          setItems([]);
          return;
        }

        const data = await getAttendanceForDate(dojoId!, date);
        if (!mounted) return;
        setItems(toRows(data));
        setPendingSync(false);
        await remember(data);
      } catch (e) {
        if (!mounted) return;
        const draft = dojoId ? await loadAttendanceDraft(dojoId, date) : null;
        if (draft?.items?.length) {
          setItems(toRows(draft.items));
          setPendingSync(!!draft.pendingSync);
          await saveAttendanceRoster(
            dojoId!,
            draft.items.map(row => ({ userId: row.userId, name: row.name })),
          );
          setError('Usando borrador local (no se pudo cargar del servidor).');
          return;
        }
        const roster = dojoId ? await loadAttendanceRoster(dojoId) : null;
        if (roster?.length) {
          setItems(toRows(roster));
          setPendingSync(false);
          setError('Sin conexión con el servidor. La lista es la última que quedó en el teléfono.');
          return;
        }
        setError(getNetworkErrorMessage(e) ?? 'No se pudo cargar la asistencia.');
      } finally {
        if (mounted) setLoading(false);
      }
    }
    if (dojoId) void load();
    return () => {
      mounted = false;
    };
  }, [dojoId, date, online]);

  useEffect(() => {
    if (!online || !pendingSync || !dojoId || !items.length) return;
    let cancelled = false;
    async function flush() {
      try {
        setSaving(true);
        await markAttendance(
          dojoId!,
          items.map(i => ({
            userId: i.userId,
            present: i.present,
            late: i.late,
            date,
          })),
        );
        if (cancelled) return;
        await clearAttendanceDraft(dojoId!, date);
        setPendingSync(false);
        setSaved(true);
        setError(null);
      } catch {
        // keep pending
      } finally {
        if (!cancelled) setSaving(false);
      }
    }
    void flush();
    return () => {
      cancelled = true;
    };
  }, [online, pendingSync, dojoId, date, items]);

  const presentCount = useMemo(
    () => items.filter(i => i.present || i.late).length,
    [items],
  );
  const lateCount = useMemo(() => items.filter(i => i.late).length, [items]);

  const persistDraft = (next: AttendanceRow[]) => {
    if (!dojoId) return;
    void saveAttendanceDraft({
      dojoId,
      date,
      items: next,
      updatedAt: new Date().toISOString(),
      pendingSync: true,
    });
    setPendingSync(true);
  };

  const cycle = (userId: string) => {
    setSaved(false);
    setItems(prev => {
      const next = prev.map(i =>
        i.userId === userId ? { ...i, ...cycleAttendanceMark(i) } : i,
      );
      persistDraft(next);
      return next;
    });
  };

  const mark = (userId: string, status: 'present' | 'absent' | 'late') => {
    setSaved(false);
    setItems(prev => {
      const next = prev.map(i =>
        i.userId === userId ? { ...i, ...setAttendanceStatus(status) } : i,
      );
      persistDraft(next);
      return next;
    });
  };

  const save = async () => {
    if (!dojoId) return;
    try {
      setSaving(true);
      setError(null);

      await saveAttendanceDraft({
        dojoId,
        date,
        items,
        updatedAt: new Date().toISOString(),
        pendingSync: true,
      });

      if (!online) {
        setPendingSync(true);
        setSaved(false);
        setError(null);
        return;
      }

      await markAttendance(
        dojoId,
        items.map(i => ({
          userId: i.userId,
          present: i.present,
          late: i.late,
          date,
        })),
      );
      await clearAttendanceDraft(dojoId, date);
      setPendingSync(false);
      setSaved(true);
    } catch (e) {
      setPendingSync(true);
      setError(
        getNetworkErrorMessage(e) ??
          'No se pudo guardar en el servidor. El borrador quedó guardado en este dispositivo.',
      );
    } finally {
      setSaving(false);
    }
  };

  const openTatami = () => {
    setPin('');
    setPinError(null);
    if (!readTatamiPin()) {
      setPinMode('setup');
      return;
    }
    setSearchParams({ tatami: '1' });
  };

  const addDigit = (digit: string) => {
    setPinError(null);
    setPin(current => (current.length >= 4 ? current : `${current}${digit}`));
  };

  useEffect(() => {
    if (pin.length !== 4 || !pinMode) return;
    if (pinMode === 'setup') {
      saveTatamiPin(pin);
      setPinMode(null);
      setPin('');
      setSearchParams({ tatami: '1' });
      return;
    }
    if (!tatamiPinMatches(pin)) {
      setPin('');
      setPinError('Ese código no es. Prueba otra vez.');
      return;
    }
    setPinMode(null);
    setPin('');
    setSearchParams({}, { replace: true });
  }, [pin, pinMode, setSearchParams]);

  const pinDialog = pinMode ? (
    <TatamiPinDialog
      mode={pinMode}
      pin={pin}
      error={pinError}
      onDigit={addDigit}
      onBackspace={() => {
        setPinError(null);
        setPin(current => current.slice(0, -1));
      }}
      onCancel={() => {
        setPinMode(null);
        setPin('');
        setPinError(null);
      }}
    />
  ) : null;

  if (tatami) {
    return (
      <>
        <TatamiBoard
          date={date}
          items={items}
          loading={loading}
          error={error}
          online={online}
          pendingSync={pendingSync}
          onMark={mark}
          onExit={() => {
            setPin('');
            setPinError(null);
            setPinMode('exit');
          }}
        />
        {pinDialog}
      </>
    );
  }

  return (
    <div className="stack">
      <PageHeader
        title="Asistencia"
        subtitle="Toca para ciclar ausente → presente → tarde. En el tatami dejas el teléfono en la puerta, con botones grandes."
        action={
          <Link className="link" to={dojoId ? professorDojoPath(dojoId) : '/professor'}>
            ← Volver
          </Link>
        }
      />

      <div className="card">
        <div className="stat-grid">
          <div>
            <label className="muted" htmlFor="attendance-date">
              Fecha
            </label>
            <input
              id="attendance-date"
              className="input"
              type="date"
              value={date}
              onChange={e => setDate(e.target.value)}
              style={{ marginTop: 8 }}
            />
          </div>
          <StatCard
            label="Presentes"
            value={`${presentCount}/${items.length}`}
            hint={lateCount ? `${lateCount} tarde` : 'Alumnos en clase'}
            accent="success"
          />
          <div className="attendanceActions">
            <button className="button" type="button" onClick={() => void save()} disabled={saving || loading}>
              {saving
                ? 'Guardando…'
                : !online
                  ? 'Guardar borrador offline'
                  : 'Guardar asistencia'}
            </button>
            <button
              className="button secondary"
              type="button"
              onClick={openTatami}
              disabled={loading || items.length === 0}
            >
              Pasar lista en el tatami
            </button>
          </div>
        </div>

        {!online ? (
          <p className="pill" style={{ marginTop: 12 }}>
            Sin conexión — los cambios se sincronizan al volver online
          </p>
        ) : null}
        {pendingSync ? (
          <p className="pill" style={{ marginTop: 12 }}>
            Borrador pendiente de sincronizar
          </p>
        ) : null}
        {saved ? <p className="pill" style={{ marginTop: 12 }}>Lista guardada correctamente</p> : null}
        {error ? (
          <p className="alert error" style={{ marginTop: 12 }} role="alert">
            {error}
          </p>
        ) : null}
      </div>

      {loading ? (
        <LoadingCard message="Cargando alumnos…" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<IconDojo />}
          title="Sin alumnos"
          description="Esta escuela no tiene alumnos registrados todavía. Pide a un admin que asigne alumnos."
        />
      ) : (
        <div className="card">
          <h3>Lista de alumnos</h3>
          <ul className="content-list attendanceGrid">
            {items.map(i => (
              <li key={i.userId} className={rowClass(i)}>
                <button
                  type="button"
                  className="attendanceRow"
                  onClick={() => cycle(i.userId)}
                >
                  <span className="attendanceRow-name">
                    <IconUser aria-hidden /> {i.name}
                  </span>
                  <span className={`pill attendance-status ${i.late ? 'late' : i.present ? 'present' : ''}`}>
                    {attendanceStatusLabel(i)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {pinDialog}
    </div>
  );
}

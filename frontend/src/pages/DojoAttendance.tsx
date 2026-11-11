import { useClock } from '../hooks/useClock';
import { useLayoutEffect } from 'react';
import ClassSessionStaffCard from '../components/ClassSessionStaffCard';
import SchoolCalendar from '../components/SchoolCalendar';
import { useAuth } from '../auth/AuthContext';
import { syncAttendanceDrafts } from '../services/attendanceSync.service';
import ClassClosurePanel from '../components/ClassClosurePanel';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { getNetworkErrorMessage, useNetworkStatus } from '../hooks/useNetworkStatus';
import { getAttendanceForDate } from '../services/professor.service';
import { getDojoSchedule } from '../services/schedule.service';
import {
  clearSyncedAttendanceDraft,
  listPendingAttendanceDrafts,
  ATTENDANCE_DRAFTS_CHANGED,
  loadAttendanceDraft,
  loadAttendanceRoster,
  loadAttendanceSession,
  loadScheduleCache,
  saveAttendanceDraft,
  saveAttendanceRoster,
  saveAttendanceSession,
  replaceAttendanceDraft,
  saveScheduleCache,
  type CachedClassSlot,
  type AttendanceDraft,
  type AttendanceDraftItem,
  type AttendanceBaseline,
} from '../platform/attendanceDraft';
import { type AttendanceReview } from '../platform/attendanceConflict';
import {
  pickDefaultSlot,
  slotTimeLabel,
  slotsForDate,
  weekdayLabel,
} from '../platform/schedule';
import {
  attendanceStatusLabel,
  cycleAttendanceMark,
  setAttendanceStatus,
} from '../platform/attendanceMark';
import { isNativeApp } from '../platform/native';
import { readTatamiPin, saveTatamiPin, tatamiPinMatches } from '../platform/tatamiPin';
import { schoolBack } from '../platform/routes';
import PageHeader from '../components/ui/PageHeader';
import StatCard from '../components/ui/StatCard';
import LoadingCard from '../components/ui/LoadingCard';
import EmptyState from '../components/ui/EmptyState';
import TatamiBoard from '../components/TatamiBoard';
import TatamiPinDialog from '../components/TatamiPinDialog';
import ClassPlanPanel from '../components/lessonPlan/ClassPlanPanel';
import AttendanceOfflinePreparation from '../components/AttendanceOfflinePreparation';
import AttendanceConflictReview from '../components/AttendanceConflictReview';
import ClassRequestsCard from '../components/ClassRequestsCard';
import { cacheClassPlan, cachedClassPlan } from '../platform/lessonPlan';
import { getClassPlan, type ClassPlan } from '../services/lessonPlans.service';
import { IconDojo, IconUser } from '../components/icons';

type Safety = {
  participation?: "ACTIVE" | "PENDING_CONSENTS" | "SUSPENDED";
  medicalNotes?: string | null;
  justified?: boolean;
  makeup?: boolean;
  emergencyName?: string | null;
  emergencyPhone?: string | null;
};
type AttendanceRow = Safety & AttendanceDraftItem & { late: boolean };
type NamedRow = Safety & {
  userId: string;
  name: string;
  present?: boolean;
  late?: boolean;
  regular?: boolean;
  version?: number | null;
  baseline?: AttendanceBaseline;
};

function toISODate(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Regulars of the class first, so the tatami list starts with who usually comes. */
function toRows(items: NamedRow[], safetyById?: Map<string, Safety>): AttendanceRow[] {
  const ordered = items.some(item => item.regular)
    ? [...items].sort((a, b) => Number(Boolean(b.regular)) - Number(Boolean(a.regular)))
    : items;
  return ordered.map(item => {
    const safety = safetyById?.get(item.userId);
    return {
      userId: item.userId,
      participation: item.participation ?? safety?.participation,
      name: item.name,
      present: Boolean(item.present) || Boolean(item.late),
      late: Boolean(item.late),
      justified: item.justified ?? safety?.justified,
      makeup: item.makeup ?? safety?.makeup,
      version: item.version,
      baseline: item.baseline ?? (item.version !== undefined ? { present: Boolean(item.present || item.late), late: Boolean(item.late) } : undefined),
      medicalNotes: item.medicalNotes ?? safety?.medicalNotes ?? null,
      emergencyName: item.emergencyName ?? safety?.emergencyName ?? null,
      emergencyPhone: item.emergencyPhone ?? safety?.emergencyPhone ?? null,
    };
  });
}

function draftItems(items: AttendanceRow[]) {
  return items.map(({ userId, name, present, late, version, baseline }) => ({ userId, name, present, late, version, baseline }));
}

function rowClass(item: AttendanceRow) {
  if (item.late) return 'student-item late';
  if (item.present) return 'student-item present';
  return 'student-item';
}

export default function DojoAttendance() {
  const { user } = useAuth();
  return <AttendanceScreen key={user?.sub} actorId={user?.sub ?? ''} />;
}

function AttendanceScreen({ actorId }: { actorId: string }) {
  const { dojoId } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tatami = searchParams.get('tatami') === '1';
  const online = useNetworkStatus();
  const [date, setDate] = useState<string>(() => /^\d{4}-\d{2}-\d{2}$/.test(searchParams.get('date') ?? '') ? searchParams.get('date')! : toISODate(new Date()));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [pendingSync, setPendingSync] = useState(false);
  const [demoReadOnly, setDemoReadOnly] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<AttendanceRow[]>([]);
  const [pinMode, setPinMode] = useState<'setup' | 'exit' | null>(() =>
    tatami && !readTatamiPin() ? 'setup' : null,
  );
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [slots, setSlots] = useState<CachedClassSlot[]>([]);
  const [scheduleReady, setScheduleReady] = useState(false);
  const now = useClock();
  const [slotSelection, setSlotSelection] = useState<{ date: string; value: string } | null>(null);
  const [requestedSelection] = useState(() => ({ date, slot: searchParams.get('slot') }));
  if (scheduleReady && slotSelection?.date !== date) {
    const list = slotsForDate(slots, date);
    const requested = requestedSelection.date === date ? requestedSelection.slot : null;
    const clock = new Date(now);
    const time = `${String(clock.getHours()).padStart(2, '0')}:${String(clock.getMinutes()).padStart(2, '0')}`;
    const value = requested === 'general' ? '' : requested && list.some(item => item.id === requested) ? requested : date === toISODate(clock) ? pickDefaultSlot(slots, date, time) : (list[0]?.id ?? '');
    setSlotSelection({ date, value });
  }
  const slotId = slotSelection?.date === date ? slotSelection.value : '';
  const setSlotId = (value: string) => setSlotSelection({ date, value });
  const [cacheRevision, setCacheRevision] = useState(0);
  const attendanceRevision = useRef(0);
  const syncInProgress = useRef(false);
  const [conflictReview, setConflictReview] = useState<{ draft: AttendanceDraft; review: AttendanceReview } | null>(null);
  const blockedReview = useRef(false);
  const activeSelection = useRef('');
  useLayoutEffect(() => { activeSelection.current = `${dojoId}:${date}:${slotId}`; }, [dojoId, date, slotId]);
  const [pendingDrafts, setPendingDrafts] = useState<AttendanceDraft[]>([]);
  const [syncingDraftKey, setSyncingDraftKey] = useState<string | null>(null);

  useEffect(() => {
    if (!dojoId) return;
    let alive = true;
    void (async () => {
      let list = await loadScheduleCache(dojoId);
      if (online) {
        try {
          list = await getDojoSchedule(dojoId);
          await saveScheduleCache(dojoId, list);
        } catch {
          // keep the cached schedule
        }
      }
      if (!alive) return;
      setSlots(list);
      setScheduleReady(true);
    })();
    return () => {
      alive = false;
    };
  }, [dojoId, online]);

  const currentSlot = slots.find(s => s.id === slotId) ?? null;
  const [classPlan, setClassPlanValue] = useState<ClassPlan | null>(null);

  const refreshPendingDrafts = useCallback(async () => {
    if (!dojoId) return;
    { const loadedValue = await listPendingAttendanceDrafts(dojoId); setPendingDrafts(loadedValue); }
  }, [dojoId]);

  useEffect(() => {
    const refresh = () => { void refreshPendingDrafts(); };
    refresh();
    window.addEventListener(ATTENDANCE_DRAFTS_CHANGED, refresh);
    window.addEventListener('storage', refresh);
    return () => { window.removeEventListener(ATTENDANCE_DRAFTS_CHANGED, refresh); window.removeEventListener('storage', refresh); };
  }, [refreshPendingDrafts]);

  useEffect(() => {
    if (!dojoId || !scheduleReady) return;
    let alive = true;
    void (async () => {
      const session = await loadAttendanceSession(dojoId, date, slotId).catch(() => null);
      const cached = session?.classPlan !== undefined ? session.classPlan : cachedClassPlan(dojoId, date, slotId);
      if (alive) setClassPlanValue(cached);
      if (!online) return;
      try {
        const fresh = await getClassPlan(dojoId, date, slotId);
        cacheClassPlan(dojoId, fresh);
        if (alive) setClassPlanValue(fresh);
      } catch {
        // keep the cached plan
      }
    })();
    return () => {
      alive = false;
    };
  }, [dojoId, date, slotId, online, scheduleReady, cacheRevision]);
  const slotsToday = useMemo(() => slotsForDate(slots, date), [slots, date]);
  const slotsOtherDays = useMemo(
    () => slots.filter(s => !slotsToday.some(t => t.id === s.id)),
    [slots, slotsToday],
  );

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

        const slot = slotId || undefined;
        const draft = dojoId ? await loadAttendanceDraft(dojoId, date, slot) : null;
        const roster = dojoId ? await loadAttendanceRoster(dojoId) : null;
        const session = dojoId ? await loadAttendanceSession(dojoId, date, slotId) : null;
        const safety = new Map([...(roster ?? []), ...(session?.items ?? [])].map(row => [row.userId, row]));
        const cachedSlot = slots.find(s => s.id === slotId);
        const fallbackRoster = roster?.filter(row => !cachedSlot?.rosterConfigured || cachedSlot.studentIds?.includes(row.userId));
        const remember = async (rows: AttendanceRow[]) => {
          if (!dojoId) return;
          await saveAttendanceSession({ dojoId, date, slotId, items: rows, savedAt: new Date().toISOString() });
          if (!slotId) await saveAttendanceRoster(dojoId, rows);
        };

        if (draft?.pendingSync && draft.items.length) {
          if (!mounted) return;
          const rows = toRows(draft.items, safety);
          setItems(rows);
          setPendingSync(true);
          return;
        }

        if (!online) {
          if (draft?.items?.length) {
            if (!mounted) return;
            const rows = toRows(draft.items, safety);
            setItems(rows);
            setPendingSync(!!draft.pendingSync);
            return;
          }
          if (!mounted) return;
          if (session) {
            setItems(toRows(session.items));
            setPendingSync(false);
            return;
          }
          if (fallbackRoster?.length) {
            setItems(toRows(fallbackRoster));
            setPendingSync(false);
            return;
          }
          setError(
            'Sin conexión. Abre la lista una vez con internet para dejarla guardada en el teléfono.',
          );
          setItems([]);
          return;
        }

        const data = await getAttendanceForDate(dojoId!, date, slotId);
        if (!mounted) return;
        const rows = toRows(data);
        setItems(rows);
        setPendingSync(false);
        try {
          await remember(rows);
        } catch {
          if (mounted) setError('La lista está actualizada, pero no se pudo guardar su copia sin conexión en este dispositivo.');
        }
      } catch (e) {
        if (!mounted) return;
        const draft = dojoId ? await loadAttendanceDraft(dojoId, date, slotId || undefined) : null;
        const roster = dojoId ? await loadAttendanceRoster(dojoId) : null;
        const session = dojoId ? await loadAttendanceSession(dojoId, date, slotId) : null;
        if (!mounted) return;
        const safety = new Map([...(roster ?? []), ...(session?.items ?? [])].map(row => [row.userId, row]));
        if (draft?.items?.length) {
          setItems(toRows(draft.items, safety));
          setPendingSync(!!draft.pendingSync);
          setError('Usando borrador local (no se pudo cargar del servidor).');
          return;
        }
        if (session) {
          setItems(toRows(session.items));
          setPendingSync(false);
          setError('Sin conexión con el servidor. Mostrando la copia guardada de esta fecha y clase.');
          return;
        }
        const cachedSlot = slots.find(s => s.id === slotId);
        const fallbackRoster = roster?.filter(row => !cachedSlot?.rosterConfigured || cachedSlot.studentIds?.includes(row.userId));
        if (fallbackRoster?.length) {
          setItems(toRows(fallbackRoster));
          setPendingSync(false);
          setError('Sin conexión con el servidor. La lista es la última que quedó en el teléfono.');
          return;
        }
        setError(getNetworkErrorMessage(e) ?? 'No se pudo cargar la asistencia.');
      } finally {
        if (mounted) setLoading(false);
      }
    }
    if (dojoId && scheduleReady && slotSelection?.date === date) void load();
    return () => {
      mounted = false;
    };
  }, [dojoId, date, online, slotId, scheduleReady, slotSelection?.date, slots, cacheRevision]);

  const syncPendingDrafts = useCallback(async () => {
    if (!online || !dojoId || syncInProgress.current || blockedReview.current) return;
    syncInProgress.current = true;
    setSaving(true);
    setError(null);
    setSyncingDraftKey('all');
    try {
      const result = await syncAttendanceDrafts(actorId, dojoId);
      if (result.conflict) {
        blockedReview.current = true;
        setConflictReview(result.conflict);
        setError('Hay cambios de otro dispositivo que necesitan revisión. Tus borradores siguen guardados.');
      } else if (result.error) setError(result.error);
      if (result.demoReadOnly) {
        setDemoReadOnly(true);
        setError('La escuela de ejemplo no admite cambios. Se descartó el borrador local.');
      }
      for (const received of result.accepted) {
        const selection = `${dojoId}:${received.date}:${received.slotId ?? ''}`;
        if (activeSelection.current !== selection) continue;
        const newer = await loadAttendanceDraft(dojoId, received.date, received.slotId);
        if (activeSelection.current !== selection) continue;
        setItems(previous => toRows(newer?.pendingSync ? newer.items : received.items, new Map(previous.map(row => [row.userId, row]))));
        setPendingSync(Boolean(newer?.pendingSync));
        setSaved(!newer?.pendingSync);
      }
      if (result.demoReadOnly) setCacheRevision(value => value + 1);
    } catch (e) {
      setError(getNetworkErrorMessage(e) ?? 'No se pudo sincronizar toda la asistencia pendiente. Se conservaron los borradores.');
    } finally {
      setSyncingDraftKey(null);
      syncInProgress.current = false;
      setSaving(false);
      await refreshPendingDrafts();
    }
  }, [online, dojoId, actorId, refreshPendingDrafts]);

  const resolveConflict = async (resolved: AttendanceDraftItem[]) => {
    if (!conflictReview) return;
    setSaving(true);
    try {
      const next = { ...conflictReview.draft, items: resolved, updatedAt: new Date().toISOString() };
      if (!await replaceAttendanceDraft(conflictReview.draft, next)) {
        setError('La copia local cambió durante la revisión. Vuelve a sincronizar para revisar su última versión.');
      } else {
        if (!resolved.length) await clearSyncedAttendanceDraft(next);
        setCacheRevision(value => value + 1);
        setError(null);
      }
      setConflictReview(null);
      blockedReview.current = false;
      await refreshPendingDrafts();
      await syncPendingDrafts();
    } catch {
      setError('No se pudo guardar la revisión. Las copias siguen disponibles.');
    } finally {
      setSaving(false);
    }
  };

  const pendingSignature = pendingDrafts.map(draft => `${draft.date}:${draft.slotId ?? ''}:${draft.updatedAt}`).join('|');
  useEffect(() => {
    if (!online || !pendingDrafts.length) return;
    const timer = window.setTimeout(() => void syncPendingDrafts(), 700);
    return () => window.clearTimeout(timer);
  }, [online, pendingDrafts.length, pendingSignature, syncPendingDrafts]);

  const presentCount = useMemo(
    () => items.filter(i => i.present || i.late).length,
    [items],
  );
  const lateCount = useMemo(() => items.filter(i => i.late).length, [items]);

  const persistDraft = (next: AttendanceRow[]) => {
    if (!dojoId) return;
    attendanceRevision.current += 1;
    void saveAttendanceDraft({
      dojoId,
      date,
      slotId: slotId || undefined,
      items: draftItems(next),
      updatedAt: new Date(Date.now() + attendanceRevision.current).toISOString(),
      pendingSync: true,
    }).then(async () => {
      setPendingSync(true);
      await refreshPendingDrafts();
    }).catch(() => {
      setError('No se pudo guardar el borrador en este dispositivo. Mantén la lista abierta e intenta de nuevo.');
    });
  };

  const cycle = (userId: string) => {
    const row = items.find((item) => item.userId === userId);
    if (row?.participation && row.participation !== "ACTIVE" && !row.present)
      return;
    if (demoReadOnly || blockedReview.current) return;
    setSaved(false);
    setItems(prev => {
      const next = prev.map(i =>
        i.userId === userId ? { ...i, ...cycleAttendanceMark(i) } : i,
      );
      persistDraft(next);
      return next;
    });
  };

  const mark = (userId: string, status: "present" | "absent" | "late") => {
    const row = items.find((item) => item.userId === userId);
    if (
      status !== "absent" &&
      row?.participation &&
      row.participation !== "ACTIVE"
    )
      return;
    if (demoReadOnly || blockedReview.current) return;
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
    if (!dojoId || blockedReview.current) return;
    attendanceRevision.current += 1;
    try {
      setSaving(true);
      setError(null);

      await saveAttendanceDraft({
        dojoId,
        date,
        slotId: slotId || undefined,
        items: draftItems(items),
        updatedAt: new Date(Date.now() + attendanceRevision.current).toISOString(),
        pendingSync: true,
      });
      await refreshPendingDrafts();
      setPendingSync(true);
      setSaved(false);
      if (online) await syncPendingDrafts();
    } catch (e) {
      setError(
        getNetworkErrorMessage(e) ??
          'No se pudo guardar el borrador en este dispositivo. Mantén la lista abierta e intenta de nuevo.',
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
    const next = pin.length >= 4 ? pin : `${pin}${digit}`;
    if (next.length !== 4 || !pinMode) { setPin(next); return; }
    if (pinMode === 'setup') {
      saveTatamiPin(next); setPinMode(null); setPin(''); setSearchParams({ tatami: '1' }); return;
    }
    if (!tatamiPinMatches(next)) { setPin(''); setPinError('Ese código no es. Prueba otra vez.'); return; }
    setPinMode(null); setPin(''); setSearchParams({}, { replace: true });
  };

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
        if (tatami && !readTatamiPin()) setSearchParams({}, { replace: true });
      }}
    />
  ) : null;

  const showStaffNotices = searchParams.get('ver') === 'avisos';
  const staffNotices = dojoId ? (
    <ClassRequestsCard key={`${dojoId}:${showStaffNotices}`} dojoId={dojoId} slots={slots} staff
      initiallyOpen={showStaffNotices} onChanged={() => setCacheRevision(value => value + 1)} />
  ) : null;

  if (tatami) {
    return (
      <>
        <TatamiBoard
          date={date}
          className={currentSlot ? `${currentSlot.name} · ${slotTimeLabel(currentSlot)}` : null}
          items={items}
          loading={loading}
          error={error}
          online={online}
          pendingSync={pendingSync}
          onMark={mark}
          onExit={() => {
            setPin('');
            setPinError(null);
            if (!readTatamiPin()) {
              setSearchParams({}, { replace: true });
              return;
            }
            setPinMode('exit');
          }}
          classPlan={classPlan}
          readOnly={demoReadOnly || Boolean(conflictReview)}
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
        back={schoolBack(dojoId)}
      />

      {dojoId && <SchoolCalendar key={dojoId} dojoId={dojoId} />}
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
            {slots.length ? (
              <>
                <label className="muted" htmlFor="attendance-class" style={{ display: 'block', marginTop: 12 }}>
                  Clase
                </label>
                <select
                  id="attendance-class"
                  className="input"
                  value={slotId}
                  onChange={e => setSlotId(e.target.value)}
                  style={{ marginTop: 8 }}
                >
                  {slotsToday.map(slot => (
                    <option key={slot.id} value={slot.id}>
                      {slot.name} · {slotTimeLabel(slot)}
                    </option>
                  ))}
                  {slotsOtherDays.length ? (
                    <optgroup label="Otros días">
                      {slotsOtherDays.map(slot => (
                        <option key={slot.id} value={slot.id}>
                          {weekdayLabel(slot.weekday)} · {slot.name} · {slotTimeLabel(slot)}
                        </option>
                      ))}
                    </optgroup>
                  ) : null}
                  <option value="">Lista del día (sin clase)</option>
                </select>
              </>
            ) : scheduleReady ? (
              <p className="muted" style={{ marginTop: 10 }}>
                ¿Tienes varias clases?{' '}
                <Link className="link" to={`/dojos/${dojoId}/horario`}>
                  Configura el horario semanal
                </Link>
              </p>
            ) : null}
          </div>
          <StatCard
            label="Presentes"
            value={`${presentCount}/${items.length}`}
            hint={lateCount ? `${lateCount} tarde` : 'Alumnos registrados en la escuela'}
            accent="success"
          />
          <div className="attendanceActions">
            <button className="button" type="button" onClick={() => void save()} disabled={saving || loading || demoReadOnly || Boolean(conflictReview)}>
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
        {demoReadOnly ? <p className="pill" style={{ marginTop: 12 }}>Modo de solo lectura</p> : null}
        {saved ? <p className="pill" style={{ marginTop: 12 }}>Lista guardada correctamente</p> : null}
        {error ? (
          <p className="alert error" style={{ marginTop: 12 }} role="alert">
            {error}
          </p>
        ) : null}
      </div>

      {dojoId && searchParams.get('ver') === 'avisos' ? staffNotices : null}
      {loading ? (
        <LoadingCard message="Cargando alumnos…" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<IconDojo />}
          title="Sin alumnos"
          description="Esta escuela no tiene alumnos registrados todavía."
          action={
            dojoId ? (
              <Link className="button" to={`/professor/dojos/${dojoId}/alumnos`}>
                Agregar alumnos
              </Link>
            ) : undefined
          }
        />
      ) : (
        <div className="card">
          <h3>{currentSlot ? `${currentSlot.name} · ${slotTimeLabel(currentSlot)}` : 'Lista de alumnos'}</h3>
          {currentSlot ? (
            <p className="muted">
              {!currentSlot.rosterConfigured
                ? 'Aún no se configuró un grupo para este horario: aparecen todos los alumnos de la escuela.'
                : 'Esta lista muestra únicamente a los alumnos asignados a este horario.'}
              {!currentSlot.rosterConfigured && items.some(i => i.present) ? ' Los presentes recientes aparecen primero.' : ''}
            </p>
          ) : null}
          <ul className="content-list attendanceGrid">
            {items.map(i => (
              <li key={i.userId} className={rowClass(i)}>
                <button
                  type="button"
                  className="attendanceRow"
                  onClick={() => cycle(i.userId)}
                  disabled={
                    demoReadOnly ||
                    Boolean(conflictReview) ||
                    (i.participation != null &&
                      i.participation !== "ACTIVE" &&
                      !i.present)
                  }
                >
                  <span className="attendanceRow-name">
                    <IconUser aria-hidden /> {i.name}
                    {i.participation && i.participation !== "ACTIVE" ? (
                      <span className="pill">
                        {i.participation === "SUSPENDED"
                          ? "Participación suspendida"
                          : "Faltan autorizaciones"}
                      </span>
                    ) : null}
                    {i.justified ? (
                      <span className="pill">Ausencia justificada</span>
                    ) : null}
                    {i.makeup ? (
                      <span className="pill">Recuperación</span>
                    ) : null}
                    {i.medicalNotes ? (
                      <span className="pill healthPill" title={i.medicalNotes}>
                        Salud
                      </span>
                    ) : null}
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
      {dojoId && searchParams.get('ver') !== 'avisos' ? staffNotices : null}
      {dojoId && !demoReadOnly && <ClassSessionStaffCard dojoId={dojoId} date={date} slotId={slotId} onIncorporate={id => {
        if (!items.some(item => item.userId === id)) { setError('Este alumno no está en la lista actual. Actualiza la sesión antes de incorporarlo.'); return; }
        mark(id, "present");
      }} />}
      <Link className="link" to="/sincronizacion">Abrir centro de sincronización</Link>

      {dojoId ? (
        <AttendanceOfflinePreparation
          dojoId={dojoId}
          date={date}
          online={online}
          onPrepared={day => {
            setSlots(day.slots);
            setCacheRevision(revision => revision + 1);
          }}
        />
      ) : null}

      {conflictReview ? <AttendanceConflictReview
        key={`${conflictReview.draft.date}:${conflictReview.draft.slotId}:${conflictReview.draft.updatedAt}`}
        review={conflictReview.review} date={conflictReview.draft.date} busy={saving}
        onResolve={resolved => void resolveConflict(resolved)}
      /> : null}

      {pendingDrafts.length ? (
        <section className="card" aria-labelledby="attendance-outbox-title">
          <div className="row between" style={{ gap: 12, flexWrap: 'wrap' }}>
            <div>
              <h3 id="attendance-outbox-title">Asistencias pendientes ({pendingDrafts.length})</h3>
              <p className="muted">Quedan guardadas en este dispositivo hasta confirmar la sincronización.</p>
            </div>
            <button
              className="button secondary"
              type="button"
              onClick={() => void syncPendingDrafts()}
              disabled={!online || saving || Boolean(conflictReview)}
            >
              {syncingDraftKey ? 'Sincronizando…' : online ? 'Sincronizar ahora' : 'Esperando conexión'}
            </button>
          </div>
          <ul className="content-list" style={{ marginTop: 12 }}>
            {pendingDrafts.map(draft => {
              const className = draft.slotId
                ? slots.find(slot => slot.id === draft.slotId)?.name ?? 'Clase archivada'
                : 'Lista del día';
              const key = `${draft.date}:${draft.slotId ?? ''}`;
              const updated = new Date(draft.updatedAt);
              const updatedLabel = Number.isNaN(updated.getTime())
                ? 'Hora desconocida'
                : updated.toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' });
              return (
                <li key={key} className="row between" style={{ gap: 12, flexWrap: 'wrap' }}>
                  <div>
                    <strong>{new Date(`${draft.date}T12:00:00`).toLocaleDateString('es-CL')} · {className}</strong>
                    <div className="muted">{draft.items.length} alumnos · Guardado {updatedLabel}</div>
                  </div>
                  <div className="row" style={{ gap: 8 }}>
                    <span className="pill">{syncingDraftKey === key ? 'Sincronizando' : 'Pendiente'}</span>
                    <button
                      className="button secondary"
                      type="button"
                      onClick={() => {
                        setSlotSelection({ date: draft.date, value: draft.slotId ?? '' });
                        setDate(draft.date);
                      }}
                    >
                      Abrir lista
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {dojoId && scheduleReady ? (
        <ClassPlanPanel
          dojoId={dojoId}
          date={date}
          slotId={slotId}
          value={classPlan}
          online={online}
          onChange={value => {
            cacheClassPlan(dojoId, value);
            setClassPlanValue(value);
          }}
        />
      ) : null}

      {dojoId && scheduleReady && !loading ? <ClassClosurePanel
        dojoId={dojoId} date={date} slotId={slotId} online={online}
        pendingAttendance={pendingSync || pendingDrafts.some(draft => draft.date === date && (draft.slotId ?? '') === slotId)}
        summary={{ total: items.length, present: presentCount, absent: items.length - presentCount, late: lateCount,
          justifiedAbsent: items.filter(row => row.justified && !row.present && !row.late).length,
          makeupExpected: items.filter(row => row.makeup).length, makeupPresent: items.filter(row => row.makeup && (row.present || row.late)).length }}
        planTitle={classPlan?.plan?.title} disabled={demoReadOnly || Boolean(conflictReview)}
      /> : null}
      {pinDialog}
    </div>
  );
}

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import DojoAttendance from './DojoAttendance';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { getAttendanceForDate, markAttendance } from '../services/professor.service';
import { getDojoSchedule } from '../services/schedule.service';
import { getClassPlan } from '../services/lessonPlans.service';
import {
  listPendingAttendanceDrafts, loadAttendanceDraft, saveAttendanceDraft,
  saveAttendanceRoster, saveScheduleCache,
} from '../platform/attendanceDraft';

vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ user: { sub: 'prof', role: 'PROFESSOR' } }) }));
vi.mock('../services/operationSession', () => ({ currentOperationActor: () => 'prof', operationToken: async () => 'test-token' }));
vi.mock('../services/operationSchools.service', () => ({ refreshOperationSchools: async () => [{ id: 'd1', name: 'Escuela' }], cachedOperationSchools: async () => [] }));
vi.mock('../services/classClosure.service', () => ({ getClassClosure: async () => ({ current: null, previous: null }) }));
vi.mock('../components/ClassSessionStaffCard', () => ({ default: () => null }));
vi.mock('../components/ClassClosurePanel', () => ({ default: () => null }));
vi.mock('../hooks/useNetworkStatus', () => ({ useNetworkStatus: vi.fn(), getNetworkErrorMessage: () => null }));
vi.mock('../services/professor.service', () => ({ getAttendanceForDate: vi.fn(), markAttendance: vi.fn() }));
vi.mock('../services/schedule.service', () => ({ getDojoSchedule: vi.fn() }));
vi.mock('../services/schoolOperations.service', () => ({
  readCalendar: vi.fn().mockResolvedValue([]),
  readVacationPeriods: vi.fn().mockResolvedValue([]),
  operationsPath: (id: string) => `/dojos/${id}/operations`,
  CALENDAR_CHANGED: 'dojirapp:calendar-changed',
}));
vi.mock('../services/lessonPlans.service', () => ({ getClassPlan: vi.fn() }));
vi.mock('../components/lessonPlan/ClassPlanPanel', () => ({ default: () => null }));

const slots = [{ id: 'kids', dojoId: 'd1', weekday: 2, startTime: '18:00', endTime: null, name: 'Infantil', studentIds: ['ana'], rosterConfigured: true }];
const draft = (date: string, slotId?: string) => ({
  dojoId: 'd1', date, slotId, updatedAt: `${date}T18:00:00.000Z`, pendingSync: true,
  items: [{ userId: 'ana', name: 'Ana', present: true }],
});

function renderPage() {
  return render(<MemoryRouter initialEntries={['/dojos/d1/attendance']}>
    <Routes><Route path="/dojos/:dojoId/attendance" element={<DojoAttendance />} /></Routes>
  </MemoryRouter>);
}

describe('offline attendance queue', () => {
  beforeEach(async () => {
    vi.mocked(useNetworkStatus).mockReturnValue(false);
    vi.mocked(getAttendanceForDate).mockResolvedValue([{ userId: 'ana', name: 'Ana', date: '2026-09-29', present: false }]);
    vi.mocked(markAttendance).mockReset().mockResolvedValue([]);
    vi.mocked(getDojoSchedule).mockResolvedValue(slots);
    vi.mocked(getClassPlan).mockImplementation(async (_, day, slotId = '') => ({ date: day, slotId, classMinutes: 60, plan: null, history: [] }));
    await saveScheduleCache('d1', slots);
    await saveAttendanceRoster('d1', [{ userId: 'ana', name: 'Ana' }]);
  });

  it('opens an older day-wide draft without selecting that day’s scheduled class', async () => {
    await saveAttendanceDraft(draft('2026-09-29'));
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Abrir lista' }));
    await waitFor(() => expect(screen.getByLabelText('Fecha')).toHaveValue('2026-09-29'));
    expect(screen.getByLabelText('Clase')).toHaveValue('');
    expect(await screen.findByRole('button', { name: /Ana\s*Presente/ })).toBeInTheDocument();
    expect(markAttendance).not.toHaveBeenCalled();
  });

  it('synchronizes older dates and classes automatically when connection returns', async () => {
    await saveAttendanceDraft(draft('2026-09-29', 'kids'));
    await saveAttendanceDraft(draft('2026-09-30'));
    const view = renderPage();
    expect(await screen.findByText('Asistencias pendientes (2)')).toBeInTheDocument();
    expect(markAttendance).not.toHaveBeenCalled();
    vi.mocked(useNetworkStatus).mockReturnValue(true);
    view.rerender(<MemoryRouter initialEntries={['/dojos/d1/attendance']}>
      <Routes><Route path="/dojos/:dojoId/attendance" element={<DojoAttendance />} /></Routes>
    </MemoryRouter>);
    await waitFor(() => expect(markAttendance).toHaveBeenCalledTimes(2), { timeout: 2500 });
    expect(markAttendance).toHaveBeenNthCalledWith(1, 'd1', [{ userId: 'ana', present: true, late: undefined, date: '2026-09-29', slotId: 'kids', expectedVersion: null }], 'test-token');
    expect(markAttendance).toHaveBeenNthCalledWith(2, 'd1', [{ userId: 'ana', present: true, late: undefined, date: '2026-09-30', slotId: '', expectedVersion: null }], 'test-token');
    await waitFor(async () => expect(await listPendingAttendanceDrafts('d1')).toEqual([]));
  });

  it('keeps the queue when the server rejects a synchronization', async () => {
    await saveAttendanceDraft(draft('2026-09-29', 'kids'));
    vi.mocked(useNetworkStatus).mockReturnValue(true);
    vi.mocked(markAttendance).mockRejectedValue(new Error('Network Error'));
    renderPage();
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Se conservaron los borradores'), { timeout: 2500 });
    expect(await listPendingAttendanceDrafts('d1')).toHaveLength(1);
    expect(screen.getByText('Asistencias pendientes (1)')).toBeInTheDocument();
  });

  it('uploads the latest edit if the roster changes during a manual save', async () => {
    let finishUpload: (() => void) | undefined;
    vi.mocked(useNetworkStatus).mockReturnValue(true);
    vi.mocked(markAttendance).mockImplementationOnce(() => new Promise(resolve => {
      finishUpload = () => resolve([]);
    }));
    renderPage();
    const student = await screen.findByRole('button', { name: /Ana\s*Ausente/ }, { timeout: 3000 });
    await userEvent.click(screen.getByRole('button', { name: 'Guardar asistencia' }));
    await waitFor(() => expect(markAttendance).toHaveBeenCalledTimes(1));
    fireEvent.click(student);
    const date = (screen.getByLabelText('Fecha') as HTMLInputElement).value;
    const slot = (screen.getByLabelText('Clase') as HTMLSelectElement).value;
    await waitFor(async () => expect((await loadAttendanceDraft('d1', date, slot || undefined))?.items[0].present).toBe(true));
    finishUpload!();
    await waitFor(() => expect(markAttendance).toHaveBeenCalledTimes(2));
    expect(markAttendance).toHaveBeenLastCalledWith('d1', [expect.objectContaining({ userId: 'ana', present: true })], 'test-token');
    await waitFor(async () => expect(await listPendingAttendanceDrafts('d1')).toEqual([]));
    expect(within(screen.getByRole('button', { name: /Ana\s*Presente/ })).getByText('Presente')).toBeInTheDocument();
  });

  it('prepares different class rosters and reopens their confirmed states without a connection', async () => {
    vi.mocked(useNetworkStatus).mockReturnValue(true);
    vi.mocked(getDojoSchedule).mockResolvedValue([...slots, {
      ...slots[0], id: 'adults', name: 'Adultos', studentIds: ['bruno'], startTime: '19:00',
    }]);
    vi.mocked(getAttendanceForDate).mockImplementation(async (_, day, slotId) => slotId === 'adults'
      ? [{ userId: 'bruno', name: 'Bruno', date: day!, present: false }]
      : [{ userId: 'ana', name: 'Ana', date: day!, present: true }]);
    const view = renderPage();
    // Select the fixture session explicitly: today's default group depends on the Chilean clock.
    await screen.findByRole('option', { name: /Infantil/ });
    fireEvent.change(screen.getByLabelText('Fecha'), { target: { value: '2026-09-29' } });
    fireEvent.change(screen.getByLabelText('Clase'), { target: { value: 'kids' } });
    await screen.findByRole('button', { name: /Ana\s*Presente/ });
    await userEvent.click(screen.getByRole('button', { name: 'Preparar jornada sin conexión' }));
    // Preparing a day also loads the synchronization bundle before storing its lists.
    expect(await screen.findByText(/Disponible sin conexión · 2 clases/, {}, { timeout: 3000 })).toBeInTheDocument();
    vi.mocked(useNetworkStatus).mockReturnValue(false);
    view.rerender(<MemoryRouter initialEntries={['/dojos/d1/attendance']}>
      <Routes><Route path="/dojos/:dojoId/attendance" element={<DojoAttendance />} /></Routes>
    </MemoryRouter>);
    await userEvent.selectOptions(screen.getByLabelText('Clase'), 'adults');
    expect(await screen.findByRole('button', { name: /Bruno\s*Ausente/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ana\s*Presente/ })).not.toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Clase'), 'kids');
    expect(await screen.findByRole('button', { name: /Ana\s*Presente/ })).toBeInTheDocument();
    expect(markAttendance).not.toHaveBeenCalled();
    expect(await listPendingAttendanceDrafts('d1')).toEqual([]);
  });

  it('requires a choice before sending a record changed by another device', async () => {
    vi.mocked(useNetworkStatus).mockReturnValue(true);
    let changed = false;
    vi.mocked(getAttendanceForDate).mockImplementation(async () => [{
      userId: 'ana', name: 'Ana', date: '2026-09-29', present: changed, late: changed, version: changed ? 2 : 1,
    }]);
    vi.mocked(markAttendance).mockImplementationOnce(async () => {
      changed = true;
      throw { response: { status: 409, data: { code: 'ATTENDANCE_CONFLICT' } } };
    }).mockResolvedValue([{ userId: 'ana', present: true, late: true, version: 3 }]);
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: /Ana\s*Ausente/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Guardar asistencia' }));
    expect(await screen.findByText('Revisar cambios de otro dispositivo')).toBeInTheDocument();
    expect(markAttendance).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Guardar revisión y sincronizar' })).toBeDisabled();
    await userEvent.click(screen.getByLabelText('Otro dispositivo: Tarde'));
    await userEvent.click(screen.getByRole('button', { name: 'Guardar revisión y sincronizar' }));
    await waitFor(() => expect(markAttendance).toHaveBeenCalledTimes(2));
    expect(markAttendance).toHaveBeenLastCalledWith('d1', [expect.objectContaining({ present: true, late: true, expectedVersion: 2 })], 'test-token');
    await waitFor(async () => expect(await listPendingAttendanceDrafts('d1')).toEqual([]));
  });

  it('restores pending marks after closing and reopening attendance without a connection', async () => {
    const first = renderPage();
    await userEvent.click(await screen.findByRole('button', { name: /Ana\s*Ausente/ }));
    await waitFor(async () => expect(await listPendingAttendanceDrafts('d1')).toHaveLength(1));
    first.unmount();
    renderPage();
    expect(await screen.findByRole('button', { name: /Ana\s*Presente/ })).toBeInTheDocument();
    expect(markAttendance).not.toHaveBeenCalled();
    expect(getAttendanceForDate).not.toHaveBeenCalled();
  });
});

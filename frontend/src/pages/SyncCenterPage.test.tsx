import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SyncCenterPage from './SyncCenterPage';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { saveAttendanceDraft } from '../platform/attendanceDraft';
import { attendanceSyncKey, schoolCacheKey, writeOperation } from '../platform/operationsStorage';
import { enqueueClassRequest, saveClassRequestTargets } from '../platform/classRequestsOffline';
import { saveClosureDraft } from '../platform/classClosureDraft';
import { syncAttendanceDrafts } from '../services/attendanceSync.service';
import { syncClassRequests } from '../services/classRequestsSync.service';

const auth = vi.hoisted(() => ({ user: { sub: 'prof', role: 'PROFESSOR' } }));
vi.mock('../auth/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../hooks/useNetworkStatus', () => ({ useNetworkStatus: vi.fn() }));
vi.mock('../services/attendanceSync.service', () => ({ syncAttendanceDrafts: vi.fn() }));
vi.mock('../services/classRequestsSync.service', () => ({ syncClassRequests: vi.fn() }));
vi.mock('../services/operationSchools.service', async () => {
  const store = await import('../platform/operationsStorage');
  return { cachedOperationSchools: (id: string) => store.readOperation(store.schoolCacheKey(id)), refreshOperationSchools: async () => [{ id: 'dojo', name: 'Escuela' }] };
});
const renderPage = () => render(<MemoryRouter><SyncCenterPage /></MemoryRouter>);
describe('synchronization center', () => {
  beforeEach(() => {
    auth.user = { sub: 'prof', role: 'PROFESSOR' };
    vi.mocked(useNetworkStatus).mockReturnValue(false);
    vi.mocked(syncAttendanceDrafts).mockResolvedValue({ accepted: [] });
    vi.mocked(syncClassRequests).mockResolvedValue(undefined);
  });
  it('reopens offline with pending lists, conflicts, closures and downloaded days', async () => {
    await writeOperation(schoolCacheKey('prof'), [{ id: 'dojo', name: 'Escuela' }]);
    await saveAttendanceDraft({ dojoId: 'dojo', date: '2026-10-15', slotId: 'kids', items: [{ userId: 'ana', name: 'Ana', present: true }], updatedAt: '', pendingSync: true });
    await writeOperation(attendanceSyncKey('prof', 'dojo', '2026-10-15', 'kids'), { dojoId: 'dojo', date: '2026-10-15', slotId: 'kids', state: 'conflict', at: '2026-10-15' });
    await saveClosureDraft({ actorId: 'prof', dojoId: 'dojo', updatedAt: '', input: { date: '2026-10-15', slotId: 'kids', worked: 'Kihon', nextClass: '', notes: '', expectedVersion: null, requestId: 'id' } });
    await writeOperation('prepared_operation_day:prof:dojo:2026-10-15', { dojoId: 'dojo', date: '2026-10-15', savedAt: '2026-10-15T12:00:00Z', sessions: [{ slotId: 'kids' }] });
    renderPage();
    expect(await screen.findByText(/Conflicto: necesita revisión/)).toBeInTheDocument();
    expect(screen.getByText('Borrador local · Requiere confirmación')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Abrir jornada' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Abrir lista y revisar' })).toHaveAttribute('href', '/dojos/dojo/attendance?date=2026-10-15&slot=kids');
    expect(screen.getByRole('button', { name: 'Sincronizar asistencias y avisos' })).toBeDisabled();
  });
  it('does not show another account’s school records or family notices', async () => {
    await writeOperation(schoolCacheKey('prof'), [{ id: 'dojo', name: 'Escuela privada' }]);
    await enqueueClassRequest('prof', 'dojo', 'ana', { date: '2026-10-15', reason: 'Motivo privado' });
    auth.user = { sub: 'parent', role: 'GUARDIAN' };
    await saveClassRequestTargets('parent', [{ dojoId: 'dojo2', dojoName: 'Escuela familiar', studentId: 'child', name: 'Tomás', slots: [] }]);
    await enqueueClassRequest('parent', 'dojo2', 'child', { date: '2026-10-16', reason: 'Viaje' });
    renderPage();
    expect(await screen.findByText('Tomás · Escuela familiar · 2026-10-16')).toBeInTheDocument();
    expect(screen.queryByText(/Escuela privada/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Motivo privado/)).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Cierres por confirmar' })).not.toBeInTheDocument();
  });
  it('uses the shared safe senders on explicit synchronization', async () => {
    vi.mocked(useNetworkStatus).mockReturnValue(true);
    renderPage();
    const button = screen.getByRole('button', { name: 'Sincronizar asistencias y avisos' });
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.click(button);
    expect(await screen.findByText(/Revisión de envíos terminada/)).toBeInTheDocument();
    expect(syncAttendanceDrafts).toHaveBeenCalledWith('prof', 'dojo');
    expect(syncClassRequests).toHaveBeenCalledWith('prof');
  });
});

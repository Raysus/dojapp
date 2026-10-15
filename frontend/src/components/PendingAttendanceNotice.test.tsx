import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PendingAttendanceNotice from './PendingAttendanceNotice';
import { clearAttendanceDraft, saveAttendanceDraft } from '../platform/attendanceDraft';

const auth = vi.hoisted(() => ({ role: 'PROFESSOR' }));
vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ user: { sub: 'sensei', role: auth.role } }) }));

const draft = { dojoId: 'd1', date: '2026-09-29', pendingSync: true, updatedAt: '', items: [{ userId: 'ana', name: 'Ana', present: true }] };

describe('pending attendance notice', () => {
  beforeEach(() => { auth.role = 'PROFESSOR'; });

  it('shows pending lists in the selected school and updates when they are cleared', async () => {
    await saveAttendanceDraft(draft);
    await saveAttendanceDraft({ ...draft, dojoId: 'other' });
    render(<MemoryRouter initialEntries={['/dojos/d1/horario']}><PendingAttendanceNotice /></MemoryRouter>);
    expect(await screen.findByRole('status')).toHaveTextContent('1 lista de asistencia pendiente');
    expect(screen.getByRole('link', { name: 'Revisar asistencias' })).toHaveAttribute('href', '/dojos/d1/attendance');
    await act(async () => { await clearAttendanceDraft('d1', draft.date); });
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
  });

  it('does not display staff draft notices in a student session', async () => {
    auth.role = 'STUDENT';
    await saveAttendanceDraft(draft);
    render(<MemoryRouter initialEntries={['/dojos/d1/horario']}><PendingAttendanceNotice /></MemoryRouter>);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

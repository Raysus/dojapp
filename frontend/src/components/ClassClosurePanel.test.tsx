import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ClassClosurePanel from './ClassClosurePanel';
import { getClassClosure, saveClassClosure, type ClassClosure } from '../services/classClosure.service';
import { loadClosureDraft } from '../platform/classClosureDraft';

vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ user: { sub: 'prof' } }) }));
vi.mock('../services/operationSession', () => ({ operationToken: async () => 'fixed-token' }));
vi.mock('../services/classClosure.service', () => ({ getClassClosure: vi.fn(), saveClassClosure: vi.fn() }));
const summary = { total: 2, present: 1, absent: 1, late: 0, justifiedAbsent: 0, makeupExpected: 1, makeupPresent: 1 };
const closure: ClassClosure = { id: 'closure', date: '2026-10-15', slotId: 'kids', worked: 'Kihon', nextClass: 'Kata', notes: '', version: 1, closedAt: '2026-10-15T20:00:00Z', closedBy: { name: 'Sensei' }, summary, planTitle: null };
const props = { dojoId: 'dojo', date: '2026-10-15', slotId: 'kids', online: true, pendingAttendance: false, summary };
describe('class closure form', () => {
  beforeEach(() => { vi.mocked(getClassClosure).mockResolvedValue({ current: null, previous: null }); vi.mocked(saveClassClosure).mockResolvedValue(closure); });
  it('keeps an offline draft across reopening without marking the class closed', async () => {
    const view = render(<ClassClosurePanel {...props} online={false} />);
    const field = await screen.findByLabelText('Contenido trabajado');
    await waitFor(() => expect(field).toBeEnabled());
    fireEvent.change(field, { target: { value: 'Kihon' } });
    await waitFor(async () => expect((await loadClosureDraft('prof', 'dojo', props.date, 'kids'))?.input.worked).toBe('Kihon'));
    expect(saveClassClosure).not.toHaveBeenCalled();
    view.unmount(); render(<ClassClosurePanel {...props} online={false} />);
    await waitFor(() => expect(screen.getByLabelText('Contenido trabajado')).toHaveValue('Kihon'));
    expect(screen.getByRole('button', { name: /Esperando conexión/ })).toBeDisabled();
  });
  it('prevents final confirmation while attendance is pending', async () => {
    render(<ClassClosurePanel {...props} pendingAttendance />);
    await waitFor(() => expect(screen.getByLabelText('Contenido trabajado')).toBeEnabled());
    fireEvent.change(screen.getByLabelText('Contenido trabajado'), { target: { value: 'Kihon' } });
    expect(screen.getByRole('button', { name: 'Confirmar cierre de clase' })).toBeDisabled();
  });
  it('discards only the local draft without changing a received closure', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<ClassClosurePanel {...props} online={false} />);
    await waitFor(() => expect(screen.getByLabelText('Contenido trabajado')).toBeEnabled());
    fireEvent.change(screen.getByLabelText('Contenido trabajado'), { target: { value: 'Borrador' } });
    await userEvent.click(screen.getByRole('button', { name: 'Descartar borrador local del cierre' }));
    expect(await screen.findByText('Borrador local descartado.')).toBeInTheDocument();
    expect(await loadClosureDraft('prof', 'dojo', props.date, 'kids')).toBeNull();
    expect(saveClassClosure).not.toHaveBeenCalled();
    confirm.mockRestore();
  });
  it('clears only a server-confirmed draft and shows the received revision', async () => {
    render(<ClassClosurePanel {...props} />);
    await waitFor(() => expect(screen.getByLabelText('Contenido trabajado')).toBeEnabled());
    fireEvent.change(screen.getByLabelText('Contenido trabajado'), { target: { value: 'Kihon' } });
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar cierre de clase' }));
    expect(await screen.findByText(/Cierre recibido por la escuela/)).toBeInTheDocument();
    expect(saveClassClosure).toHaveBeenCalledWith('dojo', expect.objectContaining({ worked: 'Kihon', expectedVersion: null }), 'fixed-token');
    expect(await loadClosureDraft('prof', 'dojo', props.date, 'kids')).toBeNull();
  });
  it('shows both versions and requires review before overwriting a changed closure', async () => {
    vi.mocked(saveClassClosure).mockRejectedValue({ response: { status: 409, data: { code: 'CLASS_CLOSURE_CONFLICT', message: 'Cierre cambiado' } } });
    render(<ClassClosurePanel {...props} />);
    await waitFor(() => expect(screen.getByLabelText('Contenido trabajado')).toBeEnabled());
    fireEvent.change(screen.getByLabelText('Contenido trabajado'), { target: { value: 'Mi trabajo local' } });
    vi.mocked(getClassClosure).mockResolvedValue({ current: closure, previous: null });
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar cierre de clase' }));
    expect(await screen.findByText('Cierre recibido en otro dispositivo')).toBeInTheDocument();
    expect(screen.getByLabelText('Contenido trabajado')).toHaveValue('Mi trabajo local');
    expect(screen.getByRole('button', { name: 'Confirmar revisión del cierre' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: /Revisé el cierre recibido/ }));
    await waitFor(async () => expect((await loadClosureDraft('prof', 'dojo', props.date, 'kids'))?.input.expectedVersion).toBe(1));
  });
});

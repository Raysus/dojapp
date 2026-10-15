import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ClassRequestsCard from './ClassRequestsCard';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { createClassRequest, listClassRequests, reviewClassRequest, type ClassRequest } from '../services/classRequests.service';
import { listQueuedClassRequests, saveClassRequestsCache } from '../platform/classRequestsOffline';
import { setCachedToken } from '../platform/token';
vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ user: { sub: 'parent', role: 'GUARDIAN' } }) }));
vi.mock('../hooks/useNetworkStatus', () => ({ useNetworkStatus: vi.fn() }));
vi.mock('../services/classRequests.service', () => ({ createClassRequest: vi.fn(), listClassRequests: vi.fn(), reviewClassRequest: vi.fn(), cancelClassRequest: vi.fn() }));
const request: ClassRequest = { id: 'n1', studentId: 's1', date: '2099-10-19', slotId: '', reason: 'Viaje familiar', status: 'JUSTIFIED', reviewNote: null,
  makeupDate: '2099-10-20', makeupSlotId: 'slot', makeupStatus: 'WAITLISTED', student: { name: 'Ana' }, createdBy: { name: 'Carolina' }, reviewedBy: null };
const renderCard = (staff = false) => render(<MemoryRouter><ClassRequestsCard dojoId="d1" studentId="s1" staff={staff} /></MemoryRouter>);
describe('absence and makeup requests', () => {
  beforeEach(() => {
    vi.resetAllMocks(); vi.mocked(useNetworkStatus).mockReturnValue(true); vi.mocked(listClassRequests).mockResolvedValue([]);
    setCachedToken(`header.${btoa(JSON.stringify({ sub: 'parent' }))}.signature`);
    vi.mocked(createClassRequest).mockImplementation(async () => { vi.mocked(listClassRequests).mockResolvedValue([request]); return request; });
  });
  it('opens the form and saves a notice without a connection', async () => {
    vi.mocked(useNetworkStatus).mockReturnValue(false);
    renderCard();
    expect(listClassRequests).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Avisar ausencia o solicitar recuperación' }));
    fireEvent.change(screen.getByLabelText('Fecha de ausencia'), { target: { value: '2099-10-19' } });
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'Viaje familiar' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar aviso sin conexión' }));
    await waitFor(() => expect(screen.getByText('Pendientes en este dispositivo')).toBeInTheDocument());
    expect(createClassRequest).not.toHaveBeenCalled();
    expect(await listQueuedClassRequests('parent')).toHaveLength(1);
  });
  it('submits the selected child with a persistent request identifier', async () => {
    renderCard();
    fireEvent.click(screen.getByRole('button', { name: 'Avisar ausencia o solicitar recuperación' }));
    fireEvent.change(screen.getByLabelText('Fecha de ausencia'), { target: { value: '2099-10-19' } });
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'Viaje familiar' } });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Enviar aviso al instructor' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Enviar aviso al instructor' }));
    await waitFor(() => expect(createClassRequest).toHaveBeenCalledWith('d1', expect.objectContaining({ studentId: 's1', date: '2099-10-19', slotId: '', reason: 'Viaje familiar', clientRequestId: expect.any(String) }), expect.any(String)));
    await waitFor(async () => expect(await listQueuedClassRequests('parent')).toHaveLength(0));
  });
  it('reads the correct child cache offline and disables server cancellation', async () => {
    vi.mocked(useNetworkStatus).mockReturnValue(false);
    await saveClassRequestsCache('parent', 'd1', 's1', [request]);
    await saveClassRequestsCache('other-account', 'd1', 's1', [{ ...request, reason: 'Privado de otra cuenta' }]);
    renderCard(); fireEvent.click(screen.getByRole('button', { name: 'Avisar ausencia o solicitar recuperación' }));
    expect(await screen.findByText('Viaje familiar')).toBeInTheDocument();
    expect(screen.queryByText('Privado de otra cuenta')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancelar aviso' })).toBeDisabled();
  });
  it('lets staff review a waiting makeup and refresh the attendance list', async () => {
    vi.mocked(listClassRequests).mockResolvedValue([request]);
    const changed = vi.fn();
    render(<MemoryRouter><ClassRequestsCard dojoId="d1" staff onChanged={changed} /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Avisos de ausencia y recuperaciones' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Revisar cupo' }));
    await waitFor(() => expect(reviewClassRequest).toHaveBeenCalledWith('d1', 'n1', { status: 'JUSTIFIED', note: undefined }));
    await waitFor(() => expect(changed).toHaveBeenCalled());
  });
});

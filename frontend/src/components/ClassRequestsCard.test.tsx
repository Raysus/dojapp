import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ClassRequestsCard from './ClassRequestsCard';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { createClassRequest, listClassRequests, reviewClassRequest, type ClassRequest } from '../services/classRequests.service';
vi.mock('../hooks/useNetworkStatus', () => ({ useNetworkStatus: vi.fn() }));
vi.mock('../services/classRequests.service', () => ({ createClassRequest: vi.fn(), listClassRequests: vi.fn(), reviewClassRequest: vi.fn(), cancelClassRequest: vi.fn() }));
const request: ClassRequest = { id: 'n1', studentId: 's1', date: '2099-10-19', slotId: '', reason: 'Viaje familiar', status: 'JUSTIFIED', reviewNote: null,
  makeupDate: '2099-10-20', makeupSlotId: 'slot', makeupStatus: 'WAITLISTED', student: { name: 'Ana' }, createdBy: { name: 'Carolina' }, reviewedBy: null };
describe('absence and makeup requests', () => {
  beforeEach(() => { vi.resetAllMocks(); vi.mocked(useNetworkStatus).mockReturnValue(true); vi.mocked(listClassRequests).mockResolvedValue([]); });
  it('does not send requests before opening and disables submission offline', () => {
    vi.mocked(useNetworkStatus).mockReturnValue(false);
    render(<ClassRequestsCard dojoId="d1" studentId="s1" />);
    expect(screen.getByRole('button', { name: 'Avisar ausencia o solicitar recuperación' })).toBeDisabled();
    expect(listClassRequests).not.toHaveBeenCalled();
  });
  it('submits the selected child and absence without marking attendance', async () => {
    render(<ClassRequestsCard dojoId="d1" studentId="s1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Avisar ausencia o solicitar recuperación' }));
    fireEvent.change(screen.getByLabelText('Fecha de ausencia'), { target: { value: '2099-10-19' } });
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'Viaje familiar' } });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Enviar aviso al instructor' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Enviar aviso al instructor' }));
    await waitFor(() => expect(createClassRequest).toHaveBeenCalledWith('d1', { studentId: 's1', date: '2099-10-19', slotId: '', reason: 'Viaje familiar' }));
  });
  it('lets staff review a waiting makeup and refresh the attendance list', async () => {
    vi.mocked(listClassRequests).mockResolvedValue([request]);
    const changed = vi.fn();
    render(<ClassRequestsCard dojoId="d1" staff onChanged={changed} />);
    fireEvent.click(screen.getByRole('button', { name: 'Avisos de ausencia y recuperaciones' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Revisar cupo' }));
    await waitFor(() => expect(reviewClassRequest).toHaveBeenCalledWith('d1', 'n1', { status: 'JUSTIFIED', note: undefined }));
    await waitFor(() => expect(changed).toHaveBeenCalled());
    expect(screen.getByText('Avisó: Carolina')).toBeInTheDocument();
  });
});

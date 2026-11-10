import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ClassParticipationCard } from './ClassParticipationCard';
import StaffCard from './ClassSessionStaffCard';
import {
  checkinClass,
  confirmClass,
  createClassQr,
  listClassIntentions,
  reviewClassSession,
} from '../services/classParticipation.service';
vi.mock('../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => true }));
vi.mock('../services/classParticipation.service', () => ({
  checkinClass: vi.fn(),
  confirmClass: vi.fn(),
  createClassQr: vi.fn(),
  listClassIntentions: vi.fn(),
  reviewClassSession: vi.fn(),
}));
const session = {
  slotId: 'slot',
  date: '2026-10-26',
  name: 'Karate',
  startTime: '18:00',
  closesAt: '2026-10-26T20:30:00Z',
  open: true,
  confirmation: null,
};
describe('class intentions and QR review', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
    vi.mocked(listClassIntentions).mockResolvedValue({ canAct: true, sessions: [session] });
  });
  it('sends an explicit intention and displays server deadline errors', async () => {
    vi.mocked(confirmClass).mockRejectedValue({
      isAxiosError: true,
      response: { data: { message: 'El plazo terminó' } },
    });
    render(<ClassParticipationCard dojoId="school" studentId="child" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Asistiré' }));
    expect(confirmClass).toHaveBeenCalledWith('school', 'child', session, true);
    expect(await screen.findByRole('alert')).toHaveTextContent('El plazo terminó');
  });
  it('requires a selected authorized child before sending the fragment token', async () => {
    window.history.replaceState(null, '', '/avisos#checkin=opaque-code&dojo=school');
    vi.mocked(checkinClass).mockResolvedValue({ received: true, message: 'El docente revisará la llegada' });
    render(<ClassParticipationCard dojoId="school" studentId="child" />);
    const button = await screen.findByRole('button', { name: 'Registrar llegada con QR para este alumno' });
    await waitFor(() => expect(button).toBeEnabled());
    expect(checkinClass).not.toHaveBeenCalled();
    await userEvent.click(button);
    expect(checkinClass).toHaveBeenCalledWith('child', 'opaque-code');
    await waitFor(() => expect(window.location.hash).toBe(''));
  });
  it('prevents actions from a read-only minor account', async () => {
    vi.mocked(listClassIntentions).mockResolvedValue({ canAct: false, sessions: [{ ...session, open: false }] });
    render(<ClassParticipationCard dojoId="school" studentId="child" />);
    expect(await screen.findByText('Tu apoderado adulto puede confirmar desde su cuenta.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Asistiré' })).not.toBeInTheDocument();
  });
  it('shows a justified absence as the current state and keeps the guardian confirmation in history', async () => {
    vi.mocked(listClassIntentions).mockResolvedValue({ canAct: false, sessions: [{
      ...session, open: false, absenceJustified: true,
      confirmation: { attending: true, version: 2, stale: false, byGuardian: true },
    }] });
    render(<ClassParticipationCard dojoId="school" studentId="child" />);
    expect(await screen.findByText('Ausencia justificada')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Asistiré' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByText('Confirmación anterior'));
    expect(screen.getByText('Tu apoderado indicó que asistirías.')).toBeVisible();
  });
  it('requires teacher incorporation before a QR arrival is recorded as attendance', async () => {
    vi.mocked(reviewClassSession).mockResolvedValue({
      closesAt: session.closesAt,
      confirmations: [],
      checkins: [{ studentId: 'child', name: 'Ana', createdAt: '2026-10-26T20:50:00Z' }],
    });
    vi.mocked(createClassQr).mockResolvedValue({ svg: '<svg/>', expiresAt: '2026-10-26T20:52:00Z' });
    const incorporate = vi.fn();
    render(<StaffCard dojoId="school" date="2026-10-26" slotId="slot" onIncorporate={incorporate} />);
    const button = await screen.findByRole('button', { name: 'Incorporar al borrador de presentes' });
    expect(incorporate).not.toHaveBeenCalled();
    await userEvent.click(button);
    expect(incorporate).toHaveBeenCalledWith('child');
    await userEvent.click(screen.getByRole('button', { name: 'Generar o renovar QR de llegada' }));
    expect(await screen.findByAltText('QR de llegada a esta clase')).toBeInTheDocument();
  });
});

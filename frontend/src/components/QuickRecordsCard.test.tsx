import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import QuickRecordsCard from './QuickRecordsCard';
import { api } from '../api/axios';
vi.mock('./NoteTemplates',()=>({default:()=>null}));
vi.mock('../api/axios', () => ({ api: { get: vi.fn(), post: vi.fn() } }));
vi.mock('../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => true }));
vi.mock('./FamilyPaymentManager', () => ({
  default: () => <p>Gestión de pagos existentes</p>,
}));
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.get).mockImplementation(async (path) =>
    String(path).endsWith('/people')
      ? {
          data: {
            students: [{ id: 'student', name: 'Alumno de prueba' }],
            slots: [],
          },
        }
      : {
          data: [
            {
              id: 'note',
              kind: 'OBSERVATION',
              date: '2026-10-27',
              note: 'Observación anterior persistida',
            },
          ],
        },
  );
  vi.mocked(api.post).mockResolvedValue({ data: { id: 'record' } });
});
describe('quick records', () => {
  it('loads only when opened and preserves membership boundaries for payments', async () => {
    render(<QuickRecordsCard dojoId="dojo" canManage={false} />);
    expect(api.get).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Registro rápido' }));
    await screen.findByRole('option', { name: 'Alumno de prueba' });
    expect(
      screen.queryByRole('option', { name: 'Pago o abono recibido' }),
    ).not.toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith('/dojos/dojo/quick-records/people');
    fireEvent.change(screen.getByLabelText('Alumno'), {
      target: { value: 'student' },
    });
    await screen.findByText('Observación anterior persistida');
    expect(api.get).toHaveBeenCalledWith('/dojos/dojo/quick-records', {
      params: { studentId: 'student' },
    });
  });
  it('retries a failed observation with the same request ID', async () => {
    vi.mocked(api.post).mockRejectedValueOnce(new Error('network'));
    render(<QuickRecordsCard dojoId="dojo" canManage />);
    fireEvent.click(screen.getByRole('button', { name: 'Registro rápido' }));
    await screen.findByRole('option', { name: 'Alumno de prueba' });
    fireEvent.change(screen.getByLabelText('Alumno'), {
      target: { value: 'student' },
    });
    fireEvent.change(screen.getByLabelText('Observación'), {
      target: { value: 'Revisar objetivo de la próxima clase' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar registro' }));
    await screen.findByRole('alert');
    const first = vi.mocked(api.post).mock.calls[0][1];
    fireEvent.click(screen.getByRole('button', { name: 'Guardar registro' }));
    await screen.findByText('Observación registrada para el equipo docente.');
    expect(vi.mocked(api.post).mock.calls[1][1]).toEqual(first);
  });
  it('reuses the existing payment manager for the school owner', async () => {
    render(<QuickRecordsCard dojoId="dojo" canManage />);
    fireEvent.click(screen.getByRole('button', { name: 'Registro rápido' }));
    fireEvent.change(screen.getByLabelText('Tipo de registro'), {
      target: { value: 'PAYMENT' },
    });
    await waitFor(() =>
      expect(
        screen.getByText('Gestión de pagos existentes'),
      ).toBeInTheDocument(),
    );
  });
});

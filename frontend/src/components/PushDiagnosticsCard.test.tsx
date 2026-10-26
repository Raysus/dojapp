import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PushDiagnosticsCard from './PushDiagnosticsCard';
import { api } from '../api/axios';
vi.mock('../api/axios', () => ({ api: { get: vi.fn() } }));
vi.mock('../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => true }));
describe('private push diagnostics', () => {
  beforeEach(() => {
    vi.mocked(api.get).mockResolvedValue({
      data: { rows: [], summary: [], nextCursor: null, meaning: 'Provider acceptance is not delivery' },
    });
  });
  it('requests only the current account by default and does not offer administrative access', async () => {
    render(<PushDiagnosticsCard admin={false} />);
    await screen.findByText(/No hay intentos registrados/);
    expect(api.get).toHaveBeenCalledWith('/push/diagnostics', { params: { scope: 'mine', cursor: undefined } });
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.getByText(/no confirma que el teléfono recibió/)).toBeInTheDocument();
  });
  it('changes scope only through the administrator control and displays API failures', async () => {
    render(<PushDiagnosticsCard admin />);
    await screen.findByText(/No hay intentos registrados/);
    vi.mocked(api.get).mockRejectedValueOnce(new Error('unavailable'));
    await userEvent.click(screen.getByRole('checkbox'));
    await waitFor(() =>
      expect(api.get).toHaveBeenLastCalledWith('/push/diagnostics', { params: { scope: 'all', cursor: undefined } }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo consultar el diagnóstico.');
  });
});

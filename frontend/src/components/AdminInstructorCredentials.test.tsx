import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AdminInstructorCredentials from './AdminInstructorCredentials';
import * as users from '../services/users.service';

vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ user: { sub: 'admin-1', role: 'ADMIN' } }) }));
vi.mock('../services/users.service', () => ({
  listInstructorCredentials: vi.fn(), reviewInstructorCredentials: vi.fn(), getInstructorDocumentForReview: vi.fn(),
}));

const document = { name: 'certificado.pdf', mime: 'application/pdf', size: 1024, uploadedAt: '2026-10-24T12:00:00Z' };
const item = (patch: Partial<users.AdminInstructorCredential> = {}): users.AdminInstructorCredential => ({
  user: { id: 'teacher-1', name: 'Profesora Andrea', email: 'profesora@example.com' },
  grade: '3.er dan', discipline: 'Karate', awardingBody: 'Federación', status: 'PENDING',
  version: 'version-1', createdAt: '2026-10-24T12:00:00Z', updatedAt: '2026-10-24T12:00:00Z',
  document, reviewNote: null, reviewedAt: null, ...patch,
});
const queue = (items = [item()], total = items.length) => ({ items, total, page: 1, pageSize: 25 });
async function openQueue() {
  render(<AdminInstructorCredentials />);
  await userEvent.click(screen.getByText('Acreditaciones de profesores'));
  await waitFor(() => expect(users.listInstructorCredentials).toHaveBeenCalled());
}
async function openDetail() {
  await openQueue();
  await userEvent.click(await screen.findByRole('button', { name: 'Ver antecedentes' }));
}

describe('AdminInstructorCredentials', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    vi.mocked(users.listInstructorCredentials).mockResolvedValue(queue());
    vi.mocked(users.reviewInstructorCredentials).mockResolvedValue({ user: item().user, credential: item({ status: 'VERIFIED' }) });
  });
  afterEach(() => vi.restoreAllMocks());

  it('only loads the private queue when the administrator expands it', async () => {
    render(<AdminInstructorCredentials />);
    expect(users.listInstructorCredentials).not.toHaveBeenCalled();
    await userEvent.click(screen.getByText('Acreditaciones de profesores'));
    expect(await screen.findByText('Profesora Andrea')).toBeInTheDocument();
    expect(users.listInstructorCredentials).toHaveBeenCalledWith({ status: 'PENDING', page: 1 });
    await userEvent.click(screen.getByRole('button', { name: 'Ver antecedentes' }));
    expect(screen.getByRole('heading', { name: 'Antecedentes de Profesora Andrea' })).toBeInTheDocument();
    expect(screen.getByText('profesora@example.com')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar detalle' }));
    expect(screen.queryByRole('heading', { name: 'Antecedentes de Profesora Andrea' })).not.toBeInTheDocument();
  });

  it('validates review notes and submits a versioned verification', async () => {
    await openDetail();
    const note = screen.getByLabelText('Observaciones para el profesor');
    fireEvent.change(note, { target: { value: '  ' } });
    fireEvent.submit(note.closest('form')!);
    expect(await screen.findByRole('alert')).toHaveTextContent('al menos 3 caracteres');
    expect(users.reviewInstructorCredentials).not.toHaveBeenCalled();
    fireEvent.change(note, { target: { value: ' Certificado validado. ' } });
    await userEvent.click(screen.getByRole('button', { name: 'Registrar revisión' }));
    expect(users.reviewInstructorCredentials).toHaveBeenCalledWith('teacher-1', {
      expectedVersion: 'version-1', status: 'VERIFIED', note: 'Certificado validado.',
    });
    expect(await screen.findByText('Revisión registrada. El grado figura como verificado.')).toBeInTheDocument();
    await waitFor(() => expect(users.listInstructorCredentials).toHaveBeenCalledTimes(2));
  });

  it('can request a corrected document and retains the previous review note', async () => {
    vi.mocked(users.listInstructorCredentials).mockResolvedValue(queue([item({ status: 'REUPLOAD', reviewNote: 'Falta el sello.' })]));
    await openDetail();
    expect(screen.getByText('Falta el sello.')).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Resultado de la revisión'), 'REUPLOAD');
    fireEvent.change(screen.getByLabelText('Observaciones para el profesor'), { target: { value: 'Adjunta el sello legible.' } });
    await userEvent.click(screen.getByRole('button', { name: 'Registrar revisión' }));
    expect(users.reviewInstructorCredentials).toHaveBeenCalledWith('teacher-1', expect.objectContaining({ status: 'REUPLOAD' }));
    expect(await screen.findByText(/Solicitud de corrección registrada/)).toBeInTheDocument();
  });

  it('prevents administrators from verifying their own declared grade', async () => {
    vi.mocked(users.listInstructorCredentials).mockResolvedValue(queue([item({ user: { id: 'admin-1', name: 'Admin', email: 'admin@example.com' } })]));
    await openDetail();
    expect(screen.getByText(/no puede verificar sus propios antecedentes/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Registrar revisión' })).not.toBeInTheDocument();
  });

  it.each([
    ['VERIFIED', 'Revisión finalizada.'],
    ['DECLARED', 'La revisión se habilitará cuando el profesor adjunte un comprobante.'],
  ] as const)('keeps %s records read only', async (status, message) => {
    vi.mocked(users.listInstructorCredentials).mockResolvedValue(queue([item({ status, document: null, discipline: null, awardingBody: null })]));
    await openDetail();
    expect(screen.getByText(new RegExp(message))).toBeInTheDocument();
    expect(screen.getByText('No informado')).toBeInTheDocument();
    expect(screen.getByText('No informada')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Registrar revisión' })).not.toBeInTheDocument();
  });

  it('does not allow verifying a missing document but allows requesting correction', async () => {
    vi.mocked(users.listInstructorCredentials).mockResolvedValue(queue([item({ document: null })]));
    await openDetail();
    expect(screen.getByLabelText('Resultado de la revisión')).toHaveValue('REUPLOAD');
    expect(screen.getByRole('option', { name: 'Verificar grado' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Descargar comprobante privado' })).not.toBeInTheDocument();
  });

  it('locks competing actions during a review and reports a version conflict', async () => {
    let rejectReview!: (reason: unknown) => void;
    vi.mocked(users.reviewInstructorCredentials).mockImplementation(() => new Promise((_, reject) => { rejectReview = reject; }));
    await openDetail();
    const note = screen.getByLabelText('Observaciones para el profesor');
    fireEvent.change(note, { target: { value: 'Certificado legible.' } });
    await userEvent.click(screen.getByRole('button', { name: 'Registrar revisión' }));
    expect(screen.getByRole('button', { name: 'Registrando…' })).toBeDisabled();
    expect(screen.getByLabelText('Estado de acreditación')).toBeDisabled();
    fireEvent.submit(note.closest('form')!);
    expect(users.reviewInstructorCredentials).toHaveBeenCalledTimes(1);
    await act(async () => rejectReview({ isAxiosError: true, response: { data: { message: 'El profesor modificó sus antecedentes. Actualiza la lista.' } } }));
    expect(screen.getByRole('alert')).toHaveTextContent('El profesor modificó sus antecedentes');
    expect(screen.getByRole('button', { name: 'Registrar revisión' })).toBeEnabled();
  });

  it('changes pages, resets pagination on filter change and reloads the queue', async () => {
    vi.mocked(users.listInstructorCredentials).mockResolvedValue(queue([item()], 26));
    await openQueue();
    await userEvent.click(await screen.findByRole('button', { name: 'Siguiente' }));
    await waitFor(() => expect(users.listInstructorCredentials).toHaveBeenLastCalledWith({ status: 'PENDING', page: 2 }));
    await userEvent.click(await screen.findByRole('button', { name: 'Anterior' }));
    await waitFor(() => expect(users.listInstructorCredentials).toHaveBeenLastCalledWith({ status: 'PENDING', page: 1 }));
    await userEvent.selectOptions(screen.getByLabelText('Estado de acreditación'), '');
    await waitFor(() => expect(users.listInstructorCredentials).toHaveBeenLastCalledWith({ status: undefined, page: 1 }));
    const calls = vi.mocked(users.listInstructorCredentials).mock.calls.length;
    await userEvent.click(await screen.findByRole('button', { name: 'Actualizar lista' }));
    await waitFor(() => expect(users.listInstructorCredentials).toHaveBeenCalledTimes(calls + 1));
  });

  it('reports load and download failures and permits retrying the queue', async () => {
    vi.mocked(users.listInstructorCredentials).mockRejectedValueOnce(new Error('server')).mockResolvedValue(queue());
    await openQueue();
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudieron cargar las acreditaciones.');
    await userEvent.click(screen.getByRole('button', { name: 'Actualizar lista' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Ver antecedentes' }));
    vi.mocked(users.getInstructorDocumentForReview).mockRejectedValue(new Error('server'));
    await userEvent.click(screen.getByRole('button', { name: 'Descargar comprobante privado' }));
    expect(users.getInstructorDocumentForReview).toHaveBeenCalledWith('teacher-1');
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo descargar el comprobante privado.');
  });

  it('displays the empty state and a specific offline failure', async () => {
    vi.mocked(users.listInstructorCredentials).mockResolvedValueOnce(queue([])).mockRejectedValueOnce(new Error('offline'));
    await openQueue();
    expect(await screen.findByText('No hay acreditaciones con el estado seleccionado.')).toBeInTheDocument();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await userEvent.click(screen.getByRole('button', { name: 'Actualizar lista' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Sin conexión.');
  });
});

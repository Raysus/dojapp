import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import InstructorCredentialsCard from './InstructorCredentialsCard';
import * as users from '../services/users.service';

vi.mock('../services/users.service', () => ({
  getMyInstructorCredentials: vi.fn(),
  updateMyInstructorCredentials: vi.fn(),
  uploadMyInstructorDocument: vi.fn(),
  removeMyInstructorDocument: vi.fn(),
  getMyInstructorDocument: vi.fn(),
}));

const credential = (patch: Partial<users.InstructorCredential> = {}): users.InstructorCredential => ({
  grade: '3.er dan', discipline: 'Karate Shotokan', awardingBody: 'Federación',
  status: 'DECLARED', reviewNote: null, reviewedAt: null,
  createdAt: '2026-10-24T12:00:00Z', updatedAt: '2026-10-24T12:00:00Z', version: 'version-1',
  document: null, ...patch,
});
const document = { name: 'grado.pdf', mime: 'application/pdf', size: 1024, uploadedAt: '2026-10-24T12:00:00Z' };
const response = (value: users.InstructorCredential | null): users.MyInstructorCredentials => ({ canManage: true, credential: value });
const gradeField = () => screen.getByLabelText('Grado del profesor');

describe('InstructorCredentialsCard', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    vi.mocked(users.getMyInstructorCredentials).mockResolvedValue(response(credential()));
  });
  afterEach(() => vi.restoreAllMocks());

  it('loads a declaration and requires saving a grade before uploading', async () => {
    vi.mocked(users.getMyInstructorCredentials).mockResolvedValue(response(null));
    render(<InstructorCredentialsCard />);
    expect(screen.getByRole('status')).toHaveTextContent('Cargando antecedentes');
    expect(await screen.findByText('Sin registrar')).toBeInTheDocument();
    expect(screen.getByText('Guarda el grado para habilitar la carga del comprobante.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guardar antecedentes' })).toBeDisabled();
    expect(screen.queryByLabelText('Adjuntar comprobante')).not.toBeInTheDocument();
  });

  it('does not offer editing to a user without a teaching role', async () => {
    vi.mocked(users.getMyInstructorCredentials).mockResolvedValue({ canManage: false, credential: null });
    render(<InstructorCredentialsCard />);
    expect(await screen.findByText('Esta cuenta no tiene un rol docente activo.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Guardar antecedentes' })).not.toBeInTheDocument();
  });

  it('saves a first declaration with trimmed fields and no prior version', async () => {
    vi.mocked(users.getMyInstructorCredentials).mockResolvedValue(response(null));
    vi.mocked(users.updateMyInstructorCredentials).mockResolvedValue(response(credential()));
    render(<InstructorCredentialsCard />);
    await screen.findByText('Sin registrar');
    fireEvent.change(gradeField(), { target: { value: ' 3.er dan ' } });
    fireEvent.change(screen.getByLabelText('Arte marcial o estilo (opcional)'), { target: { value: ' Karate Shotokan ' } });
    fireEvent.change(screen.getByLabelText('Entidad que otorga el grado (opcional)'), { target: { value: ' Federación ' } });
    await userEvent.click(screen.getByRole('button', { name: 'Guardar antecedentes' }));
    expect(users.updateMyInstructorCredentials).toHaveBeenCalledWith({
      grade: '3.er dan', discipline: 'Karate Shotokan', awardingBody: 'Federación', expectedVersion: null,
    });
    expect(await screen.findByText(/Antecedentes guardados. Adjunta el comprobante/)).toBeInTheDocument();
    expect(screen.getByLabelText('Adjuntar comprobante')).toBeEnabled();
  });

  it.each([
    ['VERIFIED', 'El grado mantiene su verificación.'],
    ['PENDING', 'El comprobante está pendiente de revisión.'],
    ['REUPLOAD', 'Revisa las observaciones y adjunta el comprobante corregido.'],
  ] as const)('preserves the returned %s status after saving and passes its version', async (status, message) => {
    vi.mocked(users.updateMyInstructorCredentials).mockResolvedValue(response(credential({ grade: '4.º dan', status })));
    render(<InstructorCredentialsCard />);
    await screen.findByDisplayValue('3.er dan');
    fireEvent.change(gradeField(), { target: { value: '4.º dan' } });
    await userEvent.click(screen.getByRole('button', { name: 'Guardar antecedentes' }));
    expect(users.updateMyInstructorCredentials).toHaveBeenCalledWith(expect.objectContaining({ expectedVersion: 'version-1' }));
    expect(await screen.findByText(`Antecedentes guardados. ${message}`)).toBeInTheDocument();
    expect(gradeField()).toHaveValue('4.º dan');
  });

  it('uploads a PDF with the expected version and clears the chosen file', async () => {
    vi.mocked(users.uploadMyInstructorDocument).mockResolvedValue(response(credential({ status: 'PENDING', document })));
    render(<InstructorCredentialsCard />);
    const input = await screen.findByLabelText('Adjuntar comprobante');
    const file = new File(['%PDF-1.4'], 'grado.pdf', { type: 'application/pdf' });
    await userEvent.upload(input, file);
    await userEvent.click(screen.getByRole('button', { name: 'Enviar a revisión' }));
    expect(users.uploadMyInstructorDocument).toHaveBeenCalledWith(file, 'version-1');
    expect(await screen.findByText('Pendiente de revisión')).toBeInTheDocument();
    expect(screen.getByText('grado.pdf')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar a revisión' })).toBeDisabled();
  });

  it.each([
    new File(['bad'], 'grado.txt', { type: 'text/plain' }),
    new File([], 'grado.pdf', { type: 'application/pdf' }),
    new File([new Uint8Array(3 * 1024 * 1024 + 1)], 'grado.png', { type: 'image/png' }),
  ])('rejects an unsupported, empty or oversized document before upload', async file => {
    render(<InstructorCredentialsCard />);
    const input = await screen.findByLabelText('Adjuntar comprobante');
    fireEvent.change(input, { target: { files: [file] } });
    fireEvent.submit(input.closest('form')!);
    expect(await screen.findByRole('alert')).toHaveTextContent('Selecciona un PDF, JPG o PNG de hasta 3 MB');
    expect(users.uploadMyInstructorDocument).not.toHaveBeenCalled();
  });

  it('keeps the document actions locked while there are unsaved grade changes', async () => {
    vi.mocked(users.getMyInstructorCredentials).mockResolvedValue(response(credential({ document, status: 'VERIFIED' })));
    render(<InstructorCredentialsCard />);
    await screen.findByText('Grado verificado');
    fireEvent.change(gradeField(), { target: { value: '4.º dan' } });
    expect(screen.getByLabelText('Reemplazar comprobante')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Retirar comprobante' })).toBeDisabled();
    expect(screen.getByText(/Modificar los antecedentes reinicia la revisión/)).toBeInTheDocument();
  });

  it('disables repeated saves while a request is pending and preserves the conflict message', async () => {
    let rejectSave!: (reason: unknown) => void;
    vi.mocked(users.updateMyInstructorCredentials).mockImplementation(() => new Promise((_, reject) => { rejectSave = reject; }));
    render(<InstructorCredentialsCard />);
    await screen.findByDisplayValue('3.er dan');
    fireEvent.change(gradeField(), { target: { value: '4.º dan' } });
    await userEvent.click(screen.getByRole('button', { name: 'Guardar antecedentes' }));
    expect(screen.getByRole('button', { name: 'Guardando…' })).toBeDisabled();
    expect(gradeField()).toBeDisabled();
    fireEvent.submit(gradeField().closest('form')!);
    expect(users.updateMyInstructorCredentials).toHaveBeenCalledTimes(1);
    await act(async () => rejectSave({ isAxiosError: true, response: { data: { message: 'Los antecedentes cambiaron. Actualiza antes de guardar.' } } }));
    expect(screen.getByRole('alert')).toHaveTextContent('Los antecedentes cambiaron');
    expect(screen.getByRole('button', { name: 'Guardar antecedentes' })).toBeEnabled();
  });

  it('shows review notes and requires confirmation to remove a document', async () => {
    vi.mocked(users.getMyInstructorCredentials).mockResolvedValue(response(credential({ document, status: 'REUPLOAD', reviewNote: 'Adjunta un certificado legible.', reviewedAt: '2026-10-24T12:00:00Z' })));
    vi.mocked(users.removeMyInstructorDocument).mockResolvedValue(response(credential()));
    render(<InstructorCredentialsCard />);
    expect(await screen.findByText('Adjunta un certificado legible.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Retirar comprobante' }));
    expect(users.removeMyInstructorDocument).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('button', { name: 'Confirmar retiro' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Retirar comprobante' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar retiro' }));
    expect(users.removeMyInstructorDocument).toHaveBeenCalledWith('version-1');
    expect(await screen.findByText(/Comprobante retirado/)).toBeInTheDocument();
    expect(screen.queryByText('grado.pdf')).not.toBeInTheDocument();
  });

  it('reports document upload and download failures without discarding the current declaration', async () => {
    vi.mocked(users.getMyInstructorCredentials).mockResolvedValue(response(credential({ document, status: 'PENDING' })));
    vi.mocked(users.uploadMyInstructorDocument).mockRejectedValue(new Error('server'));
    vi.mocked(users.getMyInstructorDocument).mockRejectedValue(new Error('server'));
    render(<InstructorCredentialsCard />);
    await screen.findByText('grado.pdf');
    await userEvent.click(screen.getByRole('button', { name: 'Descargar comprobante' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo descargar el comprobante.');
    await userEvent.upload(screen.getByLabelText('Reemplazar comprobante'), new File(['pdf'], 'nuevo.pdf', { type: 'application/pdf' }));
    await userEvent.click(screen.getByRole('button', { name: 'Enviar a revisión' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo adjuntar el comprobante.');
    expect(screen.getByText('grado.pdf')).toBeInTheDocument();
  });

  it('allows retrying a failed offline load and ignores a response after unmount', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    vi.mocked(users.getMyInstructorCredentials).mockRejectedValueOnce(new Error('offline')).mockResolvedValue(response(credential()));
    const { unmount } = render(<InstructorCredentialsCard />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Sin conexión.');
    await userEvent.click(screen.getByRole('button', { name: 'Actualizar antecedentes' }));
    expect(await screen.findByDisplayValue('3.er dan')).toBeInTheDocument();
    unmount();
    let complete!: (value: users.MyInstructorCredentials) => void;
    vi.mocked(users.getMyInstructorCredentials).mockImplementation(() => new Promise(resolve => { complete = resolve; }));
    const second = render(<InstructorCredentialsCard />);
    await waitFor(() => expect(users.getMyInstructorCredentials).toHaveBeenCalledTimes(3));
    second.unmount();
    await act(async () => complete(response(credential())));
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });
});

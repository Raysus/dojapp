import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StudentDocuments } from './StudentDocuments';
import { api } from '../api/axios';
vi.mock('../api/axios', () => ({ api: { get: vi.fn(), request: vi.fn() } }));
vi.mock('../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => true }));
const requirement = { id: 'r', title: 'Certificado médico', required: true, expiryRequired: true, state: 'MISSING', pending: false, correction: false };
const file = { id: 'f', requirementId: 'r', name: 'certificado.pdf', status: 'PENDING', reviewNote: null, withdrawnAt: null, validUntil: '2099-12-31', updatedAt: '2026-10-01T12:00:00.000Z' };
function setup({ staff = false, canUpload = true } = {}) {
  vi.mocked(api.get).mockImplementation(async url => ({ data: url.endsWith('document-notices') ? { enabled: false } : { requirements: [requirement], files: [file], canUpload } }));
  render(<StudentDocuments dojoId="d" studentId="s" staff={staff} />);
}
describe('private student documents', () => {
  beforeEach(() => { vi.resetAllMocks(); vi.mocked(api.request).mockResolvedValue({ data: {} }); });
  it('requires expiration for the selected requirement and submits the selected file', async () => {
    setup();
    await userEvent.selectOptions(await screen.findByLabelText('Documento que deseas renovar'), 'r');
    const expiry = screen.getByLabelText(/Fecha de vencimiento/);
    expect(expiry).toBeRequired();
    fireEvent.change(expiry, { target: { value: '2099-12-31' } });
    const pdf = new File(['%PDF-1.4'], 'certificado.pdf', { type: 'application/pdf' });
    await userEvent.upload(screen.getByLabelText(/Archivo PDF/), pdf);
    const form = screen.getByRole('button', { name: 'Adjuntar para revisión' }).closest('form')!;
    expect(screen.getByLabelText(/Archivo PDF/)).toHaveProperty('files.0', pdf);
    fireEvent.submit(form);
    await waitFor(() => expect(api.request).toHaveBeenCalledOnce());
    const payload = vi.mocked(api.request).mock.calls[0][0];
    expect(payload.url).toBe('/student-operations/d/s/documents');
    expect(payload.data).toBeInstanceOf(FormData);
    expect((payload.data as FormData).get('requirementId')).toBe('r');
    expect((payload.data as FormData).get('validUntil')).toBe('2099-12-31');
    expect((payload.data as FormData).get('file')).toEqual(pdf);
  });
  it('rejects an oversized file before upload', async () => {
    setup();
    await screen.findByLabelText('Documento que deseas renovar');
    await userEvent.upload(screen.getByLabelText(/Archivo PDF/), new File([new Uint8Array(3 * 1024 * 1024 + 1)], 'large.pdf', { type: 'application/pdf' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('El archivo supera los 3 MB');
    expect(api.request).not.toHaveBeenCalled();
  });
  it('explains managed upload restrictions without presenting an upload form', async () => {
    setup({ canUpload: false });
    expect(await screen.findByText(/deben ser adjuntados por su apoderado adulto/)).toBeVisible();
    expect(screen.queryByLabelText(/Archivo PDF/)).not.toBeInTheDocument();
  });
  it('requires an explicit withdrawal confirmation', async () => {
    setup();
    await screen.findByText('certificado.pdf · Pendiente de revisión');
    await userEvent.click(screen.getByText(/^Archivos y revisiones/));
    await userEvent.click(screen.getByRole('button', { name: 'Retirar archivo' }));
    expect(api.request).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Volver' }));
    expect(screen.queryByRole('button', { name: 'Confirmar retiro' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Retirar archivo' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar retiro' }));
    expect(api.request).toHaveBeenCalledWith({ url: '/student-operations/d/s/documents/f/withdraw', data: {}, method: 'post' });
  });
  it('sends the review version so the API can reject stale edits', async () => {
    setup({ staff: true, canUpload: false });
    await screen.findByText('certificado.pdf · Pendiente de revisión');
    await userEvent.click(screen.getByText(/^Archivos y revisiones/));
    await userEvent.selectOptions(screen.getByLabelText('Revisión'), 'REUPLOAD');
    await userEvent.type(screen.getByLabelText('Observación'), 'Adjunta la página completa');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar revisión' }));
    expect(api.request).toHaveBeenCalledWith({ url: '/dojos/d/management/student-documents/s/f/review', method: 'post', data: { status: 'REUPLOAD', note: 'Adjunta la página completa', expectedUpdatedAt: file.updatedAt } });
  });
  it('shows a failed download and allows retry', async () => {
    setup();
    await screen.findByText('certificado.pdf · Pendiente de revisión');
    await userEvent.click(screen.getByText(/^Archivos y revisiones/));
    vi.mocked(api.get).mockRejectedValueOnce(new Error('offline'));
    await userEvent.click(screen.getByRole('button', { name: 'Descargar archivo privado' }));
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Descargar archivo privado' })).toBeEnabled();
  });
});

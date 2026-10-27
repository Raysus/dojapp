import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import FamilyPaymentManager from './FamilyPaymentManager';
import { api } from '../api/axios';
import { getMyDojos } from '../services/dojos.service';
import { readFamily, type FamilySummary } from '../services/family-operations.service';
vi.mock('../api/axios', () => ({ api: { get: vi.fn(), post: vi.fn() } }));
vi.mock('../services/dojos.service', () => ({ getMyDojos: vi.fn() }));
vi.mock('../services/family-operations.service', async () => ({
  ...(await vi.importActual('../services/family-operations.service')),
  readFamily: vi.fn(),
}));
const data: FamilySummary = {
  balance: 10000,
  children: [
    {
      id: 'student',
      name: 'Ana',
      balance: 10000,
      paymentResponsible: true,
      charges: [
        {
          id: 'charge',
          title: 'Octubre',
          period: '2026-10',
          status: 'PENDING',
          amountCents: 10000,
          paidCents: 0,
          discountCents: 0,
          canAdjust: true,
          history: [],
        },
      ],
    },
  ],
};
const agreements = [{ id: 'agreement', name: 'Hermanos' }];
async function open() {
  const view = render(<FamilyPaymentManager dojoId="school" agreements={agreements} />);
  await userEvent.click(await screen.findByText('Pagos y descuentos por familia'));
  await userEvent.selectOptions(await screen.findByLabelText('Responsable de pagos'), 'guardian');
  await screen.findByLabelText('Monto para Ana, Octubre');
  return view;
}
async function allocation(reason = 'Referencia') {
  fireEvent.change(screen.getByLabelText('Monto para Ana, Octubre'), {
    target: { value: '4000' },
  });
  if (reason) await userEvent.type(screen.getByLabelText('Motivo o referencia'), reason);
}
describe('manual family payments in the frontend', () => {
  beforeEach(() => {
    vi.mocked(getMyDojos)
      .mockReset()
      .mockResolvedValue([{ id: 'school', myRole: 'PROFESSOR' }]);
    vi.mocked(api.get)
      .mockReset()
      .mockResolvedValue({
        data: [
          { id: 'guardian', name: 'Adulto' },
          { id: 'other', name: 'Otro responsable' },
        ],
      });
    vi.mocked(api.post)
      .mockReset()
      .mockResolvedValue({ data: { received: true } });
    vi.mocked(readFamily).mockReset().mockResolvedValue(structuredClone(data));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });
  afterEach(() => vi.restoreAllMocks());
  it('keeps quick payment registration separate from discounts and future agreements', async () => {
    render(<FamilyPaymentManager dojoId="school" agreements={[]} paymentsOnly />);
    await userEvent.click(await screen.findByText('Registrar un pago recibido'));
    await userEvent.selectOptions(await screen.findByLabelText('Responsable de pagos'), 'guardian');
    await screen.findByLabelText('Monto para Ana, Octubre');
    expect(screen.queryByLabelText('Tipo')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Convenio familiar')).not.toBeInTheDocument();
    expect(screen.getByRole('button', {name:'Registrar pago'})).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });
  it('reserves the manager for professors of the selected school', async () => {
    vi.mocked(getMyDojos).mockResolvedValue([{ id: 'school', myRole: 'INSTRUCTOR' }]);
    render(<FamilyPaymentManager dojoId="school" agreements={agreements} />);
    await waitFor(() => expect(getMyDojos).toHaveBeenCalled());
    expect(screen.queryByText('Pagos y descuentos por familia')).not.toBeInTheDocument();
    expect(api.get).not.toHaveBeenCalled();
  });
  it('requires an amount and reference plus explicit confirmation before sending', async () => {
    await open();
    expect(screen.getByRole('button', { name: 'Registrar pago' })).toBeDisabled();
    await allocation('');
    await userEvent.click(screen.getByRole('button', { name: 'Registrar pago' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Selecciona montos y escribe el motivo o referencia.');
    expect(api.post).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText('Motivo o referencia'), 'Pago');
    vi.mocked(window.confirm).mockReturnValue(false);
    await userEvent.click(screen.getByRole('button', { name: 'Registrar pago' }));
    expect(api.post).not.toHaveBeenCalled();
  });
  it('sends a partial cash allocation with the server balance snapshot and refreshes after success', async () => {
    await open();
    await allocation();
    await userEvent.selectOptions(screen.getByLabelText('Medio'), 'CASH');
    await userEvent.click(screen.getByRole('button', { name: 'Registrar pago' }));
    expect(api.post).toHaveBeenCalledWith('/dojos/school/families/guardian/payments', {
      kind: 'PAYMENT',
      method: 'CASH',
      reason: 'Referencia',
      items: [{ entryId: 'charge', amountCents: 4000, expectedAmountCents: 10000 }],
      requestId: expect.any(String),
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Registro guardado. El saldo ya está actualizado.');
    expect(screen.getByLabelText('Monto para Ana, Octubre')).toHaveValue(null);
    expect(readFamily).toHaveBeenCalledTimes(2);
  });
  it('reuses the same request id after an uncertain failure, but creates a new id after changing the allocation', async () => {
    const first = '10000000-0000-4000-8000-000000000001',
      second = '10000000-0000-4000-8000-000000000002';
    vi.spyOn(crypto, 'randomUUID').mockReturnValueOnce(first).mockReturnValueOnce(second);
    vi.mocked(api.post).mockRejectedValue(new Error('timeout'));
    await open();
    await allocation();
    await userEvent.click(screen.getByRole('button', { name: 'Registrar pago' }));
    await screen.findByRole('alert');
    await userEvent.click(screen.getByRole('button', { name: 'Registrar pago' }));
    await screen.findByRole('alert');
    expect(api.post).toHaveBeenNthCalledWith(1, expect.any(String), expect.objectContaining({ requestId: first }));
    expect(api.post).toHaveBeenNthCalledWith(2, expect.any(String), expect.objectContaining({ requestId: first }));
    fireEvent.change(screen.getByLabelText('Monto para Ana, Octubre'), {
      target: { value: '3000' },
    });
    await userEvent.click(screen.getByRole('button', { name: 'Registrar pago' }));
    await screen.findByRole('alert');
    expect(api.post).toHaveBeenLastCalledWith(expect.any(String), expect.objectContaining({ requestId: second }));
  });
  it('registers a discount without a payment method and keeps non-adjustable charges locked', async () => {
    vi.mocked(readFamily).mockResolvedValue({
      ...data,
      children: [
        {
          ...data.children[0],
          charges: [
            ...data.children[0].charges,
            {
              ...data.children[0].charges[0],
              id: 'blocked',
              title: 'Pendiente proveedor',
              canAdjust: false,
            },
          ],
        },
      ],
    });
    await open();
    expect(screen.getByLabelText('Monto para Ana, Pendiente proveedor')).toBeDisabled();
    await allocation();
    await userEvent.selectOptions(screen.getByLabelText('Tipo'), 'DISCOUNT');
    expect(screen.queryByLabelText('Medio')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Registrar descuento' }));
    await screen.findByRole('status');
    expect(api.post).toHaveBeenCalledWith('/dojos/school/families/guardian/payments', {
      kind: 'DISCOUNT',
      reason: 'Referencia',
      items: [{ entryId: 'charge', amountCents: 4000, expectedAmountCents: 10000 }],
      requestId: expect.any(String),
    });
  });
  it('applies a future family agreement only after confirmation and can remove it', async () => {
    await open();
    await userEvent.click(screen.getByText('Convenio familiar para mensualidades futuras'));
    await userEvent.selectOptions(screen.getByLabelText('Convenio familiar'), 'agreement');
    vi.mocked(window.confirm).mockReturnValueOnce(false);
    await userEvent.click(screen.getByRole('button', { name: 'Aplicar a la familia' }));
    expect(api.post).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Aplicar a la familia' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Convenio familiar actualizado para cobros futuros.');
    expect(api.post).toHaveBeenCalledWith('/dojos/school/families/guardian/agreement', { agreementId: 'agreement' });
    await userEvent.selectOptions(screen.getByLabelText('Convenio familiar'), '');
    await userEvent.click(screen.getByRole('button', { name: 'Aplicar a la familia' }));
    await waitFor(() =>
      expect(api.post).toHaveBeenLastCalledWith('/dojos/school/families/guardian/agreement', { agreementId: null }),
    );
  });
  it('keeps an agreement failure visible and clears private amounts when selecting another family', async () => {
    await open();
    await allocation();
    await userEvent.click(screen.getByText('Convenio familiar para mensualidades futuras'));
    vi.mocked(api.post).mockRejectedValue({
      response: { data: { message: 'Cobro automático activo' } },
    });
    await userEvent.click(screen.getByRole('button', { name: 'Aplicar a la familia' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Cobro automático activo');
    await userEvent.selectOptions(screen.getByLabelText('Responsable de pagos'), 'other');
    await waitFor(() => expect(screen.getByLabelText('Monto para Ana, Octubre')).toHaveValue(null));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
  it('shows errors loading families or balances without offering a writable payment form', async () => {
    vi.mocked(api.get).mockRejectedValueOnce({
      response: { data: { message: 'No se pudieron consultar familias' } },
    });
    const view = render(<FamilyPaymentManager dojoId="school" agreements={agreements} />);
    await userEvent.click(await screen.findByText('Pagos y descuentos por familia'));
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudieron consultar familias');
    view.unmount();
    vi.mocked(api.get).mockResolvedValue({
      data: [{ id: 'guardian', name: 'Adulto' }],
    });
    vi.mocked(readFamily).mockRejectedValue(new Error('failure'));
    render(<FamilyPaymentManager dojoId="school" agreements={agreements} />);
    await userEvent.click(await screen.findByText('Pagos y descuentos por familia'));
    await userEvent.selectOptions(await screen.findByLabelText('Responsable de pagos'), 'guardian');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Registrar pago' })).not.toBeInTheDocument();
  });
});

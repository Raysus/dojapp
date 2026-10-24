import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { FeeCheckout } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  MercadoPagoClient,
  type MpPayment,
} from '../billing/mercadopago.client';
import { IN_PROGRESS_STATUSES } from './fee-payment-status';

/** Rechecks provider evidence before releasing a charge for manual settlement. */
export class FeePaymentReconciliation {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mp: MercadoPagoClient,
    private readonly sellerToken: (dojoId: string) => Promise<string>,
    private readonly applyPayment: (
      checkout: FeeCheckout,
      payment: MpPayment,
    ) => Promise<void>,
  ) {}

  async reconciliationList(dojoId: string) {
    const rows = await this.prisma.feeCheckout.findMany({
      where: {
        dojoId,
        testMode: false,
        reconciledAt: null,
        AND: [
          {
            OR: [
              { groupId: null },
              { id: { equals: this.prisma.feeCheckout.fields.groupId } },
            ],
          },
        ],
        OR: [
          { status: 'PENDING' },
          { status: 'FAILED' },
          {
            paymentStatus: {
              in: ['requires_review', 'completed_requires_review'],
            },
          },
        ],
      },
      include: { entry: { select: { title: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows
      .filter((c) => !c.groupId || c.id === c.groupId)
      .map((c) => ({
        id: c.id,
        title: c.groupId ? 'Pago conjunto de la familia' : c.entry.title,
        amountCents: c.groupTotalCents ?? c.amountCents,
        status: c.status,
        paymentStatus: c.paymentStatus,
        createdAt: c.createdAt,
        canCloseLink:
          c.provider === 'MERCADOPAGO' &&
          !!c.preferenceId &&
          c.status !== 'PAID',
        provider:
          c.provider === 'MERCADOPAGO' ? 'Mercado Pago' : 'Pago en línea',
      }));
  }

  async reconcile(
    dojoId: string,
    checkoutId: string,
    actorId: string,
    closeLink = false,
  ) {
    const checkout = await this.prisma.feeCheckout.findFirst({
      where: { id: checkoutId, dojoId, testMode: false },
    });
    if (!checkout || (checkout.groupId && checkout.groupId !== checkout.id))
      throw new NotFoundException('Intento no encontrado');
    if (checkout.provider !== 'MERCADOPAGO')
      return {
        message:
          'Este intento requiere revisión con el proveedor. Conserva la referencia; el cobro sigue protegido.',
      };
    const token = await this.sellerToken(dojoId);
    if (closeLink && checkout.preferenceId)
      await this.mp.expirePreference(token, checkout.preferenceId);
    const payments = await this.mp.findPayments(
      token,
      checkout.groupId ?? checkout.id,
    );
    const relevant = payments.filter(
      (p) => p.external_reference === checkout.id,
    );
    // Process all approvals and reversals, not only the newest rejected retry.
    for (const payment of relevant.filter(
      (p) =>
        p.status === 'approved' ||
        p.status === 'refunded' ||
        p.status === 'charged_back',
    ))
      await this.applyPayment(checkout, payment);
    if (
      relevant.some(
        (p) =>
          p.status === 'approved' ||
          IN_PROGRESS_STATUSES.has(p.status) ||
          p.status === 'refunded' ||
          p.status === 'charged_back',
      )
    )
      return {
        message:
          'Resultado actualizado. Los pagos en proceso, devoluciones y diferencias conservan su protección.',
      };
    if (!checkout.preferenceId)
      return {
        message:
          'No se confirmó el enlace del proveedor. Conserva la referencia y consulta con soporte antes de repetir el cobro.',
      };
    const preference = await this.mp.getPreference(
      token,
      checkout.preferenceId,
    );
    const expired =
      preference.external_reference === checkout.id &&
      preference.expires === true &&
      !!preference.expiration_date_to &&
      Date.parse(preference.expiration_date_to) < Date.now() - 30 * 60_000;
    if (!expired)
      return {
        message: closeLink
          ? 'Se solicitó cerrar el enlace. Espera al menos 30 minutos y vuelve a verificar; los cobros siguen protegidos.'
          : 'No hay un pago confirmado. El enlace sigue vigente o en espera de confirmación; puedes solicitar su cierre.',
      };
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${dojoId} FOR NO KEY UPDATE`;
      const ids = await tx.feeCheckout.findMany({
        where: checkout.groupId
          ? { groupId: checkout.id }
          : { id: checkout.id },
        orderBy: { entryId: 'asc' },
      });
      for (const c of ids)
        await tx.$queryRaw`SELECT "id" FROM "LedgerEntry" WHERE "id"=${c.entryId} FOR UPDATE`;
      if (
        ids.some(
          (c) =>
            c.status === 'PAID' ||
            c.paymentStatus === 'completed_requires_review' ||
            (c.paymentStatus && IN_PROGRESS_STATUSES.has(c.paymentStatus)),
        )
      )
        throw new BadRequestException(
          'El intento cambió. Actualiza su resultado.',
        );
      await tx.feeCheckout.updateMany({
        where: { id: { in: ids.map((c) => c.id) } },
        data: {
          status: 'FAILED',
          paymentStatus: 'closed_without_payment',
          reconciledAt: new Date(),
        },
      });
      await tx.auditEvent.create({
        data: {
          dojoId,
          actorId,
          entity: 'FEE_CHECKOUT',
          entityId: checkout.id,
          action: 'payment.reconciled',
          summary:
            'Enlace vencido verificado sin pagos en proceso. Se habilitan ajustes; se conserva el intento y sus confirmaciones tardías.',
        },
      });
    });
    return {
      message:
        'Enlace vencido y sin pagos en proceso. Ya puedes registrar el pago por transferencia o efectivo.',
    };
  }
}

import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { FeePaymentsService } from './fee-payments.service';
import { chileMonth } from '../fees/fees.util';

@Injectable()
export class PaymentFinanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly payments: FeePaymentsService,
  ) {}

  async report(month?: string, dojoId?: string) {
    const period = month ?? chileMonth();
    if (typeof period !== 'string' || !/^20\d{2}-(0[1-9]|1[0-2])$/.test(period))
      throw new BadRequestException('Mes inválido (AAAA-MM)');
    // A wide UTC window followed by Chile month filtering respects daylight saving changes.
    const [y, m] = period.split('-').map(Number);
    const rows = await this.prisma.feeCheckout.findMany({
      where: {
        ...(dojoId ? { dojoId } : {}),
        provider: 'MERCADOPAGO',
        testMode: false,
        createdAt: {
          gte: new Date(Date.UTC(y, m - 1, 1) - 86400000),
          lt: new Date(Date.UTC(y, m, 2)),
        },
      },
      select: {
        id: true,
        groupId: true,
        groupTotalCents: true,
        amountCents: true,
        feeCents: true,
        createdAt: true,
        status: true,
        paymentId: true,
        financeSnapshot: true,
        dojo: { select: { name: true } },
        entry: { select: { title: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    const inMonth = rows.filter((r) => chileMonth(r.createdAt) === period);
    const items = inMonth
      .filter((r) => !r.groupId || r.groupId === r.id)
      .map((r) => {
        const raw = r.financeSnapshot as Record<string, unknown> | null;
        const n = (key: string) =>
          typeof raw?.[key] === 'number' &&
          Number.isFinite(raw[key]) &&
          raw[key] >= 0
            ? raw[key]
            : null;
        const confirmed =
          raw?.liveMode !== false &&
          ['approved', 'refunded', 'charged_back'].includes(
            typeof raw?.status === 'string' ? raw.status : '',
          );
        return {
          id: r.id,
          school: r.dojo.name,
          title: r.groupId ? 'Pago familiar conjunto' : r.entry.title,
          createdAt: r.createdAt,
          status: raw?.status ?? r.status,
          paymentId: r.paymentId,
          gross: r.groupTotalCents ?? r.amountCents,
          expected: r.groupId
            ? rows
                .filter((c) => c.groupId === r.id)
                .reduce((s, c) => s + c.feeCents, 0)
            : r.feeCents,
          charged: confirmed ? n('dojirappCharged') : null,
          returned: confirmed ? n('dojirappReturned') : null,
          mercadoPagoFee: confirmed ? n('mercadoPagoFee') : null,
          schoolNet: confirmed ? n('schoolNet') : null,
          refunded: confirmed ? n('refunded') : null,
          observedAt: raw?.observedAt ?? null,
          simulated: raw?.liveMode === false,
        };
      });
    const real = items.filter((i) => !i.simulated);
    return {
      month: period,
      count: items.length,
      items,
      summary: {
        expected: real.reduce((s, i) => s + i.expected, 0),
        charged: real.reduce((s, i) => s + (i.charged ?? 0), 0),
        returned: real.reduce((s, i) => s + (i.returned ?? 0), 0),
        unconfirmed: real.filter((i) => i.charged === null).length,
        refundUnknown: real.filter(
          (i) =>
            ((i.refunded ?? 0) > 0 ||
              ['refunded', 'charged_back'].includes(
                typeof i.status === 'string' ? i.status : '',
              )) &&
            i.returned === null,
        ).length,
      },
    };
  }

  async refresh(id: string, dojoId?: string) {
    const checkout = await this.prisma.feeCheckout.findFirst({
      where: {
        id,
        ...(dojoId ? { dojoId } : {}),
        provider: 'MERCADOPAGO',
        testMode: false,
      },
    });
    if (
      !checkout ||
      !checkout.paymentId ||
      (checkout.groupId && checkout.groupId !== checkout.id)
    )
      throw new NotFoundException(
        'No hay un pago consultable para esta operación',
      );
    await this.payments.refreshFinance(checkout);
    return { ok: true };
  }
}
